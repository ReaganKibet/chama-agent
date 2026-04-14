import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember, upsertMember, getAllContributions, addContribution, normalizePhone, currentMonth, uid, config } from '../lib/sheets';
import { parseMpesaSMS } from '../lib/mpesa';

export class RecordContributionTool implements LuaTool {
  name = 'record_contribution';
  description = "Parse a forwarded M-Pesa confirmation SMS and credit the member's account.";
  inputSchema = z.object({
    mpesa_sms: z.string().describe('The full M-Pesa confirmation SMS text'),
    member_phone: z.string().describe('Phone number of the member'),
  });

  async execute({ mpesa_sms, member_phone }: { mpesa_sms: string; member_phone: string }) {
    const parsed = parseMpesaSMS(mpesa_sms);
    if (!parsed.valid) return { success: false, message: parsed.error };

    const allContribs = await getAllContributions();
    if (allContribs.find(c => c.mpesaCode === parsed.code)) {
      return { success: false, message: `Transaction ${parsed.code} already recorded.` };
    }

    const member = await getMember(member_phone);
    if (!member) return { success: false, message: 'Phone not registered. Tell me your name to register.' };

    const contribution = {
      id: uid(), memberPhone: normalizePhone(member_phone),
      amount: parsed.amount, mpesaCode: parsed.code,
      timestamp: new Date().toISOString(), month: currentMonth(),
    };
    await addContribution(contribution);

    member.totalContributed += parsed.amount;
    member.balance += parsed.amount;
    await upsertMember(member);

    const thisMonthTotal = allContribs
      .filter(c => c.memberPhone === normalizePhone(member_phone) && c.month === currentMonth())
      .reduce((s, c) => s + c.amount, 0) + parsed.amount;

    const shortfall = Math.max(0, config.monthlyTarget - thisMonthTotal);
    return {
      success: true,
      message:
        `✅ *KES ${parsed.amount.toLocaleString()}* recorded for *${member.name}*\n`
        + `📋 M-Pesa code: ${parsed.code}\n`
        + `💰 Total contributed: KES ${member.totalContributed.toLocaleString()}\n`
        + `📅 This month: KES ${thisMonthTotal.toLocaleString()} / KES ${config.monthlyTarget.toLocaleString()}\n`
        + (shortfall === 0 ? `🎉 Monthly target met!` : `⚠️ KES ${shortfall.toLocaleString()} remaining.`),
    };
  }
}
