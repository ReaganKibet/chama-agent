// End-to-end write test — run with: node test_write.mjs
import { readFileSync } from 'fs';
import { google } from 'googleapis';

// Load .env manually
const env = readFileSync('.env', 'utf8');
for (const line of env.split('\n')) {
    const [k, ...rest] = line.trim().split('=');
    if (k && !k.startsWith('#') && rest.length) {
        process.env[k] = rest.join('=').replace(/^"(.*)"$/, '$1');
    }
}

const SHEET_ID = process.env.GOOGLE_SHEETS_ID;
const creds = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
const auth = new google.auth.GoogleAuth({ credentials: creds, scopes: ['https://www.googleapis.com/auth/spreadsheets'] });
const sheets = google.sheets({ version: 'v4', auth });

// 1. Write a test row to Members
console.log('Writing test row to Members tab...');
await sheets.spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range: 'Members!A1',
    valueInputOption: 'RAW',
    requestBody: { values: [['254700000000_TEST', 'TEST MEMBER', new Date().toISOString(), '0', '0', '']] },
});
console.log('✅ Write successful!');

// 2. Read it back
const res = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range: 'Members!A2:F' });
const rows = res.data.values ?? [];
const testRow = rows.find(r => r[0] === '254700000000_TEST');
console.log('✅ Read back:', testRow);

// 3. Clean up — find row number and clear it
const rowIndex = rows.findIndex(r => r[0] === '254700000000_TEST') + 2; // +2 for header + 1-based
await sheets.spreadsheets.values.clear({ spreadsheetId: SHEET_ID, range: `Members!A${rowIndex}:F${rowIndex}` });
console.log('✅ Cleaned up test row.');
console.log('\n🎉 Google Sheets integration is fully working!');
