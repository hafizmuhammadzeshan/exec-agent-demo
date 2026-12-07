#!/usr/bin/env node
// The OpenClaw coder's hands (Personal OS, Northwind Studio, Oct 2026). Change requests from the dashboard chat
// are queued in n8n (DASH · Assistant). The coder agent works one at a time with these commands:
//   next                      — (watcher) the oldest queued request id, or NONE
//   start <id>                — mark it working, reset the repo to a fresh branch ea/<id> off origin/main,
//                               print the request, earlier answers and where the repo is
//   progress <id> <step…>     — tell the chat what you are doing now ("Changing AssistantPanel.tsx")
//   ask <id> <question…>      — stop and ask the owner in the chat (status needs_info)
//   finish <id> <summary…>    — check the diff, commit, push the branch, open a pull request (status pushed)
//   fail <id> <why…>          — give up with a reason the owner sees (status failed)
//   ci                        — (watcher) for pushed requests, read GitHub's checks: ci_passed / ci_failed,
//                               or merged when the change is small and AUTO_MERGE is on
//   settle <id>               — (watcher) a run that ended without finish/ask/fail is marked failed
//   undo <id>                 — (watcher) the owner pressed Undo on a merged change: revert it and merge
//   sync                      — (watcher) bring main into BASE_BRANCH when this dashboard has its own
// It never pushes to the base branch itself. By default it never merges either: a person reviews the pull
// request, and merging deploys. With AUTO_MERGE=1 in coder.env (the owner agreed to it, Dana 15 Oct 2026)
// there are three levels:
//   1. small looks-only changes (text, styling, layout in components, ≤ AUTO_MAX_LINES) merge themselves
//      once every GitHub check passes, and the chat offers Undo;
//   2. anything else is a pull request a person reviews (data, security, integrations, imports…);
//   3. big changes (protected files, > 15 files) are refused: they wait for a developer.
// BASE_BRANCH lets one dashboard deploy from its own branch (Dana: "dana"), so its changes never reach the
// others that deploy from main.
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

const HOME = "/home/node/.openclaw";
const REPO_DIR = `${HOME}/workspace-coder/repo`;
const env = (file) =>
  Object.fromEntries(
    readFileSync(file, "utf8")
      .split("\n")
      .map((l) => l.match(/^([A-Z_]+)=(.*)$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2].trim()]),
  );
const D = env(`${HOME}/prio.env`);
const G = existsSync(`${HOME}/coder.env`) ? env(`${HOME}/coder.env`) : {};
const DASH = (D.DASH_BASE || "https://n8n.example.com/webhook/dash").replace(/\/+$/, "");
const REPO = G.GITHUB_REPO || "hafizmuhammadzeshan/exec-agent-demo";
const EA = `${D.OWNER_NAME || "Alex"}'s EA`; // shown on commits and pull requests
const BASE = G.BASE_BRANCH || "main";
const AUTO = G.AUTO_MERGE === "1";
const AUTHOR = [
  "-c",
  `user.name=${EA} (OpenClaw)`,
  "-c",
  "user.email=openclaw-ea@users.noreply.github.com",
];

// level 1: what may go live by itself — components and the stylesheet (and their tests), nothing that
// loads, stores or sends data, no new imports, and a small diff
const LOOKS_ONLY = [
  /^src\/app\/globals\.css$/,
  /^src\/components\/.+\.tsx$/,
  /^e2e\/[^/]+\.spec\.ts$/,
];
const AUTO_MAX_LINES = 80;
const RISKY =
  /\bfetch\s*\(|dashApi|useMutation|\.mutate|invalidateDash|localStorage|sessionStorage|document\.cookie|dangerouslySetInnerHTML|\beval\s*\(|new Function|window\.location|process\.env|<script|<iframe|javascript:/i;

// files a chat request must never change: CI, build, dependencies, secrets, auth and the agent's own wiring
const PROTECTED = [
  /^\.github\//,
  /^Dockerfile$/,
  /^\.dockerignore$/,
  /^package\.json$/,
  /^pnpm-lock\.yaml$/,
  /^pnpm-workspace\.yaml$/,
  /(^|\/)\.env/,
  /^src\/lib\/dash\/(proxy|unlock|endpoints)\.ts$/,
  /^src\/lib\/mcp\//,
  /^src\/app\/api\//,
  /^skills\//, // the agents' own skills: they sync to every server, so only a reviewed PR changes them
  /^ops\//,
  /^next\.config\.ts$/,
  /^playwright\.config\.ts$/,
];

async function dash(path, body = {}) {
  const res = await fetch(`${DASH}/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dashboard-key": D.DASH_KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json();
  if (json.ok === false) throw new Error(`${path}: ${json.error?.message}`);
  return json.data;
}
const requests = async () => (await dash("assistant/requests")).items || [];
const find = async (id) =>
  (await requests()).find((r) => r.id === id) ||
  (() => {
    throw new Error(`no request ${id}`);
  })();
const update = (id, status, extra = {}) =>
  dash("assistant/requests/update", { id, status, ...extra });

async function gh(path, init = {}) {
  if (!G.GITHUB_TOKEN) throw new Error("no GitHub token configured (coder.env)");
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${G.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`GitHub ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const git = (...args) =>
  execFileSync("git", ["-C", REPO_DIR, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const branchOf = (id) => `ea/${id}`;

const oldestFirst = (a, b) => (a.updatedAt || a.at).localeCompare(b.updatedAt || b.at);

async function cmdNext() {
  const all = await requests();
  // an Undo the owner pressed comes before new work
  const undo = all.filter((r) => r.id && r.status === "undo_requested").sort(oldestFirst);
  if (undo.length) return console.log(`undo ${undo[0].id}`);
  const q = all.filter((r) => r.id && r.status === "queued").sort(oldestFirst);
  console.log(q.length ? q[0].id : "NONE");
}

/** a clean checkout of a fresh branch off the base branch */
function freshBranch(branch) {
  git("fetch", "--prune", "origin");
  git("reset", "--hard");
  git("clean", "-fd");
  git("checkout", "-B", branch, `origin/${BASE}`);
}

/** which level a staged change is: "auto" (goes live by itself after the checks) or "review" */
function levelOf(changed) {
  if (!AUTO) return { level: "review", why: "every change is reviewed on this dashboard" };
  const outside = changed.filter((f) => !LOOKS_ONLY.some((p) => p.test(f)));
  if (outside.length)
    return {
      level: "review",
      why: `it changes ${outside.map((f) => f.split("/").pop()).join(", ")}`,
    };
  const lines = git("diff", "--cached", "--numstat")
    .split("\n")
    .filter(Boolean)
    .reduce((n, l) => {
      const [a, d] = l.split("\t");
      return n + (Number(a) || 0) + (Number(d) || 0);
    }, 0);
  if (lines > AUTO_MAX_LINES)
    return { level: "review", why: `${lines} lines changed, more than a small change` };
  const diff = git("diff", "--cached", "-U0").split("\n");
  const added = diff
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1));
  const removed = new Set(
    diff.filter((l) => l.startsWith("-") && !l.startsWith("---")).map((l) => l.slice(1).trim()),
  );
  const risky = added.find((l) => RISKY.test(l));
  if (risky) return { level: "review", why: "it adds code that loads, stores or sends data" };
  if (added.some((l) => /^\s*import\b/.test(l) && !removed.has(l.trim())))
    return { level: "review", why: "it adds an import" };
  return {
    level: "auto",
    why: `${lines} line${lines === 1 ? "" : "s"} of text, styling or layout`,
  };
}

async function cmdStart(id) {
  const r = await find(id);
  freshBranch(branchOf(id));
  await update(id, "working", {
    note: "Picked it up — reading the project's rules and finding the code",
    branch: branchOf(id),
  });
  console.log(
    JSON.stringify(
      {
        id,
        request: r.text,
        answers: r.answers || [],
        repo: REPO_DIR,
        branch: branchOf(id),
        rules:
          "Read repo/CLAUDE.md first. Smallest change that does what was asked. Then: node scripts/coder.mjs finish <id> <summary>",
      },
      null,
      2,
    ),
  );
}

async function cmdProgress(id, step) {
  if (!step) throw new Error("progress needs a short description of what you are doing now");
  await update(id, "working", { note: step.slice(0, 200) });
  console.log("ok");
}

async function cmdAsk(id, question) {
  if (!question) throw new Error("ask needs a question");
  await update(id, "needs_info", { question, note: "Waiting for your answer in the chat" });
  console.log("asked; stop here — the owner answers in the chat and the request comes back to you");
}

async function cmdFinish(id, summary) {
  if (!summary) throw new Error("finish needs a one-line summary");
  const r = await find(id);
  const branch = git("rev-parse", "--abbrev-ref", "HEAD");
  if (branch !== branchOf(id))
    throw new Error(`you are on ${branch}, not ${branchOf(id)}; run start again`);
  git("add", "-A");
  const changed = git("diff", "--cached", "--name-only").split("\n").filter(Boolean);
  if (changed.length === 0) throw new Error("nothing changed — make the change first, or ask/fail");
  const bad = changed.filter((f) => PROTECTED.some((p) => p.test(f)));
  if (bad.length) {
    git("reset", "-q");
    throw new Error(
      `these files may not be changed from a chat request: ${bad.join(", ")} — undo them (git checkout -- <file>) and finish again, or fail`,
    );
  }
  if (changed.length > 15)
    throw new Error(
      `${changed.length} files changed — too large for a chat request; narrow it, or fail saying it needs a developer`,
    );
  const { level, why } = levelOf(changed);
  await update(id, "working", {
    note: `Committing ${changed.length} file${changed.length === 1 ? "" : "s"}: ${changed.map((f) => f.split("/").pop()).join(", ")}`.slice(
      0,
      200,
    ),
  });
  const body = `${summary}\n\nRequested in the dashboard chat (${id}): "${r.text}"\n${(r.answers || []).map((a) => `Q: ${a.q}\nA: ${a.a}`).join("\n")}\n\nCo-Authored-By: ${EA} (OpenClaw) <openclaw-ea@users.noreply.github.com>\n`;
  execFileSync("git", ["-C", REPO_DIR, ...AUTHOR, "commit", "-q", "-F", "-"], { input: body });
  const sha = git("rev-parse", "HEAD");
  await update(id, "working", {
    note: "Pushing the branch to GitHub and opening the pull request",
  });
  git("push", "-q", "--force-with-lease", "origin", `HEAD:refs/heads/${branchOf(id)}`);
  const open = await gh(
    `/repos/${REPO}/pulls?head=${REPO.split("/")[0]}:${branchOf(id)}&state=open`,
  );
  const merging =
    level === "auto"
      ? `**Goes live by itself** once every check passes (${why}); the owner can undo it from the chat.`
      : `**Review before merging** — merging to \`${BASE}\` deploys the dashboard.${AUTO ? ` Not merged automatically: ${why}.` : ""} CI runs the full check on this branch.`;
  const pr =
    open[0] ||
    (await gh(`/repos/${REPO}/pulls`, {
      method: "POST",
      body: JSON.stringify({
        title: `EA: ${summary}`.slice(0, 120),
        head: branchOf(id),
        base: BASE,
        body: `Opened by **${EA}** (OpenClaw coder) from a request in the dashboard chat.\n\n> ${r.text}\n\n${(r.answers || []).map((a) => `- **Q:** ${a.q}\n  **A:** ${a.a}`).join("\n")}\n\nFiles: ${changed.map((f) => `\`${f}\``).join(", ")}\n\n${merging}`,
      }),
    }));
  await update(id, "pushed", {
    url: pr.html_url,
    branch: branchOf(id),
    sha,
    ...(AUTO ? { level } : {}),
    note:
      level === "auto"
        ? `Small change (${why}): it goes live by itself once GitHub's checks pass`
        : AUTO
          ? `Pull request opened for review — ${why}, so a person checks it first`
          : `Pull request opened: ${summary} — GitHub is running the checks`,
  });
  console.log(JSON.stringify({ pushed: branchOf(id), pr: pr.html_url, files: changed, level }));
}

async function cmdFail(id, why) {
  await update(id, "failed", { note: (why || "The coder could not do this").slice(0, 600) });
  console.log("marked failed");
}

const prNumber = (url) => Number(String(url || "").match(/\/pull\/(\d+)$/)?.[1]) || null;

async function cmdCi() {
  for (const r of (await requests()).filter((x) => x.id && x.status === "pushed" && x.branch)) {
    const ref = r.sha || encodeURIComponent(r.branch);
    const runs = (await gh(`/repos/${REPO}/commits/${ref}/check-runs`)).check_runs || [];
    if (!runs.length || runs.some((c) => c.status !== "completed")) continue;
    const failed = runs
      .filter((c) => !["success", "neutral", "skipped"].includes(c.conclusion))
      .map((c) => c.name);
    if (failed.length) {
      await update(r.id, "ci_failed", {
        note: `GitHub checks failed: ${failed.join(", ")} — a person needs to look at it`,
      });
      console.log(r.id, "ci_failed");
    } else if (AUTO && r.level === "auto" && r.sha && prNumber(r.url)) {
      await merge(r);
    } else {
      await update(r.id, "ci_passed", {
        note: "All GitHub checks passed — ready to review and merge",
      });
      console.log(r.id, "ci_passed");
    }
  }
}

/** level 1: merge a small change whose checks all passed — only the exact commit that was checked */
async function merge(r) {
  const n = prNumber(r.url);
  try {
    const pr = await gh(`/repos/${REPO}/pulls/${n}`);
    if (pr.state !== "open" || pr.base.ref !== BASE || pr.head.sha !== r.sha)
      throw new Error("the pull request changed after it was checked");
    const done = await gh(`/repos/${REPO}/pulls/${n}/merge`, {
      method: "PUT",
      body: JSON.stringify({
        merge_method: "squash",
        sha: r.sha,
        commit_title: `${pr.title} (#${n})`,
        commit_message: `Merged by ${EA} after every check passed (a small looks-only change). Undo from the chat.`,
      }),
    });
    await gh(`/repos/${REPO}/git/refs/heads/${encodeURIComponent(r.branch)}`, {
      method: "DELETE",
    }).catch(() => {});
    await update(r.id, "merged", {
      mergedSha: done.sha,
      note: "Checks passed, so it went live by itself — the dashboard shows it in a few minutes. Not right? Press Undo.",
    });
    console.log(r.id, "merged", done.sha);
  } catch (e) {
    await update(r.id, "ci_passed", {
      note: `Checks passed, but it could not go live by itself (${String(e.message || e).slice(0, 120)}) — a person needs to merge it`,
    });
    console.log(r.id, "ci_passed (merge failed)", String(e.message || e).slice(0, 200));
  }
}

/** the owner pressed Undo: revert the merged change on a branch and merge that straight away */
async function cmdUndo(id) {
  const r = await find(id);
  if (r.status !== "undo_requested" || !r.mergedSha)
    throw new Error(`${id} is ${r.status}, nothing to undo`);
  const branch = `${branchOf(id)}-undo`;
  try {
    await update(id, "working", { note: "Undoing the change" });
    freshBranch(branch);
    git(...AUTHOR, "revert", "--no-edit", r.mergedSha);
    git("push", "-q", "--force", "origin", `HEAD:refs/heads/${branch}`);
    const pr = await gh(`/repos/${REPO}/pulls`, {
      method: "POST",
      body: JSON.stringify({
        title: `EA: undo "${r.text}"`.slice(0, 120),
        head: branch,
        base: BASE,
        body: `The owner pressed **Undo** in the dashboard chat. This reverts ${r.mergedSha} (${r.url}) and puts the dashboard back as it was.`,
      }),
    });
    await gh(`/repos/${REPO}/pulls/${pr.number}/merge`, {
      method: "PUT",
      body: JSON.stringify({ merge_method: "squash", sha: git("rev-parse", "HEAD") }),
    });
    await gh(`/repos/${REPO}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "DELETE",
    }).catch(() => {});
    await update(id, "undone", {
      note: "Undone — the dashboard is back to how it was in a few minutes",
    });
    console.log(id, "undone");
  } catch (e) {
    try {
      git("revert", "--abort");
    } catch {
      // nothing was half-reverted
    }
    await update(id, "merged", {
      note: `Could not undo it by itself (${String(e.message || e).slice(0, 160)}) — ask the developer to revert it`,
    });
    throw e;
  }
}

/** a dashboard with its own branch keeps up with main (merged by GitHub; a conflict waits for a person) */
async function cmdSync() {
  if (BASE === "main") return;
  try {
    const res = await gh(`/repos/${REPO}/merges`, {
      method: "POST",
      body: JSON.stringify({
        base: BASE,
        head: "main",
        commit_message: `Bring the latest main into ${BASE}`,
      }),
    });
    if (res) console.log(`synced main into ${BASE}: ${res.sha}`);
  } catch (e) {
    console.log(`sync main into ${BASE} failed: ${String(e.message || e).slice(0, 200)}`);
  }
}

async function cmdSettle(id) {
  const r = await find(id);
  if (r.status === "working" || r.status === "queued")
    await update(id, "failed", {
      note: "The coder stopped without finishing; ask again in the chat with a bit more detail",
    });
  console.log(r.id, r.status);
}

const [cmd, id, ...rest] = process.argv.slice(2);
const text = rest.join(" ").trim();
const run = {
  next: cmdNext,
  start: () => cmdStart(id),
  progress: () => cmdProgress(id, text),
  ask: () => cmdAsk(id, text),
  finish: () => cmdFinish(id, text),
  fail: () => cmdFail(id, text),
  ci: cmdCi,
  settle: () => cmdSettle(id),
  undo: () => cmdUndo(id),
  sync: cmdSync,
}[cmd];
if (!run) {
  console.error(
    "usage: coder.mjs next | start <id> | progress <id> <step> | ask <id> <question> | finish <id> <summary> | fail <id> <why> | ci | settle <id> | undo <id> | sync",
  );
  process.exit(2);
}
run().catch((e) => {
  console.error(String(e.message || e));
  process.exit(1);
});
