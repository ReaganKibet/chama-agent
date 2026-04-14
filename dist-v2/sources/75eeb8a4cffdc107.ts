import 'dotenv/config';
import { LuaAgent, LuaSkill, LuaJob, LuaWebhook } from 'lua-cli';

import { RegisterMemberTool }     from './tools/RegisterMemberTool';
import { RecordContributionTool } from './tools/RecordContributionTool';
import { CheckBalanceTool }       from './tools/CheckBalanceTool';
import { LoanRequestTool }        from './tools/LoanRequestTool';
import { MonthlyStatementTool }   from './tools/MonthlyStatementTool';
import { SendRemindersTool }      from './tools/SendRemindersTool';
import { StkPushTool }            from './tools/StkPushTool';

import {
  getMember, upsertMember, addContribution, findContributionByMpesaCode,
  normalizePhone, currentMonth, uid, config,
} from './lib/sheets';
import { mpesaClient } from './lib/mpesa';

// ── Skill ─────────────────────────────────────────────────────────────────────
const chamaSkill = new LuaSkill({
  name: 'chama-operations',
  description: 'Full suite of tools to run an autonomous Chama savings group',
  context: 'You are the intelligent assistant for a Chama savings group on WhatsApp.',
  tools: [
    new RegisterMemberTool(),
    new RecordContributionTool(),
    new CheckBalanceTool(),
    new LoanRequestTool(),
    new MonthlyStatementTool(),
    new SendRemindersTool(),
    new StkPushTool(),
  ],
});

// ── Job — 20th of month reminder ──────────────────────────────────────────────
const monthlyReminderJob = new LuaJob({
  name: 'monthly-contribution-reminder',
  description: 'Sends monthly contribution reminders on the 20th at 9 AM.',
  schedule: { type: 'cron', expression: '0 9 20 * *' } as any,
  execute: async (job) => {
    const user = await job.user();
    await user.send([{ type: 'text', text: '📅 Monthly reminders triggered.' }]);
  },
});

// ── Webhook — M-Pesa Daraja callback ──────────────────────────────────────────
const mpesaWebhook = new LuaWebhook({
  name: 'mpesa-daraja-callback',
  description: 'Receives Safaricom Daraja STK Push callbacks. Records payment in Google Sheets and notifies member.',
  execute: async (event) => {
    // Daraja wraps the body under Body.stkCallback
    const body = (event as any)?.body ?? (event as any)?.Body ?? {};
    const cb = body?.stkCallback ?? body?.Body?.stkCallback;

    if (!cb) {
      console.warn('[Webhook] Unknown payload:', JSON.stringify(event));
      return;
    }

    const resultCode: number = cb.ResultCode ?? -1;
    const { state, message: statusMsg } = mpesaClient.interpretResultCode(resultCode);
    console.log(`[Webhook] ResultCode=${resultCode} state=${state}`);

    if (state !== 'success') {
      console.log(`[Webhook] Payment not successful: ${statusMsg}`);
      return;
    }

    // Extract metadata
    const items: { Name: string; Value: string | number }[] = cb.CallbackMetadata?.Item ?? [];
    const get = (name: string) => items.find(i => i.Name === name)?.Value;

    const amount     = Number(get('Amount') ?? 0);
    const mpesaCode  = String(get('MpesaReceiptNumber') ?? '');
    const rawPhone   = String(get('PhoneNumber') ?? '');
    const phone      = normalizePhone(rawPhone);
    const txDate     = String(get('TransactionDate') ?? new Date().toISOString());

    console.log('[Webhook] Payment:', { amount, mpesaCode, phone });

    // Duplicate guard
    const duplicate = await findContributionByMpesaCode(mpesaCode);
    if (duplicate) { console.log(`[Webhook] Duplicate ${mpesaCode} — skipping.`); return; }

    // Record contribution
    await addContribution({
      id: uid(), memberPhone: phone, amount,
      mpesaCode, timestamp: new Date().toISOString(), month: currentMonth(),
    });

    // Update member
    const member = await getMember(phone);
    if (member) {
      member.totalContributed += amount;
      member.balance += amount;
      await upsertMember(member);
    }

    const name       = member?.name ?? rawPhone;
    const newTotal   = member?.totalContributed ?? amount;
    const targetMet  = newTotal >= config.monthlyTarget;
    const shortfall  = Math.max(0, config.monthlyTarget - newTotal);

    const msg =
      `✅ *KES ${amount.toLocaleString()} received from ${name}*\n`
    + `🔖 Code: ${mpesaCode} | 📅 ${txDate}\n`
    + (targetMet
        ? `🎉 Monthly target met!`
        : `📊 This month: KES ${newTotal.toLocaleString()} / KES ${config.monthlyTarget.toLocaleString()} (KES ${shortfall.toLocaleString()} remaining)`);

    // Notify admin
    const adminPhone = process.env.ADMIN_PHONE;
    if (adminPhone) {
      try {
        const admin = await (event as any).user(adminPhone);
        await admin.send([{ type: 'text', text: `🏦 *Chama payment alert*\n\n${msg}` }]);
      } catch (e) { console.error('[Webhook] Admin notify failed:', e); }
    }

    // Notify member
    if (phone && phone !== adminPhone) {
      try {
        const payer = await (event as any).user(phone);
        await payer.send([{ type: 'text', text: `✅ *Payment confirmed, ${name}!*\n\n${msg}` }]);
      } catch (e) { console.error('[Webhook] Member notify failed:', e); }
    }

    console.log(`[Webhook] ✅ Recorded KES ${amount} from ${phone} (${mpesaCode})`);
  },
});

// ── Agent ─────────────────────────────────────────────────────────────────────
export const agent = new LuaAgent({
  name: 'Chama Agent',
  persona: `You are the intelligent assistant for ${process.env.CHAMA_NAME ?? 'Umoja Chama'}, a savings group.
You run the chama autonomously on WhatsApp. You have these tools — ALWAYS call them:

1. register_member — when someone wants to join
2. record_contribution — when a member forwards an M-Pesa SMS
3. check_balance — when a member asks about their balance or contributions
4. request_loan — when a member asks about or applies for a loan
5. generate_statement — when asked for a statement or report
6. send_reminders — when admin wants to chase defaulters
7. request_payment — when a member wants to pay via M-Pesa STK push (sends PIN prompt to phone)

CRITICAL: ALWAYS call the relevant tool. Never say you cannot access data. All data lives in Google Sheets.
Be warm, concise, and professional. Reply in English or Swahili depending on the member.
All amounts are in KES.`,

  skills: [chamaSkill],
  jobs:   [monthlyReminderJob],
  webhooks: [mpesaWebhook],
});
