import * as crypto from 'crypto';

export interface Member {
    phone: string; name: string; joinedAt: string;
    totalContributed: number; balance: number; activeLoan: Loan | null;
}
export interface Contribution {
    id: string; memberPhone: string; amount: number;
    mpesaCode: string; timestamp: string; month: string;
}
export interface Loan {
    id: string; memberPhone: string; amount: number;
    disbursedAt: string; dueDate: string; repaid: number;
    status: 'active' | 'repaid' | 'defaulted';
}
export interface ChamaConfig {
    name: string; monthlyTarget: number; loanMultiplier: number; loanTermDays: number;
}

export const config: ChamaConfig = {
    name: process.env.CHAMA_NAME ?? 'Umoja Chama',
    monthlyTarget: Number(process.env.MONTHLY_TARGET ?? 1000),
    loanMultiplier: Number(process.env.LOAN_MULTIPLIER ?? 2),
    loanTermDays: Number(process.env.LOAN_TERM_DAYS ?? 30),
};

export function validateEnv(): void {
    if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON not set.');
    if (!process.env.GOOGLE_SHEETS_ID) throw new Error('GOOGLE_SHEETS_ID not set.');
    try { JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON); }
    catch { throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON.'); }
}

export function normalizePhone(p: string): string {
    return p.replace(/\s+/g, '').replace(/^\+/, '').replace(/^0/, '254');
}
export function currentMonth(): string { return new Date().toISOString().slice(0, 7); }
export function uid(): string { return Math.random().toString(36).slice(2, 10).toUpperCase(); }

// ── JWT auth — no googleapis SDK needed ──────────────────────────────────────
async function getAccessToken(): Promise<string> {
    const sa = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!);
    const now = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/spreadsheets',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now, exp: now + 3600,
    })).toString('base64url');

    const signingInput = `${header}.${payload}`;
    const sign = crypto.createSign('RSA-SHA256');
    sign.update(signingInput);
    const signature = sign.sign(sa.private_key, 'base64url');
    const jwt = `${signingInput}.${signature}`;

    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
            assertion: jwt,
        }),
    });
    const data = await res.json() as any;
    if (!data.access_token) throw new Error(`OAuth failed: ${JSON.stringify(data)}`);
    return data.access_token;
}

// ── REST helpers ──────────────────────────────────────────────────────────────
const BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

async function readRange(range: string): Promise<string[][]> {
    const token = await getAccessToken();
    const url = `${BASE}/${process.env.GOOGLE_SHEETS_ID}/values/${encodeURIComponent(range)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    const data = await res.json() as any;
    if (!res.ok) throw new Error(`Sheets read error: ${JSON.stringify(data)}`);
    return (data.values ?? []) as string[][];
}

async function appendRow(tab: string, values: (string | number)[]): Promise<void> {
    const token = await getAccessToken();
    const url = `${BASE}/${process.env.GOOGLE_SHEETS_ID}/values/${encodeURIComponent(tab + '!A1')}:append?valueInputOption=RAW`;
    const res = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: [values.map(String)] }),
    });
    const data = await res.json() as any;
    if (!res.ok) throw new Error(`Sheets append error: ${JSON.stringify(data)}`);
    console.log(`[Sheets] appended to ${tab}:`, data?.updates?.updatedRange);
}

async function updateRow(tab: string, rowIndex: number, values: (string | number)[]): Promise<void> {
    const token = await getAccessToken();
    const col = columnLetter(values.length);
    const range = `${tab}!A${rowIndex}:${col}${rowIndex}`;
    const url = `${BASE}/${process.env.GOOGLE_SHEETS_ID}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;
    const res = await fetch(url, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: [values.map(String)] }),
    });
    const data = await res.json() as any;
    if (!res.ok) throw new Error(`Sheets update error: ${JSON.stringify(data)}`);
    console.log(`[Sheets] updated ${tab} row ${rowIndex}:`, data?.updatedRange);
}

function columnLetter(count: number): string {
    let r = '';
    while (count > 0) {
        const rem = (count - 1) % 26;
        r = String.fromCharCode(65 + rem) + r;
        count = Math.floor((count - 1) / 26);
    }
    return r;
}

// ── Loans ─────────────────────────────────────────────────────────────────────
function rowToLoan(r: string[]): Loan {
    return {
        id: r[0], memberPhone: r[1], amount: Number(r[2]),
        disbursedAt: r[3], dueDate: r[4], repaid: Number(r[5]),
        status: r[6] as Loan['status'],
    };
}
async function getAllLoansRaw(): Promise<string[][]> {
    return readRange('Loans!A2:G');
}
export async function getAllLoans(): Promise<Loan[]> {
    return (await getAllLoansRaw()).filter(r => r.length > 0).map(rowToLoan);
}
async function getLoanById(id: string): Promise<Loan | null> {
    if (!id) return null;
    const rows = await getAllLoansRaw();
    const row = rows.find(r => r[0] === id);
    return row ? rowToLoan(row) : null;
}
export async function addLoan(loan: Loan): Promise<void> {
    await appendRow('Loans', [
        loan.id, loan.memberPhone, loan.amount,
        loan.disbursedAt, loan.dueDate, loan.repaid, loan.status,
    ]);
}
export async function updateLoan(loan: Loan): Promise<void> {
    const rows = await getAllLoansRaw();
    const idx = rows.findIndex(r => r[0] === loan.id);
    if (idx === -1) throw new Error(`Loan ${loan.id} not found`);
    await updateRow('Loans', idx + 2, [
        loan.id, loan.memberPhone, loan.amount,
        loan.disbursedAt, loan.dueDate, loan.repaid, loan.status,
    ]);
}

// ── Members ───────────────────────────────────────────────────────────────────
async function rowToMember(row: string[]): Promise<Member> {
    return {
        phone: row[0], name: row[1], joinedAt: row[2],
        totalContributed: Number(row[3] ?? 0),
        balance: Number(row[4] ?? 0),
        activeLoan: row[5] ? await getLoanById(row[5]) : null,
    };
}
export async function getMember(phone: string): Promise<Member | undefined> {
    const norm = normalizePhone(phone);
    const rows = await readRange('Members!A2:F');
    const row = rows.find(r => r[0] === norm);
    return row ? rowToMember(row) : undefined;
}
export async function getAllMembers(): Promise<Member[]> {
    const rows = await readRange('Members!A2:F');
    return Promise.all(rows.filter(r => r.length > 0).map(r => rowToMember(r)));
}
export async function upsertMember(m: Member): Promise<Member> {
    const norm = normalizePhone(m.phone);
    const rows = await readRange('Members!A2:F');
    const idx = rows.findIndex(r => r[0] === norm);
    const vals = [norm, m.name, m.joinedAt, m.totalContributed, m.balance, m.activeLoan?.id ?? ''];
    if (idx === -1) { await appendRow('Members', vals); }
    else { await updateRow('Members', idx + 2, vals); }
    return m;
}

// ── Contributions ─────────────────────────────────────────────────────────────
export async function getAllContributions(): Promise<Contribution[]> {
    const rows = await readRange('Contributions!A2:F');
    return rows.filter(r => r.length > 0).map(r => ({
        id: r[0], memberPhone: r[1], amount: Number(r[2]),
        mpesaCode: r[3], timestamp: r[4], month: r[5],
    }));
}
export async function getMemberContributions(phone: string): Promise<Contribution[]> {
    const norm = normalizePhone(phone);
    return (await getAllContributions()).filter(c => c.memberPhone === norm);
}
export async function findContributionByMpesaCode(code: string): Promise<Contribution | undefined> {
    return (await getAllContributions()).find(c => c.mpesaCode === code);
}
export async function addContribution(c: Contribution): Promise<void> {
    await appendRow('Contributions', [
        c.id, c.memberPhone, c.amount, c.mpesaCode, c.timestamp, c.month,
    ]);
}