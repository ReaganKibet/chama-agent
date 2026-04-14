import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember } from '../lib/sheets';
import { mpesaClient } from '../lib/mpesa';

export class StkPushTool implements LuaTool {
  name = 'request_payment';
  description = 'Request payment via M-Pesa STK push (sends PIN prompt to member\'s phone).';
  inputSchema = z.object({
    phone: z.string().describe('Member phone number'),
    amount: z.number().describe('Amount in KES'),
    description: z.string().optional().describe('Payment description (e.g., monthly contribution, loan repayment)'),
  });

  async execute({ phone, amount, description }: { phone: string; amount: number; description?: string }) {
    try {
      const member = await getMember(phone);
      if (!member) {
        return { success: false, message: `Member with phone ${phone} not found. Please register first.` };
      }

      const result = await mpesaClient.stkPush(phone, amount, member.name);

      if (!result.success) {
        return { success: false, message: `Failed to send payment request: ${result.message}` };
      }

      return {
        success: true,
        message: `💰 STK push sent to ${phone}. Enter your M-Pesa PIN on your phone. (${description || 'Payment'}: KES ${amount.toLocaleString()})`,
      };
    } catch (error) {
      return { success: false, message: `Failed to send payment request: ${error}` };
    }
  }
}
