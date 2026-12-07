#!/usr/bin/env node
// Reads the pre-work Google Form responses (CSV export of the response sheet), validates every
// answer and writes the settings JSON. Anything it cannot map is listed, never silently dropped.
//
//   pnpm survey:import responses.csv                          # report only, writes nothing
//   pnpm survey:import responses.csv --out settings.json      # also write the settings
//                                      --team-out team.json   # and the team list
//   pnpm survey:import responses.csv --push                   # load it into the engine
//   pnpm survey:import responses.csv --row 3                  # a specific response (1-based)
//   pnpm survey:import responses.csv --team-file team.txt     # the team (T16) from its own file
//   pnpm survey:import responses.csv --agent-out profile/     # the OpenClaw agent's profile files
//   pnpm survey:import --schema                               # print the JSON Schema
//
// --push calls survey/import and team/set on the n8n dashboard API using N8N_BASE_URL and
// DASHBOARD_API_KEY (from the environment or .env.local). It only runs when the survey is valid.
//
// --team-file replaces the T16 answer: one person per line, "Name, email, role, department, chat
// handle". Clients often fill T16 with names only; the emails then come separately.
//
// Needs Node 22.18 or newer (it runs the TypeScript module directly). Exit code 1 when any answer
// is missing or invalid, so it can gate a deploy.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentProfile } from "../src/lib/survey/agent-profile.ts";
import {
  csvToRecords,
  importSurvey,
  pushToDashboard,
  selectResponse,
  surveyJsonSchema,
} from "../src/lib/survey/survey.ts";

const VALUE_FLAGS = new Set(["--out", "--team-out", "--row", "--team-file", "--agent-out"]);
const args = process.argv.slice(2);
const flags = {};
const positional = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (VALUE_FLAGS.has(a)) flags[a] = args[++i];
  else if (a.startsWith("--")) flags[a] = true;
  else positional.push(a);
}

if (flags["--schema"]) {
  console.log(JSON.stringify(surveyJsonSchema(), null, 2));
  process.exit(0);
}

const file = positional[0];
if (!file) {
  console.error(
    "Usage: pnpm survey:import <responses.csv> [--out settings.json] [--team-out team.json] [--team-file team.txt] [--push] [--row N]",
  );
  process.exit(2);
}

const rowArg = flags["--row"];
const rowNumber = rowArg === undefined ? undefined : Number(rowArg);
if (rowArg !== undefined && !Number.isInteger(rowNumber)) {
  console.error("--row must be a whole number (1 is the first response)");
  process.exit(2);
}

const records = csvToRecords(readFileSync(file, "utf8"));
const { row, note } = selectResponse(records, rowNumber);
if (!row) {
  console.error(note ?? "No response found.");
  process.exit(2);
}
if (note) console.log(`note: ${note}\n`);
const teamFile = flags["--team-file"];
if (typeof teamFile === "string") {
  const t16 =
    Object.keys(row).find((k) => /^\s*T16\b/i.test(k)) ?? "T16. People the agent may delegate to";
  row[t16] = readFileSync(teamFile, "utf8").trim();
  console.log(`Team (T16) taken from ${teamFile}\n`);
}

const { settings, team, report } = importSurvey(row);

const section = (title, items, line) => {
  if (items.length === 0) return;
  console.log(`${title} (${items.length})`);
  for (const item of items) console.log(`  - ${line(item)}`);
  console.log("");
};

console.log(`Read ${report.mapped.length} questions, ${team.length} team members.\n`);
section("Errors: fix these with the client", report.errors, (i) => `${i.question}: ${i.message}`);
section("Could not map", report.unmapped, (u) => `${u.column}: "${u.value}" (${u.reason})`);
section("Warnings", report.warnings, (i) => `${i.question}: ${i.message}`);
section("To talk through at the workshop", report.review, (r) => r);

if (!settings) {
  console.error("Not imported: fix the errors above and run again.");
  process.exit(1);
}

const out = flags["--out"];
if (typeof out === "string") {
  writeFileSync(out, `${JSON.stringify(settings, null, 2)}\n`);
  console.log(`Wrote ${out}`);
}
const teamOut = flags["--team-out"];
if (typeof teamOut === "string") {
  writeFileSync(teamOut, `${JSON.stringify({ members: team }, null, 2)}\n`);
  console.log(`Wrote ${teamOut}`);
}

const agentOut = flags["--agent-out"];
if (typeof agentOut === "string") {
  // the agent side: PROFILE.md goes into PRIORITIES.md, ASSISTANT_PROFILE.md into the chat agent's
  // AGENTS.md, prio.env into OpenClaw, dashboard-settings.json into settings/update (the installer
  // does all four when PROFILE_DIR points here)
  const p = agentProfile(settings, team);
  mkdirSync(agentOut, { recursive: true });
  writeFileSync(join(agentOut, "PROFILE.md"), p.prioritiesProfile);
  writeFileSync(join(agentOut, "ASSISTANT_PROFILE.md"), p.assistantProfile);
  writeFileSync(
    join(agentOut, "prio.env"),
    Object.entries(p.prioEnv)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n") + "\n",
  );
  writeFileSync(
    join(agentOut, "dashboard-settings.json"),
    `${JSON.stringify(p.dashboardSettings, null, 2)}\n`,
  );
  // and what the engine loads (team/set, then survey/import), so one folder carries the whole client
  writeFileSync(join(agentOut, "survey-settings.json"), `${JSON.stringify(settings, null, 2)}\n`);
  writeFileSync(join(agentOut, "team.json"), `${JSON.stringify({ members: team }, null, 2)}\n`);
  console.log(`Wrote the agent profile for ${p.owner} to ${agentOut}`);
}

if (flags["--push"]) {
  const baseUrl = process.env.N8N_BASE_URL;
  const key = process.env.DASHBOARD_API_KEY;
  if (!baseUrl || !key) {
    console.error("--push needs N8N_BASE_URL and DASHBOARD_API_KEY (environment or .env.local).");
    process.exit(2);
  }
  console.log(`Pushing to ${new URL(baseUrl).host} ...`);
  try {
    const result = await pushToDashboard({ settings, team }, { baseUrl, key });
    console.log(
      `Loaded survey${result.version === null ? "" : ` version ${result.version}`}, ` +
        `${result.teamCount} team members.`,
    );
    for (const w of result.warnings) console.log(`  warning from the engine: ${w}`);
  } catch (error) {
    console.error(`Push failed: ${error.message}`);
    process.exit(1);
  }
} else if (typeof out !== "string" && typeof teamOut !== "string") {
  console.log("Valid. Add --out settings.json to write it, or --push to load it into the engine.");
}
