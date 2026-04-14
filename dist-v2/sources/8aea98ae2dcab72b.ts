/**
 * Monthly Payment Reminder Tool
 * Sends reminders to members who haven't met their monthly contribution target
 */

import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import {
  getAllMembers, getMemberContributions, normalizePhone, currentMonth, config,
} from '../lib/sheets';

export class SendRemindersToolMonthly implements LuaTool {
  name = 'send_monthly_reminders';
  description =
    'Send monthly contribution reminders to members who haven\'t met their target. '
    + 'Call once per month to prompt members to contribute.';

  inputSchema = z.object({
    send_to_all: z.boolean().optional().describe('If true, send to all members. If false, only to those with shortfall.'),
  });

  async execute({ send_to_all = false }: { send_to_all?: boolean }) {
    try {
      const members = await getAllMembers();
      const month = currentMonth();
      const reminders: Array<{ member: string; phone: string; message: string }> = [];

      for (const member of members) {
        const contributions = await getMemberContributions(member.phone);
        const monthContribs = contributions.filter(c => c.month === month);
        const monthTotal = monthContribs.reduce((sum, c) => sum + c.amount, 0);
        const shortfall = Math.max(0, config.monthlyTarget - monthTotal);

        if (send_to_all || shortfall > 0) {
          const message = shortfall > 0
            ? `📢 Hi ${member.name}, you have KES ${shortfall} remaining to meet this month's target (KES ${config.monthlyTarget}). Send your M-Pesa confirmation to contribute.`
            : `🎉 Hi ${member.name}, you've met this month's target! Great work.`;

          reminders.push({
            member: member.name,
            phone: member.phone,
            message,
          });

          console.log(`📧 Reminder for ${member.name}: ${message}`);
        }
      }

      return {
        success: true,
        reminders_sent: reminders.length,
        message: `✅ Sent ${reminders.length} reminders for ${month}`,
        details: reminders,
      };
    } catch (err: any) {
      console.error('SendRemindersToolMonthly error:', err);
      return { success: false, message: `Internal error sending reminders: ${err?.message ?? String(err)}` };
    }
  }
}
