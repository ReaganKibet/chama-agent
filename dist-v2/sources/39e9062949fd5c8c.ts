import { LuaTool } from 'lua-cli';
import { z } from 'zod';
import { getMember, upsertMember, normalizePhone, uid, validateEnv } from '../lib/sheets';

export class RegisterMemberTool implements LuaTool {
    name = 'register_member';
    description = 'Register a new chama member. Call when someone asks to join the chama.';

    inputSchema = z.object({
        name: z.string().describe('Full name of the member'),
        phone: z.string().describe('WhatsApp / M-Pesa phone number'),
    });

    async execute({ name, phone }: { name: string; phone: string }) {
        // Validate env variables up front — throws with a clear message if anything is missing/broken
        try {
            validateEnv();
        } catch (envErr: any) {
            console.error('RegisterMemberTool env validation failed:', envErr.message);
            return { success: false, message: `Configuration error: ${envErr.message}` };
        }

        try {
            const normalizedPhone = normalizePhone(phone);
            console.log(`[RegisterMemberTool] Registering: name="${name}" phone="${normalizedPhone}"`);

            const existing = await getMember(normalizedPhone);
            if (existing) {
                console.log(`[RegisterMemberTool] Already a member: ${existing.name}`);
                return {
                    success: false,
                    message: `${existing.name} is already a member (joined ${existing.joinedAt.slice(0, 10)}).`,
                };
            }

            const member = await upsertMember({
                phone: normalizedPhone,
                name: name.trim(),
                joinedAt: new Date().toISOString(),
                totalContributed: 0,
                balance: 0,
                activeLoan: null,
            });

            console.log(`✅ Member registered: ${member.name} (${member.phone})`);

            return {
                success: true,
                message:
                    `✅ Welcome to ${process.env.CHAMA_NAME ?? 'Umoja Chama'}, ${member.name}! ` +
                    `Your account is active. Monthly contribution target: KES ${process.env.MONTHLY_TARGET ?? 1000}. ` +
                    `Send your M-Pesa confirmation here whenever you contribute.`,
                memberId: uid(),
            };
        } catch (err: any) {
            console.error('RegisterMemberTool error:', err?.message ?? String(err));
            return {
                success: false,
                message: `Internal error registering member: ${err?.message ?? String(err)}`,
            };
        }
    }
}