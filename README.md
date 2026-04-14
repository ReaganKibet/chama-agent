# Chama Agent

The Chama Agent is an autonomous AI assistant powered by the `lua-cli` framework designed to manage and operationalize a Chama (savings group) on WhatsApp. It uses Google Sheets as a persistent data store for all its operations and integrates natively with Safaricom's M-Pesa via Daraja APIs for payments.

## Agent Persona
The agent acts as an intelligent assistant for the Chama (e.g., Umoja Chama). It is professional, concise, and warm, with the ability to communicate in both English and Swahili. It tracks balances, loans, and contributions effectively in KES.

## Skills

### Chama Operations (`chama-operations`)
This skill provides a full suite of tools for managing savings group operations:

- **RegisterMemberTool**: Registers a new member in the system when they want to join the Chama.
- **RecordContributionTool**: Records and verifies a contribution made by a member (e.g., when they forward an M-Pesa SMS confirmation).
- **CheckBalanceTool**: Allows members to query their balances, total contributions, or general financial standing.
- **LoanRequestTool**: Handles inquiries about loans, managing limits, and processing loan requests.
- **MonthlyStatementTool**: Generates and provides financial statements and reports when requested by members or administrators.
- **SendRemindersTool**: Empowers the admin to automatically identify and chase defaulters or members falling behind on monthly targets.
- **StkPushTool**: Initiates an M-Pesa STK Push request directly to a member's phone to request payment for contributions or loan repayments seamlessly.

## Jobs (Background Tasks)

### Monthly Contribution Reminder (`monthly-contribution-reminder`)
A cron job that executes on the 20th of every month at 9:00 AM. It sends automated reminders to members to ensure they meet their monthly contribution targets.

## Webhooks

### M-Pesa Daraja Callback (`mpesa-daraja-callback`)
A webhook used to receive asynchronous Safaricom Daraja STK Push callbacks. When a member successfully completes an STK push payment on their phone, the webhook triggers, processes the transaction, securely records the contribution in Google Sheets, updates their balance, and sends a confirmation receipt to both the member and the group admin.
