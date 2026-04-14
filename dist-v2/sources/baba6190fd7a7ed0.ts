import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import {
  getMember, upsertMember, addContribution, findContributionByMpesaCode,
  getMemberContributions, normalizePhone, currentMonth, uid, config,
} from '../lib/sheets';
import { parseMpesaSMS } from '../lib/mpesa';

export class RecordContributionTool implements LuaTool {
  name = 'record_contribution';
  description =
    'Parse a forwarded M-Pesa confirmation SMS and credit the member\'s account. '
    + 'Call whenever a member sends or forwards an M-Pesa confirmation message.';

  inputSchema = z.object({
    mpesa_sms: z.string().describe('The full M-Pesa confirmation SMS text'),
    member_phone: z.string().describe('Phone number of the member sending the confirmation'),
  });

  async execute({ mpesa_sms, member_phone }: { mpesa_sms: string; member_phone: string }) {
    try {
      // 1. Parse the SMS
      const parsed = parseMpesaSMS(mpesa_sms);
      if (!parsed.valid) {
        return { success: false, message: parsed.error };
      }

      // 2. Duplicate check
      const duplicate = await findContributionByMpesaCode(parsed.code);
      if (duplicate) {
        return { success: false, message: `Transaction ${parsed.code} has already been recorded.` };
      }

      // 3. Find member
      const phone = normalizePhone(member_phone);
      const member = await getMember(phone);
      if (!member) {
        return {
          success: false,
          message: 'Phone number not registered. Please register first by telling me your name.',
        };
      }

      // 4. Record contribution
      const contribution = {
        id: uid(),
        memberPhone: phone,
        amount: parsed.amount,
        mpesaCode: parsed.code,
        timestamp: new Date().toISOString(),
        month: currentMonth(),
      };
      await addContribution(contribution);

      // 5. Update member balances
      member.totalContributed += parsed.amount;
      member.balance += parsed.amount;
      await upsertMember(member);

      // 6. Check monthly target
      const thisMonthContribs = await getMemberContributions(phone);
      const thisMonthTotal = thisMonthContribs
        .filter(c => c.month === currentMonth())
        .reduce((sum, c) => sum + c.amount, 0);

      const targetMet = thisMonthTotal >= config.monthlyTarget;
      const shortfall = Math.max(0, config.monthlyTarget - thisMonthTotal);

      return {
        success: true,
        message:
          `✅ *KES ${parsed.amount.toLocaleString()}* recorded for *${member.name}*\n`
          + `📋 M-Pesa code: ${parsed.code}\n`
          + `💰 Total contributed (all time): KES ${member.totalContributed.toLocaleString()}\n`
          + `📅 This month: KES ${thisMonthTotal.toLocaleString()} / KES ${config.monthlyTarget.toLocaleString()}\n`
          + (targetMet
            ? `🎉 Monthly target met! Well done.`
            : `⚠️ KES ${shortfall.toLocaleString()} remaining to meet this month's target.`),
      };
    } catch (err: any) {
      console.error('RecordContributionTool error:', err);
      return { success: false, message: `Internal error recording contribution: ${err?.message ?? String(err)}` };
    }
  }
}
