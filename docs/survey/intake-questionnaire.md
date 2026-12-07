# Personal OS Agent: pre-work questionnaire

The questions the owner answers before the workshop. It takes about 30 minutes, and the owner of the agent should answer it personally. The same wording is built into the Google Form by `create-intake-form.gs`; this page is the readable copy to review or send ahead.

**Do not type passwords or keys into the form.** Credentials go through the secure password link.

## Message to send with the form

> Hi Alex, here is the questionnaire for your agent: <form link>. It takes about 30 minutes and it's best if you answer it yourself. Your answers set the agent's starting rules, so the workshop can be spent on decisions instead of setup. There are no wrong answers: it keeps learning from what you approve and reject. The last box in Part 1 asks for the people it may hand work to (name, email, role, department): please have that list ready. Please don't put any passwords in the form.

## Part 1: you and your tools

| #   | Question                                                                     | Answer                                                    | Why we ask                                |
| --- | ---------------------------------------------------------------------------- | --------------------------------------------------------- | ----------------------------------------- |
| T1  | Business name, owner's name and role                                         | Three short answers                                       | Who the agent works for                   |
| T2  | Time zone and currency                                                       | Two dropdowns                                             | Times, deadlines and amounts              |
| T3  | Which email system do you use?                                               | Google Workspace / Microsoft 365 / Other                  | Which email connector to set up           |
| T4  | Which calendar?                                                              | Google / Microsoft / Other                                | Which calendar connector                  |
| T5  | Which team chat?                                                             | Slack / Microsoft Teams / Google Chat / None              | Where team notices go                     |
| T6  | Do you use WhatsApp for work on this phone number?                           | Yes / No                                                  | The agent only ever reads WhatsApp        |
| T7  | Which task or project tool do you use today?                                 | Notion / Asana / ClickUp / Trello / Monday / None / Other | Optional task mirror                      |
| T8  | Which CRM?                                                                   | Short text                                                | Context                                   |
| T9  | Which accounting software?                                                   | Short text                                                | Context                                   |
| T10 | Where are your files kept?                                                   | Google Drive / OneDrive or SharePoint / Dropbox / Other   | Context                                   |
| T11 | Roughly how many emails needing a reply do you get a day?                    | A number                                                  | Sizes the AI budget                       |
| T12 | How many people are on your team, and how many will receive delegated tasks? | Two numbers                                               | Team size                                 |
| T13 | Do you have a workspace admin, and who?                                      | Name and email                                            | Who sets up the private app               |
| T14 | Can you create a separate mailbox for the agent?                             | Yes / No / Not sure                                       | Recommended so nobody mistakes it for you |
| T15 | Any tools you want the agent to read from that are not listed?               | Long text, optional                                       | Anything we should plan for               |
| T16 | **People the agent may delegate to**                                         | One per line: name, email, role, department, chat handle  | Real names and emails for delegation      |

## Part 2: how you prioritise

| #   | Question                                                                                  | Answer                                            | Why we ask                                 |
| --- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| P1  | Rank these 10 areas from most to least important to your business                         | Ranking grid, 1 to 10                             | Decides what counts as important           |
| P2  | Anything missing from that list, or named differently?                                    | Short text                                        | Custom areas                               |
| P3  | Your 3 to 5 goals for this quarter. Revenue targets are welcome.                          | Up to five short answers                          | Work that advances a goal is scored higher |
| P4  | Your most important clients (Tier A), by name or email domain                             | One per line                                      | These always reach you                     |
| P5  | Other key clients (Tier B)                                                                | One per line, optional                            | Scored higher than strangers               |
| P6  | Other people whose messages always matter: board, investors, key partners                 | One per line, optional                            | Treated like Tier A                        |
| P7  | Family and school contacts whose urgent messages should always reach you                  | One per line, optional                            | A separate personal lane                   |
| P8  | Above what amount should the agent always ask you before anything is delegated?           | A number                                          | Money above this always asks you           |
| P9  | How quickly do you expect to reply to Tier A clients, other clients, your team, everyone? | Grid: same hour / same day / next day / this week | Reply expectations                         |

The 10 areas in P1: client relationships, money and revenue, strategic goals, people and HR, sales pipeline, legal and compliance, internal operations, suppliers and partners, reputation and brand, admin.

## Part 3: who handles what

| #   | Question                                                                                                                                            | Answer                                 | Why we ask                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | ---------------------------- |
| D1  | For each department (sales, accounts, HR, operations, suppliers, admin, and any you add): always delegate, ask you each time, or leave it with you? | Grid, plus a box for extra departments | **The core delegation rule** |
| D2  | For each department, who receives delegated work, and who is the backup?                                                                            | Name, backup name                      | Who gets the task            |
| D3  | When a delegated task has a due date, how long before it should the agent chase?                                                                    | Dropdown, default 3 hours              | Follow-up timing             |
| D4  | When a delegated task has no due date, how long after hand-off should the agent chase?                                                              | Dropdown, default 48 hours             | Follow-up timing             |

Names in D2 must match names in T16. Nothing is delegated to someone who is not on that list.

## Part 4: your time

| #   | Question                                                                            | Answer                                                  |
| --- | ----------------------------------------------------------------------------------- | ------------------------------------------------------- |
| C1  | Your working days and hours                                                         | Days, start time, end time                              |
| C2  | Focus time you want protected, for example 9 am to 11 am                            | A time range, optional                                  |
| C3  | Of your working day, how many minutes are realistically available for focused work? | A number, suggested 300                                 |
| C4  | The most priority tasks you want blocked into one day                               | A number                                                |
| C5  | Time reserved for important but not urgent work                                     | None / 60 minutes three days a week / daily             |
| C6  | Rules for your time, in your own words                                              | Long text, for example "no sales meetings before 10 am" |

## Part 5: interruptions and updates

| #   | Question                                                         | Answer                                                                                                           |
| --- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| N1  | When should the agent send you a summary? Pick up to three times | Tick up to three times                                                                                           |
| N2  | Interrupt me straight away only for                              | An urgent Tier A client issue / a VIP / a family or school emergency / a payment or legal deadline today / never |
| N3  | Outside working hours, what may interrupt you?                   | Same choices                                                                                                     |

## Part 6: agent set-up

| #   | Question                                                                             | Answer                                                          |
| --- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| A1  | Should approved emails go from the agent's own mailbox or from your address?         | Agent mailbox (recommended) / My address                        |
| A2  | Daily AI budget, extra budget for urgent work, and monthly ceiling                   | Three amounts                                                   |
| A3  | How far back should the agent read on its first run?                                 | 7 / 14 / 30 (recommended) / 60 days                             |
| A4  | Today, on a scale of 1 to 7: how overwhelmed are you, how in control, how effective? | Three scales                                                    |
| A5  | Optional: the 10-question stress check                                               | Ten scales (the statements are added by whoever sends the form) |

## Part 7: which would you do first?

Ten either-or situations. Pick the one you would deal with first. They set the agent's starting style (how quickly it treats things as urgent, how much it delegates, how readily it interrupts) and are cross-checked against your ranking in P1. Where they disagree, we talk it through at the workshop.

| #   | Option A                                                                | Option B                                                                         |
| --- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Q1  | A Tier A client needs a revised quote by 5 pm today                     | Work on the board pack due in three weeks, which delivers a quarterly goal       |
| Q2  | Clear five small urgent admin requests                                  | Spend an hour on your top quarterly goal                                         |
| Q3  | A staff member's pay has not arrived today                              | A key client wants a call tomorrow                                               |
| Q4  | Chase an overdue payment of $20,000 today                               | Fix a Tier A client's complaint today                                            |
| Q5  | Your sales team handles a new lead and you hear about it in the summary | You are told about every new lead as it arrives                                  |
| Q6  | HR questions go straight to your HR lead                                | HR questions come to you first                                                   |
| Q7  | A supplier chasing an invoice goes straight to your finance person      | You see every supplier payment chase                                             |
| Q8  | During focus time, interrupt me for an urgent Tier A client issue       | Protect focus time; tell me at the next summary unless I would miss the deadline |
| Q9  | An investor emails at 10 pm about a 9 am call: notify me tonight        | Put it at the top of my morning plan                                             |
| Q10 | A 48-hour "exclusive" offer from someone you don't know                 | Nothing; ignore unknown senders' deadlines                                       |

## What is never set by this questionnaire

Hard rules: client meetings are never moved, the agent never sends on WhatsApp, payment-detail changes always need verification, and nothing is delegated outside your team.
