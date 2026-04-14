// ─── Chama In-Memory Store ───────────────────────────────────────────────────
// In production swap the Map for a DB (Supabase, PlanetScale, Firestore, etc.)

export interface Member {
  phone: string;          // WhatsApp number, primary key
  name: string;
  joinedAt: string;       // ISO date
  totalContributed: number; // KES
  balance: number;          // KES (available for loans)
  activeLoan: Loan | null;
}

export interface Contribution {
  id: string;
  memberPhone: string;
  amount: number;          // KES
  mpesaCode: string;       // e.g. RHK7X4T1QM
  timestamp: string;
  month: string;           // YYYY-MM
}

export interface Loan {
  id: string;
  memberPhone: string;
  amount: number;
  disbursedAt: string;
  dueDate: string;
  repaid: number;
  status: 'active' | 'repaid' | 'defaulted';
}

export interface ChamaConfig {
  name: string;
  monthlyTarget: number;    // KES — expected contribution per member per month
  loanMultiplier: number;   // max loan = multiplier × member's totalContributed
  loanTermDays: number;
}

// ── Singleton store ──────────────────────────────────────────────────────────
export const config: ChamaConfig = {
  name: process.env.CHAMA_NAME ?? 'Umoja Chama',
  monthlyTarget: Number(process.env.MONTHLY_TARGET ?? 1000),
  loanMultiplier: Number(process.env.LOAN_MULTIPLIER ?? 2),
  loanTermDays: Number(process.env.LOAN_TERM_DAYS ?? 30),
};

export const members   = new Map<string, Member>();
export const contributions = new Map<string, Contribution>();
export const loans     = new Map<string, Loan>();

// ── Helpers ──────────────────────────────────────────────────────────────────
export function getMember(phone: string): Member | undefined {
  return members.get(normalizePhone(phone));
}

export function upsertMember(m: Member): Member {
  members.set(normalizePhone(m.phone), m);
  return m;
}

export function normalizePhone(p: string): string {
  // Accept +254..., 254..., 07...  → store as 2547XXXXXXXX
  return p.replace(/\s+/g, '')
           .replace(/^\+/, '')
           .replace(/^0/, '254');
}

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7); // YYYY-MM
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}
