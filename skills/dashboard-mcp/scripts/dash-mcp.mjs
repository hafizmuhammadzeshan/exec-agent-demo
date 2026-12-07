#!/usr/bin/env node
// Calls the owner's dashboard MCP server (read-only) from an OpenClaw agent.
//   node dash-mcp.mjs list                         — the tools and their parameters
//   node dash-mcp.mjs <tool> ['{"arg":"value"}']   — call one tool, print its result
// The URL and key come from /home/node/.openclaw/mcp.env (DASH_MCP_URL, DASH_MCP_KEY), or from the
// environment. They are never in this repo.
import { existsSync, readFileSync } from "node:fs";

const ENV_FILE = process.env.DASH_MCP_ENV || "/home/node/.openclaw/mcp.env";
const fileEnv = existsSync(ENV_FILE)
  ? Object.fromEntries(
      readFileSync(ENV_FILE, "utf8")
        .split("\n")
        .map((l) => l.match(/^([A-Z_]+)=(.*)$/))
        .filter(Boolean)
        .map((m) => [m[1], m[2].trim()]),
    )
  : {};
const URL_ = process.env.DASH_MCP_URL || fileEnv.DASH_MCP_URL;
const KEY = process.env.DASH_MCP_KEY || fileEnv.DASH_MCP_KEY;

function die(message) {
  console.error(message);
  process.exit(1);
}

async function rpc(method, params) {
  const res = await fetch(URL_, {
    method: "POST",
    headers: {
      authorization: `Bearer ${KEY}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) die(`dashboard MCP answered ${res.status}: ${text.slice(0, 200)}`);
  const json = JSON.parse(text);
  if (json.error) die(`dashboard MCP error: ${json.error.message}`);
  return json.result;
}

const [tool, rawArgs] = process.argv.slice(2);
if (!URL_ || !KEY) die(`not set up: put DASH_MCP_URL and DASH_MCP_KEY in ${ENV_FILE}`);
if (!tool) die('usage: dash-mcp.mjs list | <tool> [\'{"arg":"value"}\']');

// The server also has tools that act (for the owner's own Claude). The agent reads untrusted email,
// so from here only the read-only ones are listed or called.
const readTools = (await rpc("tools/list", {})).tools.filter(
  (t) => t.annotations?.readOnlyHint === true,
);

if (tool === "list") {
  for (const t of readTools) {
    const params = Object.entries(t.inputSchema?.properties || {})
      .map(([k, v]) => `${k}${v.enum ? `=${v.enum.join("|")}` : ""}`)
      .join(", ");
    console.log(`${t.name}(${params}) — ${t.description.split(". ")[0]}`);
  }
} else {
  if (!readTools.some((t) => t.name === tool)) {
    die(
      `${tool} is not a read-only dashboard tool; run "dash-mcp.mjs list" for the ones you can use`,
    );
  }
  let args = {};
  if (rawArgs) {
    try {
      args = JSON.parse(rawArgs);
    } catch {
      die('arguments must be JSON, for example \'{"range":"week"}\'');
    }
  }
  const result = await rpc("tools/call", { name: tool, arguments: args });
  const out = (result.content || []).map((c) => (c.type === "text" ? c.text : "")).join("\n");
  if (result.isError) die(out || "the tool reported an error");
  console.log(out);
}
