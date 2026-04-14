import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import {
  getAllMembers, getAllContributions, getAllLoans, config, currentMonth,
} from '../lib/sheets';

export class SendRemindersTool implements LuaTool {
  name = 'send_reminders';
  description =
    'Check who has not contributed this month or has an overdue loan, and return '
    + 'the list of personalised reminder messages to send. Call on the 20th of each month '
    + 'or when admin asks to send reminders.';

  inputSchema = z.object({
    type: z.enum(['contributions', 'loans', 'both']).default('both'),
  });

  async execute({ type }: { type: string }) {
    const month = currentMonth();
    const messages: { phone: string; name: string; message: string }[] = [];

    const allMembers = await getAllMembers();
    const allContributions = await getAllContributions();
    const allLoans = await getAllLoans();

    // ── Contribution reminders ─────────────────────────────────────────────
    if (type === 'contributions' || type === 'both') {
      for (const member of allMembers) {
        const paid = allContributions
          .filter(c => c.memberPhone === member.phone && c.month === month)
          .reduce((s, c) => s + c.amount, 0);

        const shortfall = config.monthlyTarget - paid;
        if (shortfall > 0) {
          messages.push({
            phone: member.phone,
            name: member.name,
            message:
              `Hello ${member.name.split(' ')[0]} 👋\n\n`
              + `This is a friendly reminder from *${config.name}*.\n\n`
              + `📅 This month's contribution: KES ${paid.toLocaleString()} / KES ${config.monthlyTarget.toLocaleString()}\n`
              + `⚠️ Outstanding: *KES ${shortfall.toLocaleString()}*\n\n`
              + `Please contribute before month-end to maintain your loan eligibility.\n`
              + `Send to: [Paybill / Till Number here]\n`
              + `Then forward the M-Pesa confirmation to this chat. 🙏`,
          });
        }
      }
    }

    // ── Loan repayment reminders ────────────────────────────────────────────
    if (type === 'loans' || type === 'both') {
      const now = new Date();
      for (const loan of allLoans) {
        if (loan.status !== 'active') continue;
        const dueDate = new Date(loan.dueDate);
        const daysLeft = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);
        const outstanding = loan.amount - loan.repaid;

        if (daysLeft <= 7) {
          const member = allMembers.find(m => m.phone === loan.memberPhone);
          if (!member) continue;

          const urgency = daysLeft <= 0 ? '🔴 OVERDUE' : daysLeft <= 3 ? '🟠 Urgent' : '🟡 Due soon';
          messages.push({
            phone: loan.memberPhone,
            name: member.name,
            message:
              `${urgency} — Loan repayment reminder\n\n`
              + `Hello ${member.name.split(' ')[0]},\n\n`
              + `Your ${config.name} loan repayment is `
              + (daysLeft <= 0 ? `*${Math.abs(daysLeft)} days overdue*` : `due in *${daysLeft} day(s)*`)
              + `.\n\n`
              + `💰 Outstanding: *KES ${outstanding.toLocaleString()}*\n`
              + `🆔 Loan ID: ${loan.id}\n\n`
              + `Please repay and forward the M-Pesa confirmation here. Thank you.`,
          });
        }
      }
    }

    if (!messages.length) {
      return {
        success: true,
        message: '✅ No reminders needed — all members are up to date!',
        count: 0,
      };
    }

    return {
      success: true,
      message:
        `📨 *${messages.length} reminder(s) queued*\n\n`
        + messages.map((m, i) =>
          `*${i + 1}. ${m.name}* (+${m.phone})\n${m.message}`
        ).join('\n\n---\n\n'),
      count: messages.length,
      reminders: messages,
    };
  }
}
