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
  name: '⚡ Your AI Agent',

  persona: `Placeholder persona`,

  skills: [chamaSkill],
  jobs:   [monthlyReminderJob],
  webhooks: [mpesaWebhook],
});
