// ─── M-Pesa Confirmation Parser ──────────────────────────────────────────────
// Parses the standard Safaricom confirmation SMS your members forward to you.
//
// Sample SMS:
//  "RHK7X4T1QM Confirmed. Ksh1,000.00 sent to UMOJA CHAMA 400200 on 9/4/26
//   at 12:34 PM. New M-PESA balance is Ksh2,345.00. Transaction cost, Ksh0.00"

export interface ParsedMpesa {
  code: string;      // transaction code
  amount: number;    // KES
  recipient: string;
  rawDate: string;
  valid: boolean;
  error?: string;
}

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
    return { code: '', amount: 0, recipient: '', rawDate: '', valid: false,
             error: 'Could not parse M-Pesa confirmation. Please forward the exact SMS.' };
  }

  return {
    code: codeMatch[1],
    amount: parseFloat(amountMatch[1].replace(/,/g, '')),
    recipient: recipientMatch?.[1]?.trim() ?? 'Unknown',
    rawDate: dateMatch?.[1] ?? new Date().toLocaleDateString(),
    valid: true,
  };
}
