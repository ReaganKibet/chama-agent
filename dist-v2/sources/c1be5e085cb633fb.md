# ✅ PRESENTATION CHECKLIST (15 MINUTES)

## PRE-PRESENTATION (Before you start)

- [ ] Have `.env` file with `GOOGLE_SHEETS_ID` and `GOOGLE_SERVICE_ACCOUNT_JSON` set
- [ ] Open PowerShell/Terminal in project directory
- [ ] Run `npm install` (if not done yet)
- [ ] Test the demo script: `npx ts-node scripts/demo.ts`
- [ ] Open your Google Sheet in a separate browser tab to show results
- [ ] Have these docs open:
  - [ ] PRESENTATION_CHEATSHEET.md (your talking points)
  - [ ] PRESENTATION_GUIDE.md (detailed explanations)

---

## DURING PRESENTATION

### Part 1: Introduction (0:00-1:00)
**Script:**
"We're building Chama Agent - an AI system that automates how savings groups manage money.

The problem: Group admins spend hours manually tracking payments, validating members, processing loans.

The solution: Automate everything - from M-Pesa payments to Google Sheets, with smart loan rules and monthly reminders."

**Visual:** Open Google Sheet in background to show it's connected

---

### Part 2: Run the Demo (1:00-14:00)

**Command:**
```powershell
npx ts-node scripts/demo.ts
```

**As it runs, narrate each section:**

#### Section 1: Member Registration (1:00-3:00)
```
✅ Registered: Alice Mwangi (254712345678)
✅ Registered: Bob Kipchoge (254798765432)
✅ Registered: Carol Okonkwo (254723456789)
```
**Say:** "Notice their NAMES are now recorded - not just phone numbers. This solves the missing names issue!"

#### Section 2: Payment Simulation (3:00-5:00)
```
✅ Payment recorded: Alice Mwangi | KES 1500 | Code: QR4M10A1V2W3
✅ Payment recorded: Bob Kipchoge | KES 2000 | Code: QR4M10A1V2W4
```
**Say:** "Each payment is captured with the M-Pesa code, amount, and timestamp - all automatically recorded to Sheets!"

#### Section 3: Loan Rules (5:00-8:00)
```
🏦 Loan Rules:
1. Must be member for 3+ months
2. Must meet current month's target
3. No active loans

Max Loan = Total Contributed × 2x
```
**Say:** "Here are the transparent rules. Let me show you them being applied..."

#### Section 4: Loan Applications (8:00-12:00)
```
📝 Loan Application: Alice Mwangi
   Requested: KES 3000
   Maximum Eligible: KES 3000
   ✅ Loan APPROVED
   📅 Due Date: 2026-05-09
```
**Say:** "Alice is eligible because she's been a member for months and met this month's target. Her loan is approved instantly and recorded."

#### Section 5: Monthly Reminders (12:00-14:00)
```
📢 Alice: You need KES 2000 more to reach target
🎉 Bob: Target met! Great work
```
**Say:** "These reminders are sent to members who haven't met their targets - keeping everyone engaged."

---

### Part 3: Summary Stats (14:00-14:30)
```
📊 Total Members: 3
💰 Total Contributed: KES 4500
📑 Active Loans: 1
✅ All data in Google Sheets!
```

**Switch to Google Sheet tab and show:**
- Members tab (3 members with names)
- Contributions tab (4 payments recorded)
- Loans tab (1 active loan)

---

### Part 4: Q&A (14:30-15:00)

**Likely questions & your answers:**

1. **Q: What about real M-Pesa?**
   A: "Currently using sandbox. In production, we connect directly to Daraja API - same recording logic applies."

2. **Q: How do reminders get sent?**
   A: "The system generates phone + message. We integrate with Twilio or Kopokopo for SMS delivery."

3. **Q: What if someone can't pay?**
   A: "The system tracks shortfalls. Admin sees it in Sheets and can follow up."

4. **Q: How many members can it handle?**
   A: "Google Sheets handles millions of rows. This system supports 1000+ members easily."

5. **Q: Is it secure?**
   A: "Uses Google's service account auth. In production: rate limiting, encryption, audit logs."

---

## POST-PRESENTATION (After Q&A)

- [ ] Thank them
- [ ] Share link to repository
- [ ] Offer to schedule follow-up for implementation details
- [ ] Take feedback

---

## BACKUP PLANS

**If demo fails:**
1. Show recorded terminal output from `DEMO_OUTPUT.txt` (run demo beforehand to save output)
2. Show screenshots of Google Sheets
3. Walk through code files to explain logic

**To save demo output:**
```powershell
npx ts-node scripts/demo.ts | Tee-Object -FilePath demo_output.txt
```

---

## FILES YOU'LL NEED OPEN

1. **PowerShell** - Terminal window
2. **Google Sheet** - Browser tab showing Sheets
3. **PRESENTATION_CHEATSHEET.md** - Talking points (in editor)
4. **Code files** (optional, only if asked):
   - `src/lib/loan-rules.ts`
   - `scripts/demo.ts`
   - `src/tools/RegisterMemberTool.ts`

---

## TIMING BREAKDOWN

| Time | What to Do | Duration |
|------|-----------|----------|
| 0:00 | Click run demo | - |
| 1:00 | Registration section finishes | 1 min |
| 3:00 | Payments section finishes | 2 min |
| 5:00 | Loan rules section finishes | 2 min |
| 8:00 | Loan eligibility/application | 3 min |
| 12:00 | Reminders section | 4 min |
| 14:00 | Switch to Sheets & show data | 1 min |
| 14:30 | Summary stats | 0.5 min |
| 14:30-15:00 | Q&A | 0.5 min |

---

## FINAL CHECKLIST

Before you present:
- [ ] Terminal is ready
- [ ] Google Sheet tab open
- [ ] PRESENTATION_CHEATSHEET.md visible
- [ ] Network connection is stable
- [ ] Time is set correctly
- [ ] Any screen sharing is configured
- [ ] Demo has been run successfully at least once

**You're ready! 🚀**

---

## IF SOMETHING GOES WRONG

**Demo doesn't run:**
1. Check Node version: `node --version`
2. Check dependencies: `npm install`
3. Check `.env` file has required vars
4. Check Google Sheet ID is correct

**Google Sheets not updating:**
1. Check `GOOGLE_SERVICE_ACCOUNT_JSON` is valid JSON
2. Verify service account has access to the sheet
3. Check network connection

**Names not showing:**
1. RegisterMemberTool now logs registrations - check console output
2. Manual verification: Open Sheets and check Members tab

---

## TALKING POINTS TO EMPHASIZE

✅ **Solved Problems:**
- Names are NOW recorded (was missing before)
- Payments auto-recorded with codes & timestamps
- Fair loan rules applied automatically
- Reminders keep members engaged
- Everything in one Google Sheet

✅ **Why This Matters:**
- Saves admin 5+ hours per month
- Transparent (everyone sees the rules)
- Scalable (works for any group size)
- Built for Africa (M-Pesa focused)

✅ **What's Next:**
- Real Daraja API integration
- WhatsApp/SMS reminders
- Admin dashboard
- Multi-group support

---

**Good luck with your presentation! You've got this! 💪**
