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

// ── Sheets API client ─────────────────────────────────────────────────────────
function getSheetsClient(): sheets_v4.Sheets {
    const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
    if (!raw) throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON env variable is not set.');

    let credentials: any;
    try {
        credentials = JSON.parse(raw);
    } catch (err) {
        console.error('Failed to parse GOOGLE_SERVICE_ACCOUNT_JSON:', err);
        throw new Error('Failed to parse GOOGLE_SERVICE_ACCOUNT_JSON environment variable.');
    }

    const auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ['https://www.googleapis.com/auth/spreadsheets'],
    });
    return google.sheets({ version: 'v4', auth });
}

function sheetId(): string {
    const id = process.env.GOOGLE_SHEETS_ID;
    if (!id) throw new Error('GOOGLE_SHEETS_ID env variable is not set.');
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
        return (res.data.values ?? []) as string[][];
    } catch (err) {
        console.error(`Error reading range ${range} from sheet ${sheetId()}:`, err);
        throw err;
    }
}

async function appendRow(tab: string, values: (string | number)[]): Promise<void> {
    const sheets = getSheetsClient();
    try {
        const res = await sheets.spreadsheets.values.append({
            spreadsheetId: sheetId(),
            range: `${tab}!A1`,
            valueInputOption: 'RAW',
            requestBody: { values: [values] },
        } as any);
    // Log successful append for easier debugging in runtime logs (include PID & host to identify process)
    console.log(`Google Sheets: appended to ${tab} — updatedRange=${res?.data?.updates?.updatedRange} rows=${res?.data?.updates?.updatedRows} pid=${process.pid} host=${os.hostname()}`);
    } catch (err) {
        console.error(`Error appending to tab ${tab} in sheet ${sheetId()}:`, err);
        throw err;
    }
}

async function updateRow(tab: string, rowIndex: number, values: (string | number)[]): Promise<void> {
    // rowIndex is 1-based (row 1 = header)
    const sheets = getSheetsClient();
    const colLetter = columnLetter(values.length);
    try {
        const res = await sheets.spreadsheets.values.update({
            spreadsheetId: sheetId(),
            range: `${tab}!A${rowIndex}:${colLetter}${rowIndex}`,
            valueInputOption: 'RAW',
            requestBody: { values: [values] },
        } as any);
    console.log(`Google Sheets: updated ${tab} row ${rowIndex} — updatedRange=${res?.data?.updatedRange} pid=${process.pid} host=${os.hostname()}`);
    } catch (err) {
        console.error(`Error updating row ${rowIndex} on tab ${tab} in sheet ${sheetId()}:`, err);
        throw err;
    }
}

function columnLetter(count: number): string {
    // A=1 … Z=26, then AA …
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
    const rows = await readRange(`${MEMBERS_TAB}!A2:F`);
    const row = rows.find(r => r[0] === norm);
    if (!row) return undefined;
    return rowToMember(row);
}

export async function getAllMembers(): Promise<Member[]> {
    const rows = await readRange(`${MEMBERS_TAB}!A2:F`);
    return Promise.all(rows.filter(r => r.length > 0).map(rowToMember));
}

export async function upsertMember(m: Member): Promise<Member> {
    const norm = normalizePhone(m.phone);
    const rows = await readRange(`${MEMBERS_TAB}!A2:F`);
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
        // New member — append
        await appendRow(MEMBERS_TAB, values);
    } else {
        // Existing — update (rowIndex is 0-based in array, +2 for header + 1-based)
        await updateRow(MEMBERS_TAB, rowIndex + 2, values);
    }
    return m;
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
    await appendRow(LOANS_TAB, [
        loan.id, loan.memberPhone, loan.amount,
        loan.disbursedAt, loan.dueDate, loan.repaid, loan.status,
    ]);
}

export async function updateLoan(loan: Loan): Promise<void> {
    const rows = await getAllLoansRaw();
    const rowIndex = rows.findIndex(r => r[0] === loan.id);
    if (rowIndex === -1) throw new Error(`Loan ${loan.id} not found`);
    await updateRow(LOANS_TAB, rowIndex + 2, [
        loan.id, loan.memberPhone, loan.amount,
        loan.disbursedAt, loan.dueDate, loan.repaid, loan.status,
    ]);
}
