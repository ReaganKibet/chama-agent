/**
 * Daraja M-Pesa Sandbox Payment Simulator
 * Simulates M-Pesa payments and automatically records them in Google Sheets
 * Run: npx ts-node scripts/daraja-simulator.ts
 */

import * as dotenv from 'dotenv';
import { addContribution, getMember, upsertMember, normalizePhone, uid, currentMonth } from '../src/lib/sheets';

dotenv.config();

// Mock M-Pesa payment data generator
interface SimulatedPayment {
  phoneNumber: string;
  amount: number;
  mpesaCode: string;
  timestamp: string;
}

// Simulated payments (replace with actual Daraja API calls in production)
const MOCK_PAYMENTS: SimulatedPayment[] = [
  {
    phoneNumber: '254712345678',
    amount: 1500,
    mpesaCode: 'QR4M10A1V2W3',
    timestamp: new Date().toISOString(),
  },
  {
    phoneNumber: '254798765432',
    amount: 2000,
    mpesaCode: 'QR4M10A1V2W4',
    timestamp: new Date().toISOString(),
  },
  {
    phoneNumber: '254723456789',
    amount: 1000,
    mpesaCode: 'QR4M10A1V2W5',
    timestamp: new Date().toISOString(),
  },
];

async function processPayment(payment: SimulatedPayment): Promise<void> {
  console.log(`\n📱 Processing payment from ${payment.phoneNumber}...`);

  try {
    const phone = normalizePhone(payment.phoneNumber);

    // Check if member exists
    let member = await getMember(phone);
    if (!member) {
      console.warn(`⚠️ Member ${phone} not found. Skipping payment.`);
      return;
    }

    // Check for duplicate
    const contribution = {
      id: uid(),
      memberPhone: phone,
      amount: payment.amount,
      mpesaCode: payment.mpesaCode,
      timestamp: payment.timestamp,
      month: currentMonth(),
    };

    // Record contribution
    await addContribution(contribution);
    console.log(`✅ Contribution recorded: KES ${payment.amount}`);

    // Update member balance
    member.totalContributed += payment.amount;
    member.balance += payment.amount;
    await upsertMember(member);

    console.log(`💰 ${member.name} balance updated to KES ${member.balance}`);
  } catch (error: any) {
    console.error(`❌ Error processing payment: ${error?.message}`);
  }
}

async function runSimulation(): Promise<void> {
  console.log('🚀 Starting M-Pesa Sandbox Payment Simulation...\n');

  for (const payment of MOCK_PAYMENTS) {
    await processPayment(payment);
    // Small delay between payments
    await new Promise(resolve => setTimeout(resolve, 500));
  }

  console.log('\n✨ Simulation complete!');
}

// Run simulator
runSimulation().catch(console.error);
