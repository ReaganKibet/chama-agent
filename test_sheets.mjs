// Quick connectivity test — run with: node test_sheets.mjs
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

try {
    const res = await sheets.spreadsheets.get({ spreadsheetId: SHEET_ID });
    const tabNames = res.data.sheets.map(s => s.properties.title);
    console.log('✅ Connected to sheet:', res.data.properties.title);
    console.log('📋 Tabs found:', tabNames.join(', '));

    const required = ['Members', 'Contributions', 'Loans'];
    const missing = required.filter(t => !tabNames.includes(t));
    if (missing.length) {
        console.log('⚠️  Missing required tabs:', missing.join(', '));
        console.log('   Please create these tabs in your Google Sheet.');
    } else {
        console.log('✅ All required tabs present — ready to go!');
    }
} catch (e) {
    console.error('❌ Connection failed:', e.message);
    if (e.message.includes('not found')) {
        console.error('   → Check GOOGLE_SHEETS_ID and that the sheet is shared with the service account.');
    }
}
