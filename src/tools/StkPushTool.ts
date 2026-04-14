import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember, normalizePhone, validateEnv } from '../lib/sheets';
import { mpesaClient } from '../lib/mpesa';

export class StkPushTool implements LuaTool {
  name = 'request_payment';
  description =
    'Send an M-Pesa STK Push payment prompt to a member\'s phone. '
    + 'Use when a member wants to contribute or repay a loan. '
    + 'The member will get a PIN prompt on their phone immediately.';

  inputSchema = z.object({
    phone: z.string().describe('Member phone number'),
    amount: z.number().describe('Amount in KES'),
    reason: z.enum(['contribution', 'loan_repayment']).default('contribution'),
  });

  async execute({ phone, amount, reason }: { phone: string; amount: number; reason: string }) {
    try { validateEnv(); } catch (e: any) {
      return { success: false, message: `Config error: ${e.message}` };
    }

    const norm = normalizePhone(phone);
    const member = await getMember(norm);
    if (!member) return { success: false, message: 'Member not registered.' };
    if (amount <= 0) return { success: false, message: 'Amount must be greater than 0.' };

    const result = await mpesaClient.stkPush(norm, amount, reason);
    if (!result.success) return { success: false, message: `❌ ${result.message}` };

    return {
      success: true,
      checkoutRequestId: result.checkoutRequestId,
      message:
        `📲 *Payment request sent to ${member.name}!*\n\n`
        + `💰 Amount: *KES ${amount.toLocaleString()}*\n`
        + `📱 Check your phone and enter your M-Pesa PIN.\n`
        + `✅ Once paid, it will be automatically recorded in Google Sheets.`,
    };
  }
}