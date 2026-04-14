#!/usr/bin/env ts-node
/**
 * CHAMA AGENT - COMPLETE DEMO SCRIPT
 * Demonstrates all features:
 * 1. Member Registration (with Google Sheets recording)
 * 2. Payment Simulation (Daraja sandbox)
 * 3. Loan Rules & Validation
 * 4. Monthly Reminders
 * 
 * Run: npx ts-node scripts/demo.ts
 */

import * as dotenv from 'dotenv';
import {
  upsertMember, addContribution, addLoan, getAllMembers, getMember,
  normalizePhone, uid, currentMonth, config, getMemberContributions,
} from '../src/lib/sheets';
import {
  calculateLoanEligibility, validateLoanApplication, getLoanRulesText,
} from '../src/lib/loan-rules';

dotenv.config();

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SECTION 1: MEMBER REGISTRATION
// ─────────────────────────────────────────────────────────────────────────────

async function demoMemberRegistration(): Promise<void> {
  console.log('\n' + '═'.repeat(80));
  console.log('📝 SECTION 1: MEMBER REGISTRATION');
  console.log('═'.repeat(80));
  console.log('This demonstrates automatic Google Sheets recording when members register\n');

  const newMembers = [
    { name: 'Alice Mwangi', phone: '254712345678' },
    { name: 'Bob Kipchoge', phone: '254798765432' },
    { name: 'Carol Okonkwo', phone: '254723456789' },
  ];

  for (const member of newMembers) {
    try {
      const normalized = normalizePhone(member.phone);
      const existing = await getMember(normalized);

      if (existing) {
        console.log(`⚠️  ${member.name} already registered`);
        continue;
      }

      await upsertMember({
        phone: normalized,
        name: member.name,
        joinedAt: new Date().toISOString(),
        totalContributed: 0,
        balance: 0,
        activeLoan: null,
      });

      console.log(`✅ Registered: ${member.name} (${normalized})`);
    } catch (error: any) {
      console.error(`❌ Error: ${error?.message}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SECTION 2: PAYMENT SIMULATION (Daraja Sandbox)
// ─────────────────────────────────────────────────────────────────────────────

async function demoPaymentSimulation(): Promise<void> {
  console.log('\n' + '═'.repeat(80));
  console.log('💳 SECTION 2: M-PESA PAYMENT SIMULATION (Daraja Sandbox)');
  console.log('═'.repeat(80));
  console.log('Simulating M-Pesa sandbox payments that auto-record in Google Sheets\n');

  const simulatedPayments = [
    { phone: '254712345678', amount: 1500, code: 'QR4M10A1V2W3' },
    { phone: '254798765432', amount: 2000, code: 'QR4M10A1V2W4' },
    { phone: '254723456789', amount: 1000, code: 'QR4M10A1V2W5' },
    { phone: '254712345678', amount: 500, code: 'QR4M10A1V2W6' },
  ];

  for (const payment of simulatedPayments) {
    try {
      const phone = normalizePhone(payment.phone);
      const member = await getMember(phone);

      if (!member) {
        console.log(`⚠️  Skipping payment from unregistered number: ${phone}`);
        continue;
      }

      // Record contribution
      await addContribution({
        id: uid(),
        memberPhone: phone,
        amount: payment.amount,
        mpesaCode: payment.code,
        timestamp: new Date().toISOString(),
        month: currentMonth(),
      });

      // Update member balance
      member.totalContributed += payment.amount;
      member.balance += payment.amount;
      await upsertMember(member);

      console.log(
        `✅ Payment recorded: ${member.name} | KES ${payment.amount} | Code: ${payment.code} | New Balance: KES ${member.balance}`
      );
    } catch (error: any) {
      console.error(`❌ Error processing payment: ${error?.message}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SECTION 3: LOAN RULES & ELIGIBILITY VALIDATION
// ─────────────────────────────────────────────────────────────────────────────

async function demoLoanRules(): Promise<void> {
  console.log('\n' + '═'.repeat(80));
  console.log('🏦 SECTION 3: LOAN RULES & ELIGIBILITY VALIDATION');
  console.log('═'.repeat(80));

  console.log(getLoanRulesText());

  console.log('\n--- Checking Eligibility for Each Member ---\n');

  const members = await getAllMembers();

  for (const member of members) {
    console.log(`\n📋 ${member.name} (${member.phone})`);
    console.log(`   Total Contributed: KES ${member.totalContributed}`);
    console.log(`   Current Balance: KES ${member.balance}`);

    try {
      const eligibility = await calculateLoanEligibility(member);

      console.log(`   Status: ${eligibility.reason}`);
      if (eligibility.isEligible) {
        console.log(`   ✅ Max Loan: KES ${eligibility.maxLoanAmount.toLocaleString()}`);
        console.log(`   📅 Loan Term: ${config.loanTermDays} days`);
      }
    } catch (error: any) {
      console.error(`   ❌ Error: ${error?.message}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SECTION 4: LOAN APPLICATION & PROCESSING
// ─────────────────────────────────────────────────────────────────────────────

async function demoLoanApplication(): Promise<void> {
  console.log('\n' + '═'.repeat(80));
  console.log('📑 SECTION 4: LOAN APPLICATION & PROCESSING');
  console.log('═'.repeat(80));
  console.log('Members with enough contributions can apply for loans\n');

  const members = await getAllMembers();
  const eligibleMembers = [];

  for (const member of members) {
    const eligibility = await calculateLoanEligibility(member);
    if (eligibility.isEligible) {
      eligibleMembers.push({ member, maxAmount: eligibility.maxLoanAmount });
    }
  }

  if (eligibleMembers.length === 0) {
    console.log('⚠️  No eligible members for loans at this time');
    return;
  }

  for (const { member, maxAmount } of eligibleMembers) {
    const requestedAmount = Math.floor(maxAmount * 0.8); // Request 80% of max

    console.log(`\n📝 Loan Application: ${member.name}`);
    console.log(`   Requested: KES ${requestedAmount}`);
    console.log(`   Maximum Eligible: KES ${maxAmount}`);

    const validation = validateLoanApplication(member, requestedAmount, maxAmount);

    if (validation.valid) {
      try {
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + config.loanTermDays);

        const loan = {
          id: uid(),
          memberPhone: member.phone,
          amount: requestedAmount,
          disbursedAt: new Date().toISOString(),
          dueDate: dueDate.toISOString(),
          repaid: 0,
          status: 'active' as const,
        };

        await addLoan(loan);

        member.activeLoan = loan;
        await upsertMember(member);

        console.log(`   ✅ Loan APPROVED and recorded in Google Sheets`);
        console.log(`   📅 Due Date: ${loan.dueDate.slice(0, 10)}`);
      } catch (error: any) {
        console.error(`   ❌ Error approving loan: ${error?.message}`);
      }
    } else {
      console.log(`   ❌ Loan REJECTED: ${validation.error}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// DEMO SECTION 5: MONTHLY PAYMENT REMINDERS
// ─────────────────────────────────────────────────────────────────────────────

async function demoMonthlyReminders(): Promise<void> {
  console.log('\n' + '═'.repeat(80));
  console.log('📢 SECTION 5: MONTHLY PAYMENT REMINDERS');
  console.log('═'.repeat(80));
  console.log('Automated reminders to members who haven\'t met their monthly targets\n');

  const members = await getAllMembers();
  const month = currentMonth();

  for (const member of members) {
    try {
      const contributions = await getMemberContributions(member.phone);
      const monthContribs = contributions.filter(c => c.month === month);
      const monthTotal = monthContribs.reduce((sum, c) => sum + c.amount, 0);
      const shortfall = Math.max(0, config.monthlyTarget - monthTotal);

      if (shortfall > 0) {
        console.log(
          `📧 ${member.name}: ${member.name}, you need KES ${shortfall} more to reach KES ${config.monthlyTarget} target`
        );
      } else {
        console.log(`🎉 ${member.name}: Target met! KES ${monthTotal} contributed this month`);
      }
    } catch (error: any) {
      console.error(`❌ Error: ${error?.message}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SUMMARY & STATISTICS
// ─────────────────────────────────────────────────────────────────────────────

async function showSummary(): Promise<void> {
  console.log('\n' + '═'.repeat(80));
  console.log('📊 SUMMARY & STATISTICS');
  console.log('═'.repeat(80) + '\n');

  const members = await getAllMembers();

  if (members.length === 0) {
    console.log('No members registered');
    return;
  }

  let totalContributed = 0;
  let totalBalance = 0;
  let activeLoanCount = 0;

  for (const member of members) {
    totalContributed += member.totalContributed;
    totalBalance += member.balance;
    if (member.activeLoan) activeLoanCount++;
  }

  console.log(`Total Members: ${members.length}`);
  console.log(`Total Contributed (All Time): KES ${totalContributed.toLocaleString()}`);
  console.log(`Total Balance: KES ${totalBalance.toLocaleString()}`);
  console.log(`Active Loans: ${activeLoanCount}`);
  console.log(`Monthly Target per Member: KES ${config.monthlyTarget}`);
  console.log(`Loan Multiplier: ${config.loanMultiplier}x`);
  console.log(`Loan Term: ${config.loanTermDays} days`);
}

// ─────────────────────────────────────────────────────────────────────────────
// MAIN EXECUTION
// ─────────────────────────────────────────────────────────────────────────────

async function runDemo(): Promise<void> {
  console.log('\n');
  console.log('╔' + '═'.repeat(78) + '╗');
  console.log('║' + ' '.repeat(20) + '🚀 CHAMA AGENT - COMPLETE DEMO SCRIPT 🚀' + ' '.repeat(16) + '║');
  console.log('║' + ' '.repeat(78) + '║');
  console.log('║' + ' Demonstrating: Member Registration • Payment Simulation • Loan Rules' + ' '.repeat(10) + '║');
  console.log('║' + ' Monthly Reminders • Google Sheets Integration' + ' '.repeat(33) + '║');
  console.log('╚' + '═'.repeat(78) + '╝\n');

  try {
    await demoMemberRegistration();
    await demoPaymentSimulation();
    await demoLoanRules();
    await demoLoanApplication();
    await demoMonthlyReminders();
    await showSummary();

    console.log('\n' + '═'.repeat(80));
    console.log('✅ DEMO COMPLETE!');
    console.log('═'.repeat(80));
    console.log('\n📌 All data has been recorded in your Google Sheets!\n');
  } catch (error: any) {
    console.error('\n❌ DEMO FAILED:', error?.message || error);
    process.exit(1);
  }
}

runDemo();
