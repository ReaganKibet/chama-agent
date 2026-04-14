import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember, upsertMember, normalizePhone, uid } from '../lib/sheets';

export class RegisterMemberTool implements LuaTool {
  name = 'register_member';
  description = 'Register a new chama member. Call when someone asks to join the chama.';

  inputSchema = z.object({
    name: z.string().describe('Full name of the member'),
    phone: z.string().describe('WhatsApp / M-Pesa phone number'),
  });

  async execute({ name, phone }: { name: string; phone: string }) {
    const existing = await getMember(phone);
    if (existing) {
      return {
        success: false,
        message: `${existing.name} is already a member (joined ${existing.joinedAt.slice(0, 10)}).`,
      };
    }

    const member = await upsertMember({
      phone: normalizePhone(phone),
      name: name.trim(),
      joinedAt: new Date().toISOString(),
      totalContributed: 0,
      balance: 0,
      activeLoan: null,
    });

    return {
      success: true,
      message:
        `✅ Welcome to ${process.env.CHAMA_NAME ?? 'Umoja Chama'}, ${member.name}! `
        + `Your account is active. Monthly contribution target: KES ${process.env.MONTHLY_TARGET ?? 1000}. `
        + `Send your M-Pesa confirmation here whenever you contribute.`,
      memberId: uid(),
    };
  }
}
