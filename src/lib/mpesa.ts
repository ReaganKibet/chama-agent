// ─── M-Pesa Library ──────────────────────────────────────────────────────────
// Two responsibilities:
//   1. MpesaClient  — initiates STK Push via JaliCorp gateway + queries status
//   2. parseMpesaSMS — parses the standard Safaricom confirmation SMS
//
// JaliCorp gateway: https://us-central1-jalicash.cloudfunctions.net/b2b/tatu
// Daraja direct API: used only for STK status queries

import * as https from 'https';

// ── Types ─────────────────────────────────────────────────────────────────────
export interface StkPushResult {
  success: boolean;
  message: string;
  checkoutRequestId?: string;
  responseCode?: string;
  responseDescription?: string;
  gatewayResponse?: unknown;
}

export interface StkStatusResult {
  success: boolean;
  state: 'success' | 'pending' | 'failed';
  message: string;
  resultCode?: number;
  data?: unknown;
}

export interface ParsedMpesa {
  code: string;      // transaction code
  amount: number;    // KES
  recipient: string;
  rawDate: string;
  valid: boolean;
  error?: string;
}

// ── Result code map ───────────────────────────────────────────────────────────
const RESULT_CODE_MAP: Record<number, { state: 'success' | 'failed'; message: string }> = {
  0: { state: 'success', message: 'Payment successful.' },
  1: { state: 'failed', message: 'Insufficient balance for the transaction.' },
  1031: { state: 'failed', message: 'Request cancelled by user.' },
  1032: { state: 'failed', message: 'Request cancelled by user.' },
  1036: { state: 'failed', message: 'Transaction could not be completed.' },
  1037: { state: 'failed', message: 'No response from user (timed out).' },
  2001: { state: 'failed', message: 'Wrong PIN or PIN entry timeout.' },
};

// ── Minimal HTTP helper (avoids extra deps) ───────────────────────────────────
async function postJson(url: string, body: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: unknown }> {
  return new Promise((resolve, reject) => {
    const json = JSON.stringify(body);
    const u = new URL(url);
    const options = {
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(json),
        ...headers,
      },
    };
    const req = https.request(options, (res) => {
      let raw = '';
      res.on('data', (chunk) => (raw += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode ?? 0, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode ?? 0, data: raw });
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(30_000, () => { req.destroy(new Error('Request timeout')); });
    req.write(json);
    req.end();
  });
}

async function getJson(url: string, headers: Record<string, string> = {}): Promise<{ status: number; data: unknown }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const options = {
      hostname: u.hostname,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: 'GET',
      headers,
    };
    const req = https.request(options, (res) => {
      let raw = '';
      res.on('data', (chunk) => (raw += chunk));
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode ?? 0, data: JSON.parse(raw) });
        } catch {
          resolve({ status: res.statusCode ?? 0, data: raw });
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(30_000, () => { req.destroy(new Error('Request timeout')); });
    req.end();
  });
}

// ── MpesaClient ───────────────────────────────────────────────────────────────
export class MpesaClient {
  private readonly gatewayUrl = 'https://us-central1-jalicash.cloudfunctions.net/b2b/tatu';

  private readonly shortcode: string;
  private readonly callbackUrl: string;
  private readonly mpesaType: string;      // 'till' | 'paybill'
  private readonly consumerKey: string;
  private readonly consumerSecret: string;
  private readonly passkey: string;
  private readonly environment: string;

  private readonly authUrl: string;
  private readonly stkQueryUrl: string;

  constructor() {
    this.shortcode = process.env.MPESA_BUSINESS_SHORT_CODE ?? process.env.MPESA_SHORTCODE ?? '';
    this.callbackUrl = process.env.MPESA_CALLBACK_URL ?? '';
    this.mpesaType = process.env.MPESA_TYPE ?? 'till';
    this.consumerKey = process.env.MPESA_CONSUMER_KEY ?? '';
    this.consumerSecret = process.env.MPESA_CONSUMER_SECRET ?? '';
    this.passkey = process.env.MPESA_PASSKEY ?? '';
    this.environment = process.env.MPESA_ENVIRONMENT ?? 'production';

    const base = this.environment === 'production'
      ? 'https://api.safaricom.co.ke'
      : 'https://sandbox.safaricom.co.ke';

    this.authUrl = `${base}/oauth/v1/generate?grant_type=client_credentials`;
    this.stkQueryUrl = `${base}/mpesa/stkpushquery/v1/query`;
  }

  // ── STK Push via JaliCorp gateway ─────────────────────────────────────────
  async stkPush(phone: string, amount: number, _reference?: string): Promise<StkPushResult> {
    try {
      const payload = {
        contact: phone,
        amount: Math.round(amount),
        accNo: this.shortcode,
        shortcode: this.shortcode,
        type: this.mpesaType,
        callback: this.callbackUrl,
      };

      console.log('[MPesa] STK push payload:', payload);

      const { status, data } = await postJson(this.gatewayUrl, payload);
      const resp = data as Record<string, unknown>;

      console.log('[MPesa] Gateway response:', status, resp);

      if (status === 200) {
        return {
          success: true,
          message: 'STK push sent — please check your phone and enter your M-Pesa PIN.',
          checkoutRequestId: resp['CheckoutRequestID'] as string | undefined,
          responseCode: String(resp['ResponseCode'] ?? '0'),
          responseDescription: resp['ResponseDescription'] as string | undefined ?? 'STK push initiated',
          gatewayResponse: resp,
        };
      }

      return {
        success: false,
        message: (resp['message'] as string | undefined) ?? 'STK push failed. Please try again.',
        responseCode: String(resp['ResponseCode'] ?? '1'),
        gatewayResponse: resp,
      };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('timeout')) {
        return { success: false, message: 'Request timed out — please try again.' };
      }
      console.error('[MPesa] stkPush error:', msg);
      return { success: false, message: 'Failed to send payment request. Please try again.' };
    }
  }

  // ── STK Status query via Daraja ───────────────────────────────────────────
  async queryStatus(checkoutRequestId: string): Promise<StkStatusResult> {
    try {
      const token = await this.getAccessToken();
      const { password, timestamp } = this.generatePassword();

      const payload = {
        BusinessShortCode: this.shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      };

      const { status, data } = await postJson(
        this.stkQueryUrl,
        payload,
        { Authorization: `Bearer ${token}` },
      );
      const resp = data as Record<string, unknown>;

      if (status !== 200) {
        return { success: false, state: 'pending', message: 'Could not retrieve payment status.', data: resp };
      }

      const resultCode = Number(resp['ResultCode'] ?? resp['ResultDesc']);
      const interpreted = this.interpretResultCode(resultCode);
      return {
        success: true,
        state: interpreted.state as 'success' | 'pending' | 'failed',
        message: interpreted.message,
        resultCode,
        data: resp,
      };
    } catch (err: unknown) {
      console.error('[MPesa] queryStatus error:', err);
      return { success: false, state: 'pending', message: 'Failed to query payment status.' };
    }
  }

  // ── Daraja auth ───────────────────────────────────────────────────────────
  private async getAccessToken(): Promise<string> {
    if (!this.consumerKey || !this.consumerSecret) {
      throw new Error('MPESA_CONSUMER_KEY / MPESA_CONSUMER_SECRET not set.');
    }
    const creds = Buffer.from(`${this.consumerKey}:${this.consumerSecret}`).toString('base64');
    const { data } = await getJson(this.authUrl, { Authorization: `Basic ${creds}` });
    const token = (data as Record<string, unknown>)['access_token'] as string | undefined;
    if (!token) throw new Error('No access_token in Daraja auth response');
    return token;
  }

  // ── Password generation for STK query ────────────────────────────────────
  private generatePassword(): { password: string; timestamp: string } {
    if (!this.passkey) throw new Error('MPESA_PASSKEY not set.');
    const timestamp = new Date().toISOString().replace(/[-T:.Z]/g, '').slice(0, 14);
    const raw = `${this.shortcode}${this.passkey}${timestamp}`;
    const password = Buffer.from(raw).toString('base64');
    return { password, timestamp };
  }

  // ── Result code interpretation ────────────────────────────────────────────
  interpretResultCode(code: number | null | undefined): { state: string; message: string } {
    if (code === null || code === undefined) {
      return { state: 'pending', message: 'Payment status is pending or unknown.' };
    }
    return RESULT_CODE_MAP[code] ?? { state: 'failed', message: `Payment failed (code ${code}).` };
  }
}

// Singleton — one client per process
export const mpesaClient = new MpesaClient();

// ── SMS Confirmation Parser ───────────────────────────────────────────────────
// Parses the standard Safaricom confirmation SMS your members forward to you.
// Sample SMS:
//  "RHK7X4T1QM Confirmed. Ksh1,000.00 sent to UMOJA CHAMA 400200 on 9/4/26
//   at 12:34 PM. New M-PESA balance is Ksh2,345.00. Transaction cost, Ksh0.00"

export function parseMpesaSMS(text: string): ParsedMpesa {
  // Transaction code — always alphanumeric, 10 chars, at the very start
  const codeMatch = text.match(/^([A-Z0-9]{10})\b/);
  // Amount — "Ksh1,000.00" or "KES 500"
  const amountMatch = text.match(/Ksh([\d,]+(?:\.\d{2})?)\s+sent/i)
    ?? text.match(/KES\s*([\d,]+(?:\.\d{2})?)/i);
  // Recipient name
  const recipientMatch = text.match(/sent to ([A-Z0-9 ]+?) \d{5,}/i)
    ?? text.match(/sent to ([^0-9]+?) on/i);
  // Date string
  const dateMatch = text.match(/on (.+?) at/i);

  if (!codeMatch || !amountMatch) {
    return {
      code: '', amount: 0, recipient: '', rawDate: '', valid: false,
      error: 'Could not parse M-Pesa confirmation. Please forward the exact SMS.',
    };
  }

  return {
    code: codeMatch[1],
    amount: parseFloat(amountMatch[1].replace(/,/g, '')),
    recipient: recipientMatch?.[1]?.trim() ?? 'Unknown',
    rawDate: dateMatch?.[1] ?? new Date().toLocaleDateString(),
    valid: true,
  };
}
