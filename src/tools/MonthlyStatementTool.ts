import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import {
  getAllMembers, getAllContributions, getAllLoans, config,
} from '../lib/sheets';

export class MonthlyStatementTool implements LuaTool {
  name = 'generate_statement';
  description =
    'Generate a monthly statement for the whole chama or a single member. '
    + 'Call when admin asks for a report or a member asks for their statement.';

  inputSchema = z.object({
    month: z.string().optional()
      .describe('Month in YYYY-MM format. Defaults to current month.'),
    scope: z.enum(['chama', 'member']).default('chama'),
    phone: z.string().optional().describe('Member phone — required when scope is "member"'),
  });

  async execute({ month, scope, phone }: { month?: string; scope: string; phone?: string }) {
    const targetMonth = month ?? new Date().toISOString().slice(0, 7);
    const [year, mon] = targetMonth.split('-');
    const monthLabel = new Date(Number(year), Number(mon) - 1)
      .toLocaleString('en-KE', { month: 'long', year: 'numeric' });

    const allContributions = await getAllContributions();

    // ── Member statement ───────────────────────────────────────────────────
    if (scope === 'member') {
      if (!phone) return { success: false, message: 'Please provide a phone number for member statement.' };

      const normalised = phone.replace(/^\+/, '').replace(/^0/, '254');
      const allMembers = await getAllMembers();
      const member = allMembers.find(m => m.phone === normalised);
      if (!member) return { success: false, message: 'Member not found.' };

      const monthContribs = allContributions
        .filter(c => c.memberPhone === normalised && c.month === targetMonth);

      const totalThisMonth = monthContribs.reduce((s, c) => s + c.amount, 0);
      const gap = Math.max(0, config.monthlyTarget - totalThisMonth);

      const lines = monthContribs.length
        ? monthContribs.map(c =>
          `  ${c.timestamp.slice(0, 10)}  KES ${c.amount.toLocaleString().padStart(7)}  ${c.mpesaCode}`
        ).join('\n')
        : '  No contributions this month.';

      return {
        success: true,
        message:
          `📄 *${member.name} — ${monthLabel}*\n\n`
          + `${lines}\n\n`
          + `─────────────────────────────\n`
          + `Total this month:  KES ${totalThisMonth.toLocaleString()}\n`
          + `Monthly target:    KES ${config.monthlyTarget.toLocaleString()}\n`
          + (gap > 0 ? `Shortfall:         KES ${gap.toLocaleString()}\n` : `Target met ✅\n`)
          + `\nAll-time total:    KES ${member.totalContributed.toLocaleString()}\n`
          + (member.activeLoan
            ? `Active loan:       KES ${member.activeLoan.amount.toLocaleString()} (due ${member.activeLoan.dueDate.slice(0, 10)})\n`
            : `Loans:             None\n`),
      };
    }

    // ── Chama-wide statement ───────────────────────────────────────────────
    const allMembers = await getAllMembers();
    if (!allMembers.length) {
      return { success: false, message: 'No members registered yet.' };
    }

    const monthContribs = allContributions.filter(c => c.month === targetMonth);
    const totalCollected = monthContribs.reduce((s, c) => s + c.amount, 0);
    const expectedTotal = allMembers.length * config.monthlyTarget;

    const allLoans = await getAllLoans();
    const activeLoans = allLoans.filter(l => l.status === 'active');
    const loanBook = activeLoans.reduce((s, l) => s + (l.amount - l.repaid), 0);
    const poolSize = allMembers.reduce((s, m) => s + m.totalContributed, 0);

    // Per-member summary
    const memberRows = allMembers.map(m => {
      const paid = monthContribs
        .filter(c => c.memberPhone === m.phone)
        .reduce((s, c) => s + c.amount, 0);
      const status = paid >= config.monthlyTarget ? '✅' : paid > 0 ? '⚠️' : '❌';
      return `  ${status} ${m.name.padEnd(20)} KES ${paid.toLocaleString().padStart(7)}`;
    }).join('\n');

    // Defaulters
    const defaulters = allMembers.filter(m => {
      const paid = monthContribs
        .filter(c => c.memberPhone === m.phone)
        .reduce((s, c) => s + c.amount, 0);
      return paid < config.monthlyTarget;
    });

    return {
      success: true,
      message:
        `📊 *${config.name} — ${monthLabel} Statement*\n\n`
        + `👥 Members: ${allMembers.length}\n`
        + `💰 Collected: KES ${totalCollected.toLocaleString()} / KES ${expectedTotal.toLocaleString()}\n`
        + `🏦 Total pool (all-time): KES ${poolSize.toLocaleString()}\n`
        + `📋 Active loans: ${activeLoans.length} (KES ${loanBook.toLocaleString()} outstanding)\n\n`
        + `*Contributions this month:*\n${memberRows}\n\n`
        + (defaulters.length
          ? `⚠️ *${defaulters.length} member(s) below target:*\n`
          + defaulters.map(m => `  • ${m.name}`).join('\n')
          : `🎉 All members met this month's target!`),
    };
  }
}
