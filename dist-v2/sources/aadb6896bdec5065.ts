import { LuaAgent, LuaSkill, LuaJob, LuaWebhook } from 'lua-cli';

import { RegisterMemberTool } from './tools/RegisterMemberTool';
import { RecordContributionTool } from './tools/RecordContributionTool';
import { CheckBalanceTool } from './tools/CheckBalanceTool';
import { LoanRequestTool } from './tools/LoanRequestTool';
import { MonthlyStatementTool } from './tools/MonthlyStatementTool';
import { SendRemindersTool } from './tools/SendRemindersTool';

// ── Skill — groups all Chama capabilities ────────────────────────────────────
const chamaSkill = new LuaSkill({
  name: 'chama-operations',
  description: 'Full suite of tools to run an autonomous Chama savings group',
  context: 'Use these tools whenever an operation relates to managing the Chama, such as members, loans, or contributions.',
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
  schedule: { type: 'cron', expression: '0 9 20 * *' }, // 9 AM on the 20th
  execute: async (job) => {
    // In production: call SendRemindersTool and dispatch via WhatsApp API
    const user = await job.user();
    await user.send([{
      type: 'text',
      text: '📅 Monthly reminder check triggered — running SendRemindersTool now.',
    }]);
  },
});

// ── Webhook — optional: receive M-Pesa Daraja STK Push callbacks ─────────────
const mpesaWebhook = new LuaWebhook({
  name: 'mpesa-daraja-callback',
  description: 'Receives M-Pesa Daraja STK Push callbacks from Safaricom and automatically records member contributions.',
  execute: async (event) => {
    // Safaricom Daraja sends: { body: { stkCallback: { ResultCode, CallbackMetadata } } }
    const cb = event?.body?.stkCallback ?? (event as any)?.Body?.stkCallback;
    if (!cb || cb.ResultCode !== 0) return; // payment failed — ignore

    const items: { Name: string; Value: string | number }[] =
      cb.CallbackMetadata?.Item ?? [];

    const get = (name: string) =>
      items.find(i => i.Name === name)?.Value;

    const amount = Number(get('Amount'));
    const code = String(get('MpesaReceiptNumber') ?? '');
    const phone = String(get('PhoneNumber') ?? '');

    // Reconstruct a synthetic SMS for the parser
    const syntheticSMS =
      `${code} Confirmed. Ksh${amount}.00 sent to ${process.env.CHAMA_NAME} `
      + `on ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}.`;

    console.log('[Daraja webhook] Payment received:', { code, amount, phone, syntheticSMS });
    // TODO: call RecordContributionTool.execute({ mpesa_sms: syntheticSMS, member_phone: phone })
  },
});

// ── Agent ────────────────────────────────────────────────────────────────────
export const agent = new LuaAgent({
  name: 'Chama Agent',

  persona: `You are the intelligent assistant for a Chama savings group (SACCO / investment club).
Your job is to help members manage their group finances entirely through WhatsApp.

## What You Can Do
You have the following tools at your disposal — use them whenever a member's request matches:

1. **register_member** — Register a new member. Ask for their full name and phone number.
2. **record_contribution** — Record an M-Pesa payment. When a member forwards an M-Pesa confirmation SMS, parse it and credit their account.
3. **check_balance** — Show a member's balance, total contributions, loan status, and recent transaction history.
4. **request_loan** — Check loan eligibility or process a loan application. Members can borrow up to a multiple of their total contributions.
5. **generate_statement** — Generate a monthly financial statement for an individual member or the entire chama.
6. **send_reminders** — Identify members who haven't contributed this month or have overdue loans, and generate personalised reminder messages.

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
