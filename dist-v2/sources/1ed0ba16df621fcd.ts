/**
 * Loan Rules & Validation Engine
 * Determines if a member is eligible for a loan based on chama rules
 */

import { Member, Contribution, config, getAllContributions, currentMonth } from './sheets';

export interface LoanEligibility {
  isEligible: boolean;
  maxLoanAmount: number;
  reason: string;
  details: {
    totalContributed: number;
    monthsAsActive: number;
    currentMonthContribution: number;
    monthlyTargetMet: boolean;
  };
}

/**
 * Calculate loan eligibility based on member history
 * Rules:
 * 1. Member must have been in chama for at least 3 months
 * 2. Member must have met monthly target for current month
 * 3. Loan amount = totalContributed × loanMultiplier
 * 4. Cannot have active loan
 */
export async function calculateLoanEligibility(member: Member): Promise<LoanEligibility> {
  const joinedDate = new Date(member.joinedAt);
  const now = new Date();
  const monthsAsActive = Math.floor(
    (now.getTime() - joinedDate.getTime()) / (1000 * 60 * 60 * 24 * 30)
  );

  // Get this month's contributions
  const allContribs = await getAllContributions();
  const thisMonthContribs = allContribs.filter(
    c => c.memberPhone === member.phone && c.month === currentMonth()
  );
  const currentMonthContribution = thisMonthContribs.reduce((sum, c) => sum + c.amount, 0);
  const monthlyTargetMet = currentMonthContribution >= config.monthlyTarget;

  const details = {
    totalContributed: member.totalContributed,
    monthsAsActive,
    currentMonthContribution,
    monthlyTargetMet,
  };

  // Rule 1: Must be active for at least 3 months
  if (monthsAsActive < 3) {
    return {
      isEligible: false,
      maxLoanAmount: 0,
      reason: `❌ Must be a member for at least 3 months (currently ${monthsAsActive} months)`,
      details,
    };
  }

  // Rule 2: Must have met this month's target
  if (!monthlyTargetMet) {
    const shortfall = config.monthlyTarget - currentMonthContribution;
    return {
      isEligible: false,
      maxLoanAmount: 0,
      reason: `❌ Must meet this month's target (KES ${config.monthlyTarget}). Shortfall: KES ${shortfall}`,
      details,
    };
  }

  // Rule 3: Cannot have active loan
  if (member.activeLoan) {
    return {
      isEligible: false,
      maxLoanAmount: 0,
      reason: `❌ Member has an active loan. Must repay before requesting a new loan.`,
      details,
    };
  }

  // Eligible!
  const maxLoanAmount = Math.floor(member.totalContributed * config.loanMultiplier);

  return {
    isEligible: true,
    maxLoanAmount,
    reason: `✅ Eligible for loan up to KES ${maxLoanAmount.toLocaleString()}`,
    details,
  };
}

/**
 * Validate loan application
 */
export function validateLoanApplication(
  member: Member,
  requestedAmount: number,
  maxEligible: number
): { valid: boolean; error?: string } {
  if (requestedAmount <= 0) {
    return { valid: false, error: 'Loan amount must be greater than 0' };
  }

  if (requestedAmount > maxEligible) {
    return {
      valid: false,
      error: `Requested amount (KES ${requestedAmount}) exceeds maximum eligible (KES ${maxEligible})`,
    };
  }

  if (member.activeLoan) {
    return {
      valid: false,
      error: 'Member has an active loan',
    };
  }

  return { valid: true };
}

/**
 * Get human-readable loan rules
 */
export function getLoanRulesText(): string {
  return `
🏦 *Chama Loan Rules*

1. **Eligibility Requirements:**
   - Must be a member for at least 3 months
   - Must have met current month's contribution target (KES ${config.monthlyTarget})
   - No active loans

2. **Loan Amount:**
   - Maximum = Total Contributed × ${config.loanMultiplier}
   - Example: KES 10,000 contributions = max loan KES ${10000 * config.loanMultiplier}

3. **Loan Terms:**
   - Loan period: ${config.loanTermDays} days
   - Interest: 0% (interest-free for members)
   - Default consequences: Suspension from future loans & group sanctions

4. **Repayment:**
   - Full repayment required by due date
   - Partial repayment tracked monthly
  `;
}
