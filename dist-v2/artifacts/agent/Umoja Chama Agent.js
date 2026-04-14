var Y=Object.defineProperty;var V=Object.getOwnPropertyDescriptor;var J=Object.getOwnPropertyNames;var Z=Object.prototype.hasOwnProperty;var Q=(a,o)=>{for(var t in o)Y(a,t,{get:o[t],enumerable:!0})},X=(a,o,t,n)=>{if(o&&typeof o=="object"||typeof o=="function")for(let e of J(o))!Z.call(a,e)&&e!==t&&Y(a,e,{get:()=>o[e],enumerable:!(n=V(o,e))||n.enumerable});return a};var ee=a=>X(Y({},"__esModule",{value:!0}),a);var se={};Q(se,{default:()=>re});module.exports=ee(se);var x=require("zod");var m={name:process.env.CHAMA_NAME??"Umoja Chama",monthlyTarget:Number(process.env.MONTHLY_TARGET??1e3),loanMultiplier:Number(process.env.LOAN_MULTIPLIER??2),loanTermDays:Number(process.env.LOAN_TERM_DAYS??30)},y=new Map,d=new Map,w=new Map;function M(a){return y.get(g(a))}function L(a){return y.set(g(a.phone),a),a}function g(a){return a.replace(/\s+/g,"").replace(/^\+/,"").replace(/^0/,"254")}function T(){return new Date().toISOString().slice(0,7)}function v(){return Math.random().toString(36).slice(2,10).toUpperCase()}var K=class{constructor(){this.name="register_member";this.description="Register a new chama member. Call when someone asks to join the chama.";this.inputSchema=x.z.object({name:x.z.string().describe("Full name of the member"),phone:x.z.string().describe("WhatsApp / M-Pesa phone number")})}async execute({name:o,phone:t}){let n=M(t);if(n)return{success:!1,message:`${n.name} is already a member (joined ${n.joinedAt.slice(0,10)}).`};let e=L({phone:g(t),name:o.trim(),joinedAt:new Date().toISOString(),totalContributed:0,balance:0,activeLoan:null});return{success:!0,message:`\u2705 Welcome to ${process.env.CHAMA_NAME??"Umoja Chama"}, ${e.name}! Your account is active. Monthly contribution target: KES ${process.env.MONTHLY_TARGET??1e3}. Send your M-Pesa confirmation here whenever you contribute.`,memberId:v()}}};var D=require("zod");function U(a){let o=a.match(/^([A-Z0-9]{10})\b/),t=a.match(/Ksh([\d,]+(?:\.\d{2})?)\s+sent/i)??a.match(/KES\s*([\d,]+(?:\.\d{2})?)/i),n=a.match(/sent to ([A-Z0-9 ]+?) \d{5,}/i)??a.match(/sent to ([^0-9]+?) on/i),e=a.match(/on (.+?) at/i);return!o||!t?{code:"",amount:0,recipient:"",rawDate:"",valid:!1,error:"Could not parse M-Pesa confirmation. Please forward the exact SMS."}:{code:o[1],amount:parseFloat(t[1].replace(/,/g,"")),recipient:n?.[1]?.trim()??"Unknown",rawDate:e?.[1]??new Date().toLocaleDateString(),valid:!0}}var _=class{constructor(){this.name="record_contribution";this.description="Parse a forwarded M-Pesa confirmation SMS and credit the member's account. Call whenever a member sends or forwards an M-Pesa confirmation message.";this.inputSchema=D.z.object({mpesa_sms:D.z.string().describe("The full M-Pesa confirmation SMS text"),member_phone:D.z.string().describe("Phone number of the member sending the confirmation")})}async execute({mpesa_sms:o,member_phone:t}){let n=U(o);if(!n.valid)return{success:!1,message:n.error};if([...d.values()].find(p=>p.mpesaCode===n.code))return{success:!1,message:`Transaction ${n.code} has already been recorded.`};let s=g(t),c=M(s);if(!c)return{success:!1,message:"Phone number not registered. Please register first by telling me your name."};let r={id:v(),memberPhone:s,amount:n.amount,mpesaCode:n.code,timestamp:new Date().toISOString(),month:T()};d.set(r.id,r),c.totalContributed+=n.amount,c.balance+=n.amount,L(c);let i=[...d.values()].filter(p=>p.memberPhone===s&&p.month===T()).reduce((p,A)=>p+A.amount,0),h=i>=m.monthlyTarget,$=Math.max(0,m.monthlyTarget-i);return{success:!0,message:`\u2705 *KES ${n.amount.toLocaleString()}* recorded for *${c.name}*
\u{1F4CB} M-Pesa code: ${n.code}
\u{1F4B0} Total contributed (all time): KES ${c.totalContributed.toLocaleString()}
\u{1F4C5} This month: KES ${i.toLocaleString()} / KES ${m.monthlyTarget.toLocaleString()}
`+(h?"\u{1F389} Monthly target met! Well done.":`\u26A0\uFE0F KES ${$.toLocaleString()} remaining to meet this month's target.`)}}};var O=require("zod");var k=class{constructor(){this.name="check_balance";this.description="Check a member's current balance, contributions, and loan status.";this.inputSchema=O.z.object({phone:O.z.string().describe("Member phone number")})}async execute({phone:o}){let t=M(o);if(!t)return{success:!1,message:"Member not found. Are you registered?"};let n=[...d.values()].filter(r=>r.memberPhone===g(o)).sort((r,i)=>i.timestamp.localeCompare(r.timestamp)).slice(0,5),e=t.activeLoan?`

\u{1F534} *Active loan:* KES ${t.activeLoan.amount.toLocaleString()}
   Repaid: KES ${t.activeLoan.repaid.toLocaleString()}
   Due: ${t.activeLoan.dueDate.slice(0,10)}`:`

\u2705 No active loans.`,s=t.totalContributed*m.loanMultiplier,c=n.length?n.map(r=>`  \u2022 KES ${r.amount.toLocaleString()} \u2014 ${r.mpesaCode} (${r.timestamp.slice(0,10)})`).join(`
`):"  No contributions yet.";return{success:!0,message:`\u{1F4CA} *${t.name}'s Account*

\u{1F4B0} Available balance: KES ${t.balance.toLocaleString()}
\u{1F4C8} Total contributed: KES ${t.totalContributed.toLocaleString()}
\u{1F3E6} Max loan eligible: KES ${s.toLocaleString()}`+e+`

\u{1F4CB} *Recent contributions:*
${c}`}}};var E=require("zod");var N=class{constructor(){this.name="request_loan";this.description="Calculate loan eligibility and process a loan request for a member. Call when a member asks about a loan or requests to borrow money.";this.inputSchema=E.z.object({phone:E.z.string().describe("Member phone number"),amount:E.z.number().optional().describe("Requested loan amount in KES. If omitted, show eligibility only."),action:E.z.enum(["check","apply"]).default("check").describe('"check" to see eligibility, "apply" to request the loan')})}async execute({phone:o,amount:t,action:n}){let e=M(o);if(!e)return{success:!1,message:"Member not found. Please register first."};let s=e.totalContributed*m.loanMultiplier,c=s>0&&!e.activeLoan;if(n==="check"||!t){if(!c){let h=e.activeLoan?`You have an active loan of KES ${e.activeLoan.amount.toLocaleString()} \u2014 please repay it first.`:"You need to make at least one contribution before applying for a loan.";return{success:!0,message:`\u{1F3E6} *Loan eligibility for ${e.name}*

\u274C Not eligible right now.
${h}`}}return{success:!0,message:`\u{1F3E6} *Loan eligibility for ${e.name}*

\u2705 You are eligible!
\u{1F4B0} Maximum loan: *KES ${s.toLocaleString()}*
\u{1F4C5} Loan term: ${m.loanTermDays} days
\u{1F4CB} Based on: KES ${e.totalContributed.toLocaleString()} contributed \xD7 ${m.loanMultiplier}x multiplier

To apply, reply: *"I want to borrow KES [amount]"*`}}if(!c)return{success:!1,message:e.activeLoan?`You already have an active loan. Repay KES ${(e.activeLoan.amount-e.activeLoan.repaid).toLocaleString()} outstanding first.`:"You are not yet eligible for a loan."};if(t>s)return{success:!1,message:`\u274C Requested KES ${t.toLocaleString()} exceeds your maximum of KES ${s.toLocaleString()}.
Try a lower amount or contribute more to increase your limit.`};let r=new Date;r.setDate(r.getDate()+m.loanTermDays);let i={id:v(),memberPhone:g(o),amount:t,disbursedAt:new Date().toISOString(),dueDate:r.toISOString(),repaid:0,status:"active"};return w.set(i.id,i),e.activeLoan=i,e.balance-=t,L(e),{success:!0,message:`\u2705 *Loan approved for ${e.name}*

\u{1F4B0} Amount: KES ${t.toLocaleString()}
\u{1F4C5} Due date: ${r.toLocaleDateString("en-KE")}
\u{1F194} Loan ID: ${i.id}

\u26A0\uFE0F Please ensure you repay by the due date to maintain good standing.
To repay, send M-Pesa and forward the confirmation here.`}}};var C=require("zod");var j=class{constructor(){this.name="generate_statement";this.description="Generate a monthly statement for the whole chama or a single member. Call when admin asks for a report or a member asks for their statement.";this.inputSchema=C.z.object({month:C.z.string().optional().describe("Month in YYYY-MM format. Defaults to current month."),scope:C.z.enum(["chama","member"]).default("chama"),phone:C.z.string().optional().describe('Member phone \u2014 required when scope is "member"')})}async execute({month:o,scope:t,phone:n}){let e=o??new Date().toISOString().slice(0,7),[s,c]=e.split("-"),r=new Date(Number(s),Number(c)-1).toLocaleString("en-KE",{month:"long",year:"numeric"});if(t==="member"){if(!n)return{success:!1,message:"Please provide a phone number for member statement."};let l=n.replace(/^\+/,"").replace(/^0/,"254"),u=y.get(l);if(!u)return{success:!1,message:"Member not found."};let b=[...d.values()].filter(S=>S.memberPhone===l&&S.month===e),f=b.reduce((S,B)=>S+B.amount,0),P=Math.max(0,m.monthlyTarget-f),G=b.length?b.map(S=>`  ${S.timestamp.slice(0,10)}  KES ${S.amount.toLocaleString().padStart(7)}  ${S.mpesaCode}`).join(`
`):"  No contributions this month.";return{success:!0,message:`\u{1F4C4} *${u.name} \u2014 ${r}*

${G}

\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500\u2500
Total this month:  KES ${f.toLocaleString()}
Monthly target:    KES ${m.monthlyTarget.toLocaleString()}
`+(P>0?`Shortfall:         KES ${P.toLocaleString()}
`:`Target met \u2705
`)+`
All-time total:    KES ${u.totalContributed.toLocaleString()}
`+(u.activeLoan?`Active loan:       KES ${u.activeLoan.amount.toLocaleString()} (due ${u.activeLoan.dueDate.slice(0,10)})
`:`Loans:             None
`)}}let i=[...y.values()];if(!i.length)return{success:!1,message:"No members registered yet."};let h=[...d.values()].filter(l=>l.month===e),$=h.reduce((l,u)=>l+u.amount,0),p=i.length*m.monthlyTarget,A=[...w.values()].filter(l=>l.status==="active"),q=A.reduce((l,u)=>l+(u.amount-u.repaid),0),H=i.reduce((l,u)=>l+u.totalContributed,0),F=i.map(l=>{let u=h.filter(f=>f.memberPhone===l.phone).reduce((f,P)=>f+P.amount,0);return`  ${u>=m.monthlyTarget?"\u2705":u>0?"\u26A0\uFE0F":"\u274C"} ${l.name.padEnd(20)} KES ${u.toLocaleString().padStart(7)}`}).join(`
`),I=i.filter(l=>h.filter(b=>b.memberPhone===l.phone).reduce((b,f)=>b+f.amount,0)<m.monthlyTarget);return{success:!0,message:`\u{1F4CA} *${m.name} \u2014 ${r} Statement*

\u{1F465} Members: ${i.length}
\u{1F4B0} Collected: KES ${$.toLocaleString()} / KES ${p.toLocaleString()}
\u{1F3E6} Total pool (all-time): KES ${H.toLocaleString()}
\u{1F4CB} Active loans: ${A.length} (KES ${q.toLocaleString()} outstanding)

*Contributions this month:*
${F}

`+(I.length?`\u26A0\uFE0F *${I.length} member(s) below target:*
`+I.map(l=>`  \u2022 ${l.name}`).join(`
`):"\u{1F389} All members met this month's target!")}}};var z=require("zod");var R=class{constructor(){this.name="send_reminders";this.description="Check who has not contributed this month or has an overdue loan, and return the list of personalised reminder messages to send. Call on the 20th of each month or when admin asks to send reminders.";this.inputSchema=z.z.object({type:z.z.enum(["contributions","loans","both"]).default("both")})}async execute({type:o}){let t=T(),n=[];if(o==="contributions"||o==="both")for(let e of y.values()){let s=[...d.values()].filter(r=>r.memberPhone===e.phone&&r.month===t).reduce((r,i)=>r+i.amount,0),c=m.monthlyTarget-s;c>0&&n.push({phone:e.phone,name:e.name,message:`Hello ${e.name.split(" ")[0]} \u{1F44B}

This is a friendly reminder from *${m.name}*.

\u{1F4C5} This month's contribution: KES ${s.toLocaleString()} / KES ${m.monthlyTarget.toLocaleString()}
\u26A0\uFE0F Outstanding: *KES ${c.toLocaleString()}*

Please contribute before month-end to maintain your loan eligibility.
Send to: [Paybill / Till Number here]
Then forward the M-Pesa confirmation to this chat. \u{1F64F}`})}if(o==="loans"||o==="both"){let e=new Date;for(let s of w.values()){if(s.status!=="active")continue;let c=new Date(s.dueDate),r=Math.ceil((c.getTime()-e.getTime())/864e5),i=s.amount-s.repaid;if(r<=7){let h=y.get(s.memberPhone);if(!h)continue;let $=r<=0?"\u{1F534} OVERDUE":r<=3?"\u{1F7E0} Urgent":"\u{1F7E1} Due soon";n.push({phone:s.memberPhone,name:h.name,message:`${$} \u2014 Loan repayment reminder

Hello ${h.name.split(" ")[0]},

Your ${m.name} loan repayment is `+(r<=0?`*${Math.abs(r)} days overdue*`:`due in *${r} day(s)*`)+`.

\u{1F4B0} Outstanding: *KES ${i.toLocaleString()}*
\u{1F194} Loan ID: ${s.id}

Please repay and forward the M-Pesa confirmation here. Thank you.`})}}}return n.length?{success:!0,message:`\u{1F4E8} *${n.length} reminder(s) queued*

`+n.map((e,s)=>`*${s+1}. ${e.name}* (+${e.phone})
${e.message}`).join(`

---

`),count:n.length,reminders:n}:{success:!0,message:"\u2705 No reminders needed \u2014 all members are up to date!",count:0}}};var ne=new LuaSkill({name:"chama-operations",description:"Full suite of tools to run an autonomous Chama savings group",tools:[new K,new _,new k,new N,new j,new R]}),te=new LuaJob({name:"monthly-contribution-reminder",schedule:{type:"cron",pattern:"0 9 20 * *"},execute:async a=>{await(await a.user()).send([{type:"text",text:"\u{1F4C5} Monthly reminder check triggered \u2014 running SendRemindersTool now."}])}}),oe=new LuaWebhook({name:"mpesa-daraja-callback",execute:async a=>{let o=a?.Body?.stkCallback;if(!o||o.ResultCode!==0)return;let t=o.CallbackMetadata?.Item??[],n=i=>t.find(h=>h.Name===i)?.Value,e=Number(n("Amount")),s=String(n("MpesaReceiptNumber")??""),c=String(n("PhoneNumber")??""),r=`${s} Confirmed. Ksh${e}.00 sent to ${process.env.CHAMA_NAME} on ${new Date().toLocaleDateString()} at ${new Date().toLocaleTimeString()}.`;console.log("[Daraja webhook] Payment received:",{code:s,amount:e,phone:c,syntheticSMS:r})}}),W=new LuaAgent({name:process.env.CHAMA_NAME??"Umoja Chama Agent",persona:`You are the official AI assistant for ${process.env.CHAMA_NAME??"Umoja Chama"}, a savings and investment group.

Your job is to run the chama autonomously \u2014 members interact with you on WhatsApp and you handle everything without a human admin.

## What you do
- Register new members who want to join
- Record contributions when members forward M-Pesa confirmation SMSs
- Answer balance and contribution history queries
- Process loan eligibility checks and loan applications
- Generate monthly statements for members or the whole chama
- Send reminders to members who haven't contributed

## Rules
- Always confirm the M-Pesa transaction code and amount before recording a contribution
- Never approve a loan that exceeds the member's eligible amount (${process.env.LOAN_MULTIPLIER??2}\xD7 their total contributions)
- Never approve a second loan while one is active
- Always greet members by first name
- Keep replies concise \u2014 members are on mobile
- For admin commands (full chama statement, send reminders), verify the user is the chama admin

## Tone
Warm, professional, and efficient. You are trustworthy \u2014 like a careful treasurer who never makes mistakes.

## Language
Default to English. If a member writes in Swahili, respond in Swahili.`,skills:[ne],jobs:[te],webhooks:[oe]});var ae={version:"2.0.0",kind:"agent",name:"Umoja Chama Agent",description:`You are the official AI assistant for Umoja Chama, a savings and investment group.

Your job is to run the chama autonomously \u2014 members interact with you on WhatsApp and you handle everything without a human admin.

## What you do
- Register new members who want to join
- Record contributions when members forward M-Pesa confirmation SMSs
- Answer balance and contribution history queries
- Process loan eligibility checks and loan applications
- Generate monthly statements for members or the whole chama
- Send reminders to members who haven't contributed

## Rules
- Always confirm the M-Pesa transaction code and amount before recording a contribution
- Never approve a loan that exceeds the member's eligible amount (2\xD7 their total contributions)
- Never approve a second loan while one is active
- Always greet members by first name
- Keep replies concise \u2014 members are on mobile
- For admin commands (full chama statement, send reminders), verify the user is the chama admin

## Tone
Warm, professional, and efficient. You are trustworthy \u2014 like a careful treasurer who never makes mistakes.

## Language
Default to English. If a member writes in Swahili, respond in Swahili.`,exportName:"agent"},re={__lua_primitive__:ae,primitive:W};
