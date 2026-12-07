import { describe, expect, it } from "vitest";
import {
  csvToRecords,
  importSurvey,
  parseCsv,
  parseDays,
  parseDelegateBackup,
  parseTeam,
  pushToDashboard,
  parseRange,
  selectResponse,
  surveyJsonSchema,
  TAGS,
} from "./survey";
import { exampleResponse as response } from "./fixture";

describe("importSurvey: a complete response", () => {
  const { settings, report } = importSurvey(response());

  it("imports with no errors and nothing unmapped", () => {
    expect(report.errors).toEqual([]);
    expect(report.unmapped).toEqual([]);
    expect(settings).not.toBeNull();
  });

  it("loads the tech stack into the Pre-work Pack's keys", () => {
    expect(settings!.tenant).toEqual({
      profile: { business: "Acme Ltd", owner: "Jane Doe", role: "Founder" },
      timezone: "Europe/London",
    });
    expect(settings!.scoring.currency).toBe("GBP");
    expect(settings!.sources.email.provider).toBe("google_workspace");
    expect(settings!.sources.chat.provider).toBe("slack");
    expect(settings!.sources.whatsapp.enabled).toBe(true);
    expect(settings!.sources.mirror?.provider).toBe("notion");
    expect(settings!.sources.lookback_days).toBe(30);
    expect(settings!.budget).toEqual({ estimate: 40, daily: 5, surge: 5, monthly: 100 });
    expect(settings!.admin.contact).toEqual({ name: "Sam Lee", email: "sam@acme.com" });
  });

  it("reads priorities, tiers, money threshold and reply times", () => {
    expect(settings!.scoring.tags.order).toEqual([...TAGS]);
    expect(settings!.scoring.goals).toHaveLength(3);
    expect(settings!.scoring.tiers.A).toEqual(["Henderson", "@bigco.com"]);
    expect(settings!.scoring.money_threshold).toBe(5000);
    expect(settings!.urgency.sender_sla).toEqual({
      tier_a: "same_hour",
      clients: "same_day",
      team: "next_day",
      everyone: "this_week",
    });
  });

  it("reads departments with delegates and backups in several written styles", () => {
    expect(settings!.departments.setting.sales).toBe("always_delegate");
    expect(settings!.departments.setting.hr).toBe("prompt_me");
    expect(settings!.departments.delegate).toMatchObject({
      sales: "Jo Smith",
      accounts: "Ali Khan",
      hr: "Hana Ito",
    });
    expect(settings!.departments.backup).toMatchObject({
      sales: "Kim Wu",
      accounts: "Dee Roy",
      hr: "Lou Vale",
    });
    expect(settings!.delegation).toEqual({
      chase_before_due_hours: 3,
      chase_after_handoff_hours: 48,
    });
  });

  it("reads calendar, digests and interrupts", () => {
    expect(settings!.calendar).toEqual({
      working_hours: { days: ["mon", "tue", "wed", "thu", "fri"], start: "09:00", end: "17:30" },
      focus: { start: "09:00", end: "11:00" },
      effective_minutes: 300,
      max_p1_blocks: 3,
      p2_protected: "60_min_3_days_a_week",
    });
    expect(settings!.digests.times).toEqual(["08:00", "13:00", "17:00"]);
    expect(settings!.interrupts.conditions).toEqual(["urgent_tier_a_client", "vip"]);
    expect(settings!.interrupts.after_hours).toEqual(["family_school_emergency"]);
    expect(settings!.send.identity).toBe("agent");
  });

  it("turns the 'which would you do first' answers into the four dials", () => {
    expect(settings!.scoring.profile).toBe("responsive"); // Q1, Q2 = A, A
    expect(settings!.departments.default).toBe("always_delegate"); // Q5, Q6, Q7 = A, A, B
    expect(settings!.interrupts.profile).toBe("limited"); // Q8, Q9 = B, B
    expect(settings!.urgency.unknown_cap).toBe("kept"); // Q10 = B
  });

  it("matches the exported JSON Schema", () => {
    const schema = surveyJsonSchema() as { properties: Record<string, unknown> };
    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining(["tenant", "scoring", "departments", "calendar", "budget"]),
    );
  });
});

describe("importSurvey: problems are reported, not swallowed", () => {
  it("a missing required answer is an error and nothing is imported", () => {
    const row = response();
    delete row["T3. Which email system do you use?"];
    const { settings, report } = importSurvey(row);
    expect(settings).toBeNull();
    expect(report.errors.map((e) => e.question)).toContain("T3");
  });

  it("an unknown column is listed as unmapped", () => {
    const { report } = importSurvey(response({ "Anything else to add?": "No thanks" }));
    expect(report.unmapped).toContainEqual(
      expect.objectContaining({ column: "Anything else to add?", value: "No thanks" }),
    );
  });

  it("a ranking that skips or repeats a rank is refused", () => {
    const key = Object.keys(response()).find((k) => k.includes("[client relationships]"))!;
    const { report } = importSurvey(response({ [key]: "2" }));
    expect(report.errors.some((e) => e.question === "P1")).toBe(true);
  });

  it("more than five goals, or four summary times, are errors", () => {
    const goals = Object.fromEntries(
      [4, 5, 6].map((n) => [`P3. Your 3 to 5 goals [Goal ${n}]`, `Goal ${n}`]),
    );
    expect(importSurvey(response(goals)).report.errors.some((e) => e.question === "P3")).toBe(true);
    const times = importSurvey(
      response({ "N1. When should the agent send you a summary?": "08:00, 11:00, 14:00, 17:00" }),
    );
    expect(times.report.errors.some((e) => e.question === "N1")).toBe(true);
  });

  it("an unknown time zone or currency is an error", () => {
    const { report } = importSurvey(
      response({
        "T2. Time zone and currency [Time zone]": "Mars/Olympus",
        "T2. Time zone and currency [Currency]": "pounds",
      }),
    );
    expect(report.errors.filter((e) => e.question === "T2")).toHaveLength(2);
  });

  it("reads a form version that splits a question into plain columns (T1. Business name, ...)", () => {
    const row = response({});
    for (const k of Object.keys(row)) if (/^T[12]\./.test(k)) delete row[k];
    Object.assign(row, {
      "T1. Business name": "Acme Ltd",
      "T1. Owner's name": "Jane Doe",
      "T1. Your role": "Founder",
      "T2. Time zone": "Europe/London",
      "T2. Currency": "GBP (£)",
    });
    const { settings, report } = importSurvey(row);
    expect(report.errors.filter((e) => /^T[12]$/.test(e.question))).toEqual([]);
    expect(settings?.tenant).toMatchObject({
      timezone: "Europe/London",
      profile: { business: "Acme Ltd", owner: "Jane Doe", role: "Founder" },
    });
    expect(settings?.scoring.currency).toBe("GBP");
  });

  it("'Other' answers keep what the client wrote", () => {
    const { settings } = importSurvey(
      response({ "T3. Which email system do you use?": "Other: Zoho Mail" }),
    );
    expect(settings!.sources.email).toEqual({ provider: "other", other: "Zoho Mail" });
  });

  it("Always delegate with no named delegate is an error; a missing backup is a warning", () => {
    const sales = "D2. For each department, who receives delegated work? [Sales]";
    const row = response();
    delete row[sales];
    const { report } = importSurvey(row);
    expect(report.errors).toContainEqual(expect.objectContaining({ question: "D2" }));

    const hr = "D2. For each department, who receives delegated work? [HR]";
    const noBackup = importSurvey(response({ [hr]: "Hana Ito" }));
    expect(
      noBackup.report.warnings.some((w) => /hr has a delegate but no backup/.test(w.message)),
    ).toBe(true);
  });

  it("blank departments follow the delegation dial and say so", () => {
    const row = response();
    delete row["D1. For each department [Suppliers]"];
    const { settings, report } = importSurvey(row);
    expect(settings!.departments.setting.suppliers).toBe("always_delegate");
    expect(report.review.some((r) => r.startsWith("suppliers: left blank in D1"))).toBe(true);
  });

  it("a tie on a dial is left for the workshop, not guessed", () => {
    const { settings, report } = importSurvey(response({ Q1: "A", Q2: "B" }));
    expect(settings!.scoring.profile).toBeUndefined();
    expect(report.review.some((r) => r.startsWith("Urgency or importance"))).toBe(true);
  });

  it("flags where the choices and the P1 ranking disagree", () => {
    // Q3 = A (staff pay first) but the ranking puts client relationships above people and HR.
    const { report } = importSurvey(response({ Q3: "A" }));
    expect(report.review.some((r) => r.startsWith("Q3 chose team first"))).toBe(true);
  });
});

describe("parsers", () => {
  it("reads a CSV with quotes, commas and line breaks inside cells", () => {
    const rows = parseCsv('a,b\n"x, y","line1\nline2"\n"say ""hi""",3\n');
    expect(rows).toEqual([
      ["a", "b"],
      ["x, y", "line1\nline2"],
      ['say "hi"', "3"],
    ]);
    expect(csvToRecords("h1,h2\n1,2\n3,4")).toEqual([
      { h1: "1", h2: "2" },
      { h1: "3", h2: "4" },
    ]);
  });

  it("time ranges and days read the way people write them", () => {
    expect(parseRange("9 to 11 am")).toEqual({ start: "09:00", end: "11:00" });
    expect(parseRange("11 to 1 pm")).toEqual({ start: "11:00", end: "13:00" });
    expect(parseRange("09:00-17:30")).toEqual({ start: "09:00", end: "17:30" });
    expect(parseDays("Monday to Friday")).toEqual(["mon", "tue", "wed", "thu", "fri"]);
    expect(parseDays("Mon, Wed, Sat")).toEqual(["mon", "wed", "sat"]);
  });

  it("delegate and backup in common styles", () => {
    expect(parseDelegateBackup("Jo, backup Sam")).toEqual({ delegate: "Jo", backup: "Sam" });
    expect(parseDelegateBackup("Jo / Sam")).toEqual({ delegate: "Jo", backup: "Sam" });
    expect(parseDelegateBackup("Jo (backup: Sam)")).toEqual({ delegate: "Jo", backup: "Sam" });
    expect(parseDelegateBackup("Jo")).toEqual({ delegate: "Jo" });
  });

  it("picks the latest response unless told which", () => {
    const records = [{ a: "1" }, { a: "2" }];
    expect(selectResponse(records).row).toEqual({ a: "2" });
    expect(selectResponse(records).note).toMatch(/latest/);
    expect(selectResponse(records, 1).row).toEqual({ a: "1" });
    expect(selectResponse([]).row).toBeUndefined();
  });
});

describe("team list (T16)", () => {
  const TEAM_KEY = "T16. People the agent may delegate to";

  it("reads people from lines in any cell order and gives the engine their emails", () => {
    const { members, problems } = parseTeam(
      "Jo Smith, jo@acme.test, Sales lead, sales, @jo\nali@acme.test | Ali Khan | Finance | Accounts",
    );
    expect(problems).toEqual([]);
    expect(members[0]).toEqual({
      name: "Jo Smith",
      email: "jo@acme.test",
      role: "Sales lead",
      department: "sales",
      chatHandle: "@jo",
    });
    expect(members[1]).toMatchObject({
      name: "Ali Khan",
      email: "ali@acme.test",
      department: "accounts",
    });
  });

  it("a person without an email is an error", () => {
    const { report } = importSurvey(response({ [TEAM_KEY]: "Jo Smith, Sales lead, sales" }));
    expect(report.errors.some((e) => e.question === "T16" && /no email/.test(e.message))).toBe(
      true,
    );
  });

  it("a delegate who is not on the team list is an error: nothing is delegated outside the team", () => {
    const { report, settings } = importSurvey(
      response({ [TEAM_KEY]: "Kim Wu, kim@acme.test, Sales rep, sales, @kim" }),
    );
    expect(settings).toBeNull();
    expect(report.errors.some((e) => /Jo Smith .* is not in the team list/.test(e.message))).toBe(
      true,
    );
  });

  it("without a team list it still imports, with a warning", () => {
    const row = response();
    delete row[TEAM_KEY];
    const { settings, team, report } = importSurvey(row);
    expect(settings).not.toBeNull();
    expect(team).toEqual([]);
    expect(report.warnings.some((w) => w.question === "T16")).toBe(true);
  });

  it("extra departments are read from the D1 and D2 text boxes", () => {
    const { settings } = importSurvey(
      response({
        "D1. Other departments you want to add":
          "Support: Always delegate\nEngineering: Always mine",
        "D2. Delegates for the other departments": "Support: Jo Smith, backup Kim Wu",
      }),
    );
    expect(settings!.departments.setting).toMatchObject({
      support: "always_delegate",
      engineering: "always_mine",
    });
    expect(settings!.departments.delegate.support).toBe("Jo Smith");
  });
});

describe("pushToDashboard", () => {
  const imported = importSurvey(response());

  it("sends team/set then survey/import with the dashboard key, and returns what the engine said", async () => {
    const seen: { url: string; key: string | null; body: Record<string, unknown> }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen.push({
        url: String(url),
        key: (init.headers as Record<string, string>)["X-Dashboard-Key"] ?? null,
        body: JSON.parse(String(init.body)),
      });
      const data = String(url).endsWith("survey/import")
        ? { version: 4, importedAt: "2026-10-12T10:00:00Z", warnings: ["w1"] }
        : { count: 9 };
      return new Response(JSON.stringify({ ok: true, data, meta: {} }));
    }) as unknown as typeof fetch;

    const result = await pushToDashboard(
      { settings: imported.settings!, team: imported.team },
      { baseUrl: "https://n8n.test/webhook/", key: "secret", fetchImpl },
    );
    expect(seen.map((c) => c.url)).toEqual([
      "https://n8n.test/webhook/dash/team/set",
      "https://n8n.test/webhook/dash/survey/import",
    ]);
    expect(seen.every((c) => c.key === "secret")).toBe(true);
    expect(seen[0]!.body).toMatchObject({ tz: "Europe/London", focus: "everything" });
    expect((seen[0]!.body.members as unknown[]).length).toBe(9);
    expect(result).toMatchObject({ version: 4, warnings: ["w1"], teamCount: 9 });
  });

  it("stops and says why when the engine refuses the survey", async () => {
    const paths: string[] = [];
    const fetchImpl = (async (url: string) => {
      paths.push(String(url).split("/dash/")[1]!);
      return String(url).endsWith("survey/import")
        ? new Response(
            JSON.stringify({
              ok: false,
              error: { code: "BAD_REQUEST", message: "tags.order is not a permutation" },
            }),
            { status: 400 },
          )
        : new Response(JSON.stringify({ ok: true, data: { count: 9 }, meta: {} }));
    }) as unknown as typeof fetch;
    await expect(
      pushToDashboard(
        { settings: imported.settings!, team: imported.team },
        { baseUrl: "https://n8n.test/webhook", key: "k", fetchImpl },
      ),
    ).rejects.toThrow("survey/import: BAD_REQUEST tags.order is not a permutation");
    expect(paths).toEqual(["team/set", "survey/import"]);
  });

  it("stops before the survey when the team is refused", async () => {
    const paths: string[] = [];
    const fetchImpl = (async (url: string) => {
      paths.push(String(url).split("/dash/")[1]!);
      return new Response(
        JSON.stringify({
          ok: false,
          error: { code: "BAD_REQUEST", message: "members is invalid" },
        }),
        { status: 400 },
      );
    }) as unknown as typeof fetch;
    await expect(
      pushToDashboard(
        { settings: imported.settings!, team: imported.team },
        { baseUrl: "https://n8n.test/webhook", key: "k", fetchImpl },
      ),
    ).rejects.toThrow("team/set: BAD_REQUEST members is invalid");
    expect(paths).toEqual(["team/set"]);
  });
});
