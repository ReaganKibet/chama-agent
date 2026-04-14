import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember, upsertMember, addLoan, normalizePhone, uid, config } from '../lib/sheets';
import { calculateLoanEligibility, validateLoanApplication, getLoanRulesText } from '../lib/loan-rules';
import type { Loan } from '../lib/sheets';

export class LoanRequestTool implements LuaTool {
  name = 'request_loan';
  description =
    'Calculate loan eligibility and process a loan request for a member. '
    + 'Call when a member asks about a loan or requests to borrow money.';

  inputSchema = z.object({
    phone: z.string().describe('Member phone number'),
    amount: z.number().optional().describe('Requested loan amount in KES. If omitted, show eligibility only.'),
    action: z.enum(['check', 'apply']).default('check')
      .describe('"check" to see eligibility, "apply" to request the loan'),
  });

  async execute({ phone, amount, action }: { phone: string; amount?: number; action: string }) {
    try {
      const member = await getMember(phone);
      if (!member) {
        return { success: false, message: 'Member not found. Please register first.' };
      }

      const maxLoan = member.totalContributed * config.loanMultiplier;
      const eligible = maxLoan > 0 && !member.activeLoan;

      // ── Eligibility check ──────────────────────────────────────────────────
      if (action === 'check' || !amount) {
        if (!eligible) {
          const reason = member.activeLoan
            ? `You have an active loan of KES ${member.activeLoan.amount.toLocaleString()} — please repay it first.`
            : 'You need to make at least one contribution before applying for a loan.';
          return {
            success: true,
            message:
              `🏦 *Loan eligibility for ${member.name}*\n\n`
              + `❌ Not eligible right now.\n${reason}`,
          };
        }

        return {
          success: true,
          message:
            `🏦 *Loan eligibility for ${member.name}*\n\n`
            + `✅ You are eligible!\n`
            + `💰 Maximum loan: *KES ${maxLoan.toLocaleString()}*\n`
            + `📅 Loan term: ${config.loanTermDays} days\n`
            + `📋 Based on: KES ${member.totalContributed.toLocaleString()} contributed × ${config.loanMultiplier}x multiplier\n\n`
            + `To apply, reply: *"I want to borrow KES [amount]"`,
        };
      }

      // ── Loan application ───────────────────────────────────────────────────
      if (!eligible) {
        return {
          success: false,
          message: member.activeLoan
            ? `You already have an active loan. Repay KES ${(member.activeLoan.amount - member.activeLoan.repaid).toLocaleString()} outstanding first.`
            : 'You are not yet eligible for a loan.',
        };
      }

      if (amount > maxLoan) {
        return {
          success: false,
          message:
            `❌ Requested KES ${amount.toLocaleString()} exceeds your maximum of KES ${maxLoan.toLocaleString()}.\n`
            + `Try a lower amount or contribute more to increase your limit.`,
        };
      }

      // Create the loan
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + config.loanTermDays);

      const loan: Loan = {
        id: uid(),
        memberPhone: normalizePhone(phone),
        amount,
        disbursedAt: new Date().toISOString(),
        dueDate: dueDate.toISOString(),
        repaid: 0,
        status: 'active',
      };

      await addLoan(loan);

      member.activeLoan = loan;
      member.balance -= amount;
      await upsertMember(member);

      return {
        success: true,
        message:
          `✅ *Loan approved for ${member.name}*\n\n`
          + `💰 Amount: KES ${amount.toLocaleString()}\n`
          + `📅 Due date: ${dueDate.toLocaleDateString('en-KE')}\n`
          + `🆔 Loan ID: ${loan.id}\n\n`
          + `⚠️ Please ensure you repay by the due date to maintain good standing.\n`
          + `To repay, send M-Pesa and forward the confirmation here.`,
      };
    } catch (err: any) {
      console.error('LoanRequestTool error:', err);
      return { success: false, message: `Internal error processing loan: ${err?.message ?? String(err)}` };
    }
  }
}
