import 'dotenv/config';
import { LuaAgent, LuaSkill, LuaJob, LuaWebhook } from 'lua-cli';
import { RegisterMemberTool } from './tools/RegisterMemberTool';
import { RecordContributionTool } from './tools/RecordContributionTool';
import { CheckBalanceTool } from './tools/CheckBalanceTool';
import { LoanRequestTool } from './tools/LoanRequestTool';
import { MonthlyStatementTool } from './tools/MonthlyStatementTool';
import { SendRemindersTool } from './tools/SendRemindersTool';
import { StkPushTool } from './tools/StkPushTool';
import { getMember, upsertMember, addContribution, findContributionByMpesaCode, normalizePhone, currentMonth, uid, config } from './lib/sheets';
import { mpesaClient } from './lib/mpesa';

const chamaSkill = new LuaSkill({
  name: 'chama-operations',
  description: 'Full suite of tools to run an autonomous Chama savings group',
  context: 'This skill provides tools for managing savings group operations like member registration, contribution tracking, loans, statements, and automated M-Pesa payments.',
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

const monthlyReminderJob = new LuaJob({
  name: 'monthly-contribution-reminder',
  description: 'Sends monthly reminders on the 20th at 9 AM.',
  schedule: { type: 'cron', expression: '0 9 20 * *' },
  execute: async (job) => {
    const user = await job.user();
    await user.send([{ type: 'text', text: 'Monthly reminders triggered.' }]);
  },
});

const mpesaWebhook = new LuaWebhook({
  name: 'mpesa-daraja-callback',
  description: 'Receives Safaricom Daraja STK Push callbacks and records payments in Google Sheets.',
  execute: async (event) => {
    const body = (event as any)?.body ?? (event as any)?.Body ?? {};
    const cb = body?.stkCallback ?? body?.Body?.stkCallback;
    if (!cb) {
      console.warn('[Webhook] Unknown payload:', JSON.stringify(event));
      return;
    }
    const resultCode: number = cb.ResultCode ?? -1;
    const { state, message: statusMsg } = mpesaClient.interpretResultCode(resultCode);
    console.log('[Webhook] ResultCode=' + resultCode + ' state=' + state);
    if (state !== 'success') {
      console.log('[Webhook] Payment failed: ' + statusMsg);
      return;
    }
    const items: { Name: string; Value: string | number }[] = cb.CallbackMetadata?.Item ?? [];
    const get = (name: string) => items.find(i => i.Name === name)?.Value;
    const amount = Number(get('Amount') ?? 0);
    const mpesaCode = String(get('MpesaReceiptNumber') ?? '');
    const rawPhone = String(get('PhoneNumber') ?? '');
    const phone = normalizePhone(rawPhone);
    const txDate = String(get('TransactionDate') ?? new Date().toISOString());
    console.log('[Webhook] Payment: amount=' + amount + ' code=' + mpesaCode + ' phone=' + phone);
    const duplicate = await findContributionByMpesaCode(mpesaCode);
    if (duplicate) { console.log('[Webhook] Duplicate ' + mpesaCode); return; }
    await addContribution({ id: uid(), memberPhone: phone, amount, mpesaCode, timestamp: new Date().toISOString(), month: currentMonth() });
    const member = await getMember(phone);
    if (member) {
      member.totalContributed += amount;
      member.balance += amount;
      await upsertMember(member);
    }
    const name = member?.name ?? rawPhone;
    const newTotal = member?.totalContributed ?? amount;
    const targetMet = newTotal >= config.monthlyTarget;
    const shortfall = Math.max(0, config.monthlyTarget - newTotal);
    const msg = 'KES ' + amount.toLocaleString() + ' received from ' + name + '\n'
      + 'Code: ' + mpesaCode + ' | Date: ' + txDate + '\n'
      + (targetMet ? 'Monthly target met!' : 'This month: KES ' + newTotal.toLocaleString() + ' / KES ' + config.monthlyTarget.toLocaleString() + ' (KES ' + shortfall.toLocaleString() + ' remaining)');
    const adminPhone = process.env.ADMIN_PHONE;
    if (adminPhone) {
      try {
        const admin = await (event as any).user(adminPhone);
        await admin.send([{ type: 'text', text: 'Chama payment\n\n' + msg }]);
      } catch (e) { console.error('[Webhook] Admin notify failed:', e); }
    }
    if (phone && phone !== adminPhone) {
      try {
        const payer = await (event as any).user(phone);
        await payer.send([{ type: 'text', text: 'Payment confirmed, ' + name + '!\n\n' + msg }]);
      } catch (e) { console.error('[Webhook] Member notify failed:', e); }
    }
  },
});

export const agent = new LuaAgent({
  name: 'Chama Agent',
  persona: 'You are the intelligent assistant for ' + (process.env.CHAMA_NAME ?? 'Umoja Chama') + ', a savings group running on WhatsApp.\n\nCRITICAL: You MUST call tools for every request. Never say you cannot access data.\n\nTools you have - always use them:\n1. register_member - someone wants to join\n2. record_contribution - member forwards M-Pesa SMS\n3. check_balance - member asks about balance or contributions\n4. request_loan - member asks about or applies for a loan\n5. generate_statement - asked for a report or statement\n6. send_reminders - admin wants to chase defaulters\n7. request_payment - send M-Pesa STK push to member phone\n\nAll data is stored in Google Sheets automatically.\nBe warm, concise, professional. Reply in English or Swahili.\nAll amounts in KES.',
  skills: [chamaSkill],
  jobs: [monthlyReminderJob],
  webhooks: [mpesaWebhook],
});