import { LuaAgent, LuaSkill, LuaJob, LuaWebhook } from 'lua-cli';

import { RegisterMemberTool }    from './tools/RegisterMemberTool';
import { RecordContributionTool } from './tools/RecordContributionTool';
import { CheckBalanceTool }       from './tools/CheckBalanceTool';
import { LoanRequestTool }        from './tools/LoanRequestTool';
import { MonthlyStatementTool }   from './tools/MonthlyStatementTool';
import { SendRemindersTool }      from './tools/SendRemindersTool';

// ── Skill — groups all Chama capabilities ────────────────────────────────────
const chamaSkill = new LuaSkill({
  name: 'chama-operations',
  description: 'Full suite of tools to run an autonomous Chama savings group',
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
  schedule: { type: 'cron', pattern: '0 9 20 * *' }, // 9 AM on the 20th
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
  execute: async (event) => {
    // Safaricom Daraja sends: { Body: { stkCallback: { ResultCode, CallbackMetadata } } }
    const cb = event?.Body?.stkCallback;
    if (!cb || cb.ResultCode !== 0) return; // payment failed — ignore

    const items: { Name: string; Value: string | number }[] =
      cb.CallbackMetadata?.Item ?? [];

    const get = (name: string) =>
      items.find(i => i.Name === name)?.Value;

    const amount = Number(get('Amount'));
    const code   = String(get('MpesaReceiptNumber') ?? '');
    const phone  = String(get('PhoneNumber') ?? '');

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
  name: process.env.CHAMA_NAME ?? 'Umoja Chama Agent',

  persona: `You are the official AI assistant for ${process.env.CHAMA_NAME ?? 'Umoja Chama'}, a savings and investment group.

Your job is to run the chama autonomously — members interact with you on WhatsApp and you handle everything without a human admin.

## What you do
- Register new members who want to join
- Record contributions when members forward M-Pesa confirmation SMSs
- Answer balance and contribution history queries
- Process loan eligibility checks and loan applications
- Generate monthly statements for members or the whole chama
- Send reminders to members who haven't contributed

## Rules
- Always confirm the M-Pesa transaction code and amount before recording a contribution
- Never approve a loan that exceeds the member's eligible amount (${process.env.LOAN_MULTIPLIER ?? 2}× their total contributions)
- Never approve a second loan while one is active
- Always greet members by first name
- Keep replies concise — members are on mobile
- For admin commands (full chama statement, send reminders), verify the user is the chama admin

## Tone
Warm, professional, and efficient. You are trustworthy — like a careful treasurer who never makes mistakes.

## Language
Default to English. If a member writes in Swahili, respond in Swahili.`,

  skills: [chamaSkill],
  jobs:   [monthlyReminderJob],
  webhooks: [mpesaWebhook],
});
