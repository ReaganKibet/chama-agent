import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember, getAllContributions, normalizePhone, config } from '../lib/sheets';

export class CheckBalanceTool implements LuaTool {
  name = 'check_balance';
  description = "Check a member's balance, contributions, and loan status.";
  inputSchema = z.object({
    phone: z.string().describe('Member phone number'),
  });

  async execute({ phone }: { phone: string }) {
    const member = await getMember(phone);
    if (!member) return { success: false, message: 'Member not found. Are you registered?' };

    const allContribs = await getAllContributions();
    const history = allContribs
      .filter(c => c.memberPhone === normalizePhone(phone))
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 5);

    const maxLoan = member.totalContributed * config.loanMultiplier;
    const loanInfo = member.activeLoan
      ? `\n\n🔴 *Active loan:* KES ${member.activeLoan.amount.toLocaleString()}\n   Due: ${member.activeLoan.dueDate.slice(0, 10)}`
      : '\n\n✅ No active loans.';

    const recentLines = history.length
      ? history.map(c => `  • KES ${c.amount.toLocaleString()} — ${c.mpesaCode} (${c.timestamp.slice(0, 10)})`).join('\n')
      : '  No contributions yet.';

    return {
      success: true,
      message:
        `📊 *${member.name}'s Account*\n\n`
        + `💰 Balance: KES ${member.balance.toLocaleString()}\n`
        + `📈 Total contributed: KES ${member.totalContributed.toLocaleString()}\n`
        + `🏦 Max loan eligible: KES ${maxLoan.toLocaleString()}`
        + loanInfo
        + `\n\n📋 *Recent contributions:*\n${recentLines}`,
    };
  }
}
