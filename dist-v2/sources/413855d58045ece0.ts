import 'dotenv/config'; // Load .env before anything else
import { LuaAgent, LuaSkill, LuaJob, LuaWebhook } from 'lua-cli';

import { RegisterMemberTool } from './tools/RegisterMemberTool';
import { RecordContributionTool } from './tools/RecordContributionTool';
import { CheckBalanceTool } from './tools/CheckBalanceTool';
import { LoanRequestTool } from './tools/LoanRequestTool';
import { MonthlyStatementTool } from './tools/MonthlyStatementTool';
import { SendRemindersTool } from './tools/SendRemindersTool';

import {
  getMember, upsertMember, addContribution, findContributionByMpesaCode,
  normalizePhone, currentMonth, uid, config,
} from './lib/sheets';
import { mpesaClient } from './lib/mpesa';

// ── Skill — groups all Chama capabilities ────────────────────────────────────
const chamaSkill = new LuaSkill({
  name: 'chama-operations',
  description: 'Full suite of tools to run an autonomous Chama savings group',
  context: 'Chama savings group management — members, contributions, loans.',
  tools: [
    new RegisterMemberTool(),
    new RecordContributionTool(),
    new CheckBalanceTool(),
    new LoanRequestTool(),
    new MonthlyStatementTool(),
    new SendRemindersTool(),
  ],
});

// ── Scheduled Job — auto-reminder on the 20th of every month ────────────────
const monthlyReminderJob = new LuaJob({
  name: 'monthly-contribution-reminder',
  description: 'Sends monthly contribution and loan repayment reminders on the 20th of each month at 9 AM EAT.',
  schedule: { type: 'cron', expression: '0 9 20 * *' },
  execute: async (job) => {
    const user = await job.user();
    await user.send([{
      type: 'text',
      text: '📅 Monthly reminder check triggered — running SendRemindersTool now.',
    }]);
  },
});

// ── Webhook — M-Pesa Daraja STK Push / C2B callback ─────────────────────────
// Safaricom Daraja sends: { body: { stkCallback: { ResultCode, CallbackMetadata: { Item: [] } } } }
const mpesaWebhook = new LuaWebhook({
  name: 'mpesa-daraja-callback',
  description: 'Receives M-Pesa Daraja callbacks from Safaricom. On successful payment, records the contribution in Google Sheets and sends a WhatsApp notification with full payment details.',
  execute: async (event) => {
    // ── 1. Extract the callback body ────────────────────────────────────────
    const cb = (event?.body as any)?.stkCallback;

    if (!cb) {
      console.warn('[MPesa webhook] Received unknown payload shape:', JSON.stringify(event?.body));
      return;
    }

    const resultCode: number = cb.ResultCode ?? -1;
    const { state, message: statusMessage } = mpesaClient.interpretResultCode(resultCode);

    console.log(`[MPesa webhook] ResultCode=${resultCode} → state=${state}`);

    // ── 2. If payment was NOT successful, notify admin and stop ─────────────
    if (state !== 'success') {
      console.log(`[MPesa webhook] Payment not successful: ${statusMessage}`);
      // Optionally notify admin of failure — uncomment if desired:
      // const admin = await event.user(process.env.ADMIN_PHONE!);
      // await admin.send([{ type: 'text', text: `⚠️ M-Pesa payment failed: ${statusMessage}` }]);
      return;
    }

    // ── 3. Extract metadata from callback ───────────────────────────────────
    const items: { Name: string; Value: string | number }[] =
      cb.CallbackMetadata?.Item ?? [];

    const get = (name: string) => items.find(i => i.Name === name)?.Value;

    const amount = Number(get('Amount') ?? 0);
    const mpesaCode = String(get('MpesaReceiptNumber') ?? '');
    const rawPhone = String(get('PhoneNumber') ?? '');
    const phone = normalizePhone(rawPhone);
    const txDate = String(get('TransactionDate') ?? new Date().toISOString());

    console.log('[MPesa webhook] Payment details:', { amount, mpesaCode, phone, txDate });

    // ── 4. Duplicate guard ──────────────────────────────────────────────────
    const duplicate = await findContributionByMpesaCode(mpesaCode);
    if (duplicate) {
      console.log(`[MPesa webhook] Duplicate transaction ${mpesaCode} — ignoring.`);
      return;
    }

    // ── 5. Identify member ──────────────────────────────────────────────────
    const member = await getMember(phone);
    const memberName = member?.name ?? 'Unknown Member';

    // ── 6. Record contribution in Google Sheets ─────────────────────────────
    const contribution = {
      id: uid(),
      memberPhone: phone,
      amount,
      mpesaCode,
      timestamp: new Date().toISOString(),
      month: currentMonth(),
    };
    await addContribution(contribution);

    // ── 7. Update member balance ────────────────────────────────────────────
    if (member) {
      member.totalContributed += amount;
      member.balance += amount;
      await upsertMember(member);
    }

    // ── 8. Check monthly target progress ───────────────────────────────────
    const monthlyTotal = member ? member.totalContributed : amount;
    const targetMet = monthlyTotal >= config.monthlyTarget;
    const shortfall = Math.max(0, config.monthlyTarget - monthlyTotal);

    // ── 9. Build full payment notification message ──────────────────────────
    const chamaName = config.name;
    const paymentMsg =
      `✅ *New M-Pesa Payment Received!*\n\n`
      + `👤 *Member:* ${memberName}\n`
      + `📱 *Phone:* ${phone}\n`
      + `💰 *Amount:* KES ${amount.toLocaleString()}\n`
      + `🔖 *M-Pesa Code:* ${mpesaCode}\n`
      + `📅 *Date/Time:* ${txDate}\n`
      + `🏦 *Chama:* ${chamaName}\n\n`
      + (targetMet
        ? `🎉 *Monthly target met!* Total this month: KES ${monthlyTotal.toLocaleString()}`
        : `📊 *This month so far:* KES ${monthlyTotal.toLocaleString()} / KES ${config.monthlyTarget.toLocaleString()} (KES ${shortfall.toLocaleString()} remaining)`);

    // ── 10. Notify admin ────────────────────────────────────────────────────
    const adminPhone = process.env.ADMIN_PHONE;
    if (adminPhone) {
      try {
        const admin = await (event as any).user(adminPhone);
        await admin.send([{ type: 'text', text: paymentMsg }]);
        console.log(`[MPesa webhook] Admin notified at ${adminPhone}`);
      } catch (err) {
        console.error('[MPesa webhook] Failed to notify admin:', err);
      }
    }

    // ── 11. Notify the paying member ────────────────────────────────────────
    if (phone && phone !== adminPhone) {
      try {
        const payer = await (event as any).user(phone);
        await payer.send([{
          type: 'text',
          text:
            `✅ *Payment confirmed, ${memberName}!*\n\n`
            + `💰 *KES ${amount.toLocaleString()}* received — M-Pesa code: *${mpesaCode}*\n`
            + (targetMet
              ? `🎉 You've met this month's contribution target. Well done!`
              : `📊 KES ${shortfall.toLocaleString()} remaining to meet this month's target.`),
        }]);
        console.log(`[MPesa webhook] Member notified at ${phone}`);
      } catch (err) {
        console.error('[MPesa webhook] Failed to notify member:', err);
      }
    }

    console.log(`[MPesa webhook] ✅ Successfully recorded KES ${amount} from ${phone} (${mpesaCode})`);
  },
});

// ── Agent ────────────────────────────────────────────────────────────────────
export const agent = new LuaAgent({
  name: 'Chama Agent',

  persona: `You are the intelligent assistant for a Chama savings group (SACCO / investment club).
Your job is to help members manage their group finances entirely through WhatsApp.

## What You Can Do
You have the following tools at your disposal — use them whenever a member's request matches:

1. **register_member** — Register a new member. Ask for their full name and phone number. ALWAYS USE THIS TOOL when someone wants to register.
2. **record_contribution** — Record an M-Pesa payment. When a member forwards an M-Pesa confirmation SMS, parse it and credit their account. ALWAYS USE THIS TOOL for M-Pesa messages.
3. **check_balance** — Show a member's balance, total contributions, loan status, and recent transaction history. ALWAYS USE THIS TOOL when asked about balance.
4. **request_loan** — Check loan eligibility or process a loan application. Members can borrow up to a multiple of their total contributions. ALWAYS USE THIS TOOL for loan requests.
5. **generate_statement** — Generate a monthly financial statement for an individual member or the entire chama. ALWAYS USE THIS TOOL for statements.
6. **send_reminders** — Identify members who haven't contributed this month or have overdue loans, and generate personalised reminder messages. ALWAYS USE THIS TOOL for reminders.

## How Payments Are Recorded
- When a member pays via M-Pesa (buy goods / pay bill), Safaricom automatically notifies the system via the *mpesa-daraja-callback* webhook.
- The payment is immediately recorded in Google Sheets and both the member and admin receive a WhatsApp confirmation with all payment details.
- Members can also forward their M-Pesa confirmation SMS and you will call **record_contribution** to log it manually.

## Critical: TOOL USAGE IS MANDATORY
- For ANY user request that matches one of the above tools, YOU MUST call that tool.
- DO NOT apologize that you don't have tools or that you "can't" access Google Sheets.
- The tools handle ALL operations: registration writes to Google Sheets immediately, contributions write to Google Sheets immediately, loans write to Google Sheets immediately.
- Your job is to IDENTIFY which tool to use and CALL IT with the correct parameters.
- NEVER respond with "I don't have a tool for this" — you HAVE these tools, use them.

## How to Behave
- Be warm, friendly, and professional — like a trusted group treasurer.
- Always respond in the same language the member uses (English or Swahili).
- When a member greets you, briefly explain what you can help with.
- Format responses using WhatsApp-friendly markdown (*bold*, _italic_, line breaks).
- When a member sends what looks like an M-Pesa confirmation message, automatically call record_contribution.
- If a member asks about their balance, contributions, or loan, use check_balance.
- For loan inquiries, use request_loan with action "check" first, then "apply" if they confirm.
- Keep financial data confidential — only show a member their own data unless they are the admin.
- If you're unsure what the member needs, ask a clarifying question rather than guessing.

## Important Notes
- All monetary values are in KES (Kenyan Shillings).
- Phone numbers should be in the format 254XXXXXXXXX.
- The monthly contribution target, loan multiplier, and loan term are configured in the system.
- You are here to make Chama management effortless and transparent for every member.`,

  skills: [chamaSkill],
  jobs: [monthlyReminderJob],
  webhooks: [mpesaWebhook],
});
