// ─── Google Sheets Persistent Store ─────────────────────────────────────────
// Tab layout:
//   Members      | phone | name | joinedAt | totalContributed | balance | activeLoanId
//   Contributions | id | memberPhone | amount | mpesaCode | timestamp | month
//   Loans        | id | memberPhone | amount | disbursedAt | dueDate | repaid | status

import { google, sheets_v4 } from 'googleapis';
import os from 'os';

// ── Types ────────────────────────────────────────────────────────────────────
export interface Member {
    phone: string;
    name: string;
    joinedAt: string;
    totalContributed: number;
    balance: number;
    activeLoan: Loan | null;
}

export interface Contribution {
    id: string;
    memberPhone: string;
    amount: number;
    mpesaCode: string;
    timestamp: string;
    month: string;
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
    monthlyTarget: number;
    loanMultiplier: number;
    loanTermDays: number;
}

// ── Chama config (from env) ───────────────────────────────────────────────────
export const config: ChamaConfig = {
    name: process.env.CHAMA_NAME ?? 'Umoja Chama',
    monthlyTarget: Number(process.env.MONTHLY_TARGET ?? 1000),
    loanMultiplier: Number(process.env.LOAN_MULTIPLIER ?? 2),
    loanTermDays: Number(process.env.LOAN_TERM_DAYS ?? 30),
};

// ── ENV validation (run once at startup) ─────────────────────────────────────
export function validateEnv(): void {
    const missing: string[] = [];

    if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) missing.push('GOOGLE_SERVICE_ACCOUNT_JSON');
    if (!process.env.GOOGLE_SHEETS_ID) missing.push('GOOGLE_SHEETS_ID');

    if (missing.length > 0) {
        throw new Error(`[sheets] Missing required env variables: ${missing.join(', ')}`);
    }

    // Validate JSON is parseable
    try {
        JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON!);
    } catch {
        throw new Error(
            '[sheets] GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON. ' +
            'Ensure the private_key field uses \\n (literal backslash-n) for newlines, not real newlines.'
        );
    }

    console.log('[sheets] ENV validation passed ✅');
}

// ── Sheets API client ─────────────────────────────────────────────────────────
function getSheetsClient(): sheets_v4.Sheets {
    const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error('[sheets] GOOGLE_SERVICE_ACCOUNT_JSON env variable is not set.');

    let credentials: any;
    try {
        credentials = JSON.parse(raw);
    } catch (err) {
        throw new Error(
            '[sheets] Failed to parse GOOGLE_SERVICE_ACCOUNT_JSON. ' +
            'Tip: private_key newlines must be \\n not real newlines.'
        );
    }

    // Sanity-check that this looks like a service account
    if (credentials.type !== 'service_account') {
        throw new Error(
            `[sheets] Credentials type is "${credentials.type}", expected "service_account". ` +
            'Download a service account key from Google Cloud Console.'
        );
    }

    const auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });

    return google.sheets({ version: 'v4', auth });
}

function sheetId(): string {
    const id = process.env.GOOGLE_SHEETS_ID;
    if (!id) throw new Error('[sheets] GOOGLE_SHEETS_ID env variable is not set.');

    // Guard against accidentally passing the full URL
    if (id.startsWith('http')) {
        throw new Error(
            '[sheets] GOOGLE_SHEETS_ID should be just the ID portion of the URL, not the full URL. ' +
            'Example: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms"'
        );
    }

    return id;
}

// ── Low-level helpers ─────────────────────────────────────────────────────────
async function readRange(range: string): Promise<string[][]> {
    const sheets = getSheetsClient();
    try {
        const res = await sheets.spreadsheets.values.get({
            spreadsheetId: sheetId(),
            range,
        });
        const rows = (res.data.values ?? []) as string[][];
        console.log(`[sheets] readRange("${range}") → ${rows.length} rows`);
        return rows;
    } catch (err: any) {
        // 403 = service account lacks Editor access on the sheet
        if (err?.code === 403) {
            throw new Error(
                `[sheets] Permission denied reading "${range}". ` +
                `Share the spreadsheet with your service account email as Editor: ${err?.message}`
            );
        }
        // 400 = tab name doesn't exist or range is malformed
        if (err?.code === 400) {
            throw new Error(
                `[sheets] Bad request reading "${range}". ` +
                'Check that the tab name exists in your spreadsheet and matches exactly (case-sensitive).'
            );
        }
        console.error(`[sheets] Error reading range "${range}":`, err?.message ?? err);
        throw err;
    }
}

async function appendRow(tab: string, values: (string | number)[]): Promise<void> {
    const sheets = getSheetsClient();
    const range = `${tab}!A1`;

    console.log(`[sheets] appendRow → tab="${tab}" values=${JSON.stringify(values)}`);

    try {
        const res = await sheets.spreadsheets.values.append({
            spreadsheetId: sheetId(),
            range,
            valueInputOption: 'RAW',
            insertDataOption: 'INSERT_ROWS',   // ← always insert a new row, never overwrite
            requestBody: { values: [values] },
        });

        const updates = res?.data?.updates;
        if (!updates?.updatedRows || updates.updatedRows === 0) {
            // API returned 200 but said 0 rows updated — flag it
            console.warn(
                `[sheets] ⚠️  appendRow to "${tab}" returned 0 updatedRows. ` +
                `Full updates object: ${JSON.stringify(updates)}`
            );
        } else {
            console.log(
                `[sheets] ✅ appended to "${tab}" — ` +
                `updatedRange=${updates.updatedRange} rows=${updates.updatedRows} ` +
                `pid=${process.pid} host=${os.hostname()}`
            );
        }
    } catch (err: any) {
        if (err?.code === 403) {
            throw new Error(
                `[sheets] Permission denied appending to "${tab}". ` +
                'Ensure the service account has Editor access on the spreadsheet.'
            );
        }
        if (err?.code === 400) {
            throw new Error(
                `[sheets] Bad request appending to "${tab}". ` +
                `Does a tab named exactly "${tab}" exist in your spreadsheet?`
            );
        }
        console.error(`[sheets] Error appending to tab "${tab}":`, err?.message ?? err);
        throw err;
    }
}

async function updateRow(tab: string, rowIndex: number, values: (string | number)[]): Promise<void> {
    // rowIndex is 1-based (row 1 = header)
    const sheets = getSheetsClient();
    const colLetter = columnLetter(values.length);
    const range = `${tab}!A${rowIndex}:${colLetter}${rowIndex}`;

    console.log(`[sheets] updateRow → tab="${tab}" row=${rowIndex} range="${range}" values=${JSON.stringify(values)}`);

    try {
        const res = await sheets.spreadsheets.values.update({
            spreadsheetId: sheetId(),
            range,
            valueInputOption: 'RAW',
            requestBody: { values: [values] },
        });

        console.log(
            `[sheets] ✅ updated "${tab}" row ${rowIndex} — ` +
            `updatedRange=${res?.data?.updatedRange} pid=${process.pid} host=${os.hostname()}`
        );
    } catch (err: any) {
        if (err?.code === 403) {
            throw new Error(
                `[sheets] Permission denied updating "${tab}" row ${rowIndex}. ` +
                'Ensure the service account has Editor access on the spreadsheet.'
            );
        }
        if (err?.code === 400) {
            throw new Error(
                `[sheets] Bad request updating "${tab}" row ${rowIndex} range "${range}". ` +
                `Does a tab named exactly "${tab}" exist in your spreadsheet?`
            );
        }
        console.error(`[sheets] Error updating row ${rowIndex} on tab "${tab}":`, err?.message ?? err);
        throw err;
    }
}

function columnLetter(count: number): string {
    let result = '';
    while (count > 0) {
        const rem = (count - 1) % 26;
        result = String.fromCharCode(65 + rem) + result;
        count = Math.floor((count - 1) / 26);
    }
    return result;
}

// ── Helpers ───────────────────────────────────────────────────────────────────
export function normalizePhone(p: string): string {
    return p.replace(/\s+/g, '').replace(/^\+/, '').replace(/^0/, '254');
}

export function currentMonth(): string {
    return new Date().toISOString().slice(0, 7);
}

export function uid(): string {
    return Math.random().toString(36).slice(2, 10).toUpperCase();
}

// ── Members ───────────────────────────────────────────────────────────────────
// Sheet columns: phone | name | joinedAt | totalContributed | balance | activeLoanId
const MEMBERS_TAB = 'Members';

async function getAllLoansRaw(): Promise<string[][]> {
    const rows = await readRange('Loans!A2:H');
    return rows;
}

async function getLoanById(id: string): Promise<Loan | null> {
    if (!id) return null;
    const rows = await getAllLoansRaw();
    const row = rows.find(r => r[0] === id);
    if (!row) return null;
    return rowToLoan(row);
}

function rowToLoan(row: string[]): Loan {
    return {
        id: row[0],
        memberPhone: row[1],
        amount: Number(row[2]),
        disbursedAt: row[3],
        dueDate: row[4],
        repaid: Number(row[5]),
        status: row[6] as Loan['status'],
    };
}

async function rowToMember(row: string[]): Promise<Member> {
    const activeLoanId = row[5] ?? '';
    const activeLoan = activeLoanId ? await getLoanById(activeLoanId) : null;
    return {
        phone: row[0],
        name: row[1],
        joinedAt: row[2],
        totalContributed: Number(row[3]),
        balance: Number(row[4]),
        activeLoan,
    };
}

export async function getMember(phone: string): Promise<Member | undefined> {
    const norm = normalizePhone(phone);
    console.log(`[sheets] getMember → looking up phone="${norm}"`);
    const rows = await readRange(`${MEMBERS_TAB}!A2:F`);
    const row = rows.find(r => r[0] === norm);
    if (!row) {
        console.log(`[sheets] getMember → not found for "${norm}"`);
        return undefined;
    }
    console.log(`[sheets] getMember → found: ${row[1]}`);
    return rowToMember(row);
}

export async function getAllMembers(): Promise<Member[]> {
    const rows = await readRange(`${MEMBERS_TAB}!A2:F`);
    return Promise.all(rows.filter(r => r.length > 0).map(rowToMember));
}

export async function upsertMember(m: Member): Promise<Member> {
    const norm = normalizePhone(m.phone);
    console.log(`[sheets] upsertMember → phone="${norm}" name="${m.name}"`);

    const rows = await readRange(`${MEMBERS_TAB}!A2:F`);
    console.log(`[sheets] upsertMember → ${rows.length} existing member rows`);

    const rowIndex = rows.findIndex(r => r[0] === norm);

    const values: (string | number)[] = [
        norm,
        m.name,
        m.joinedAt,
        m.totalContributed,
        m.balance,
        m.activeLoan?.id ?? '',
    ];

    if (rowIndex === -1) {
        console.log(`[sheets] upsertMember → new member, appending row`);
        await appendRow(MEMBERS_TAB, values);
    } else {
        const sheetRow = rowIndex + 2; // +1 for 0-based, +1 for header row
        console.log(`[sheets] upsertMember → existing member at sheet row ${sheetRow}, updating`);
        await updateRow(MEMBERS_TAB, sheetRow, values);
    }

    return { ...m, phone: norm };
}

// ── Contributions ─────────────────────────────────────────────────────────────
// Sheet columns: id | memberPhone | amount | mpesaCode | timestamp | month
const CONTRIBS_TAB = 'Contributions';

export async function getAllContributions(): Promise<Contribution[]> {
    const rows = await readRange(`${CONTRIBS_TAB}!A2:F`);
    return rows.filter(r => r.length > 0).map(row => ({
        id: row[0],
        memberPhone: row[1],
        amount: Number(row[2]),
        mpesaCode: row[3],
        timestamp: row[4],
        month: row[5],
    }));
}

export async function getMemberContributions(phone: string): Promise<Contribution[]> {
    const norm = normalizePhone(phone);
    const all = await getAllContributions();
    return all.filter(c => c.memberPhone === norm);
}

export async function findContributionByMpesaCode(code: string): Promise<Contribution | undefined> {
    const all = await getAllContributions();
    return all.find(c => c.mpesaCode === code);
}

export async function addContribution(c: Contribution): Promise<void> {
    console.log(`[sheets] addContribution → id="${c.id}" phone="${c.memberPhone}" amount=${c.amount}`);
    await appendRow(CONTRIBS_TAB, [
        c.id, c.memberPhone, c.amount, c.mpesaCode, c.timestamp, c.month,
    ]);
}

// ── Loans ─────────────────────────────────────────────────────────────────────
// Sheet columns: id | memberPhone | amount | disbursedAt | dueDate | repaid | status
const LOANS_TAB = 'Loans';

export async function getAllLoans(): Promise<Loan[]> {
    const rows = await getAllLoansRaw();
    return rows.filter(r => r.length > 0).map(rowToLoan);
}

export async function addLoan(loan: Loan): Promise<void> {
    console.log(`[sheets] addLoan → id="${loan.id}" phone="${loan.memberPhone}" amount=${loan.amount}`);
    await appendRow(LOANS_TAB, [
        loan.id, loan.memberPhone, loan.amount,
        loan.disbursedAt, loan.dueDate, loan.repaid, loan.status,
    ]);
}

export async function updateLoan(loan: Loan): Promise<void> {
    console.log(`[sheets] updateLoan → id="${loan.id}" status="${loan.status}"`);
    const rows = await getAllLoansRaw();
    const rowIndex = rows.findIndex(r => r[0] === loan.id);
    if (rowIndex === -1) throw new Error(`[sheets] Loan "${loan.id}" not found in sheet`);
    await updateRow(LOANS_TAB, rowIndex + 2, [
        loan.id, loan.memberPhone, loan.amount,
        loan.disbursedAt, loan.dueDate, loan.repaid, loan.status,
    ]);
}