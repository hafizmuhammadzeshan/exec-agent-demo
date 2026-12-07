# Pre-work survey: form, import, engine

The client answers a questionnaire; the dashboard's importer turns the answers into the agent's settings and team list; the routing engine reads them. One schema is shared by the web app and the import: `src/lib/survey/survey.ts` (`SurveySettingsSchema`).

```
Google Form ──CSV──▶ pnpm survey:import ──▶ settings.json + team.json ──push──▶ n8n engine (survey/import, team/set)
```

## 1. Create the form (once)

`docs/survey/intake-questionnaire.md` is the readable copy of the questions. To build the Google Form from it:

1. Open <https://script.google.com> and create a project.
2. Paste `docs/survey/create-intake-form.gs` over the default code, save.
3. Run `createIntakeForm`, approve the permissions, then open the execution log.
4. The log prints the link to **send to the client**, the link to edit the form, and the response Sheet.

The question titles start with the ids the importer reads (`T1`, `P3`, `D2` ...) and grids/multi-part answers carry `[bracketed parts]`. Don't change those; you can reword anything after them. The optional stress check (A5) needs its ten statements added to `PSS_ITEMS` in the script first; without them that section is skipped.

`src/lib/survey/intake-form.test.ts` runs this script against a stand-in for Google's Form API, answers the form it builds and imports the answers, so a change to the script or the importer that breaks the contract fails the build.

## 2. Collect the answers

Open the form's response Sheet: **File → Download → Comma-separated values (.csv)**.

## 3. Import and check

```bash
pnpm survey:import responses.csv                           # report only; writes nothing
pnpm survey:import responses.csv --out settings.json --team-out team.json
```

Fix every item under **Errors** with the client (by email), then run again. **Could not map** lists anything it did not understand; nothing is dropped silently. **To talk through at the workshop** lists ties and disagreements between the ranking and the "which would you do first" answers.

Other options: `--row N` picks a response (default: the latest), `--schema` prints the JSON Schema. Exit code 1 when anything is missing or invalid. Needs Node 22.18 or newer.

`docs/survey/example-responses.csv` and `example-developer.csv` are complete, valid responses.

## 4. Load it into the engine

```bash
pnpm survey:import responses.csv --push
```

Uses `N8N_BASE_URL` and `DASHBOARD_API_KEY` (from `.env.local` or the environment), calls the engine's `team/set` and then `survey/import` (so delegates are checked against the new team), and prints the survey version and any warnings the engine raised (for example a delegate it cannot find). It only runs when the survey is valid. **This writes to the live engine**: check the host it prints before relying on it.

## How answers load

| Pack id | Loads into                                                                                     | Notes                                                               |
| ------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| T1, T2  | `tenant.profile`, `tenant.timezone`, `scoring.currency`                                        | Time zone is an IANA name (Europe/London); currency a 3-letter code |
| T3-T10  | `sources.*`, `context.*`                                                                       | "Other" keeps what was written                                      |
| T11-T15 | `budget.estimate`, `team.size`, `admin.contact`, `send.agent_mailbox`, `context.other_tools`   |                                                                     |
| T16     | the team list (`team/set`)                                                                     | Name, email, role, department, chat handle, one per line            |
| P1, P2  | `scoring.tags.order`, `scoring.tags.custom`                                                    | P1 must rank all 10 items once each                                 |
| P3-P8   | `scoring.goals`, `scoring.tiers`, `scoring.vip`, `personal.senders`, `scoring.money_threshold` | 3 to 5 goals                                                        |
| P9      | `urgency.sender_sla`                                                                           |                                                                     |
| D1-D4   | `departments.*`, `delegation.*`                                                                | Extra departments go in the text boxes under D1 and D2              |
| C1-C6   | `calendar.*`, `preferences.raw`                                                                | Effective minutes default 300                                       |
| N1-N3   | `digests.times`, `interrupts.conditions`, `interrupts.after_hours`                             | Up to three summary times                                           |
| A1-A5   | `send.identity`, `budget.*`, `sources.lookback_days`, `metrics.*`                              | Stress check (A5) is 10 answers, each 0 to 4                        |
| Q1-Q10  | the four dials                                                                                 | See below                                                           |

### The dials (Part 3 of the pack)

| Dial                 | Questions | Mostly A                    | Mostly B                     | Loads into            |
| -------------------- | --------- | --------------------------- | ---------------------------- | --------------------- |
| Urgency / importance | Q1, Q2    | `responsive`                | `strategist`                 | `scoring.profile`     |
| Delegation appetite  | Q5 to Q7  | blank departments: delegate | blank departments: Prompt me | `departments.default` |
| Interrupt tolerance  | Q8, Q9    | `widened`                   | `limited`                    | `interrupts.profile`  |
| Strangers            | Q10       | `raised`                    | `kept`                       | `urgency.unknown_cap` |

- **Ties** (for example Q1 = A, Q2 = B) are not guessed: the dial is left unset and listed for the workshop.
- **Q3 and Q4** are cross-checked against the P1 ranking (`scoring.tags.check`); a disagreement is listed for the workshop.
- **Departments left blank in D1** take the delegation dial's default, and the report says so.
- **Every delegate must be on the team list (T16).** A delegate who is not is an error; a missing backup is a warning.

## Not covered

- Credentials, OAuth consent and the agent mailbox: those are set up with the client admin, not in this form.
- Each person's Twenty member id (used to assign tasks). The form does not ask for it; add it to the team list in the engine.
