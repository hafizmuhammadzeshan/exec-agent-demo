// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { importSurvey } from "./survey";

/**
 * Runs docs/survey/create-intake-form.gs against a stand-in for Google's Form API, then answers
 * the form it builds and imports the answers. This proves that the question titles carry the ids
 * the importer reads, and that every answer option the form offers is understood.
 */

interface Item {
  kind: string;
  title: string;
  choices: string[];
  rows: string[];
  columns: string[];
  low: number;
  high: number;
}

function buildForm() {
  const items: Item[] = [];
  const logs: string[] = [];

  const item = (kind: string) => {
    const rec: Item = { kind, title: "", choices: [], rows: [], columns: [], low: 0, high: 0 };
    items.push(rec);
    const proxy: unknown = new Proxy(rec, {
      get(target, prop: string) {
        if (prop in target) return target[prop as keyof Item];
        return (...args: unknown[]) => {
          if (prop === "setTitle") target.title = String(args[0]);
          if (prop === "setChoiceValues") target.choices = args[0] as string[];
          if (prop === "setRows") target.rows = args[0] as string[];
          if (prop === "setColumns") target.columns = args[0] as string[];
          if (prop === "setBounds") {
            target.low = args[0] as number;
            target.high = args[1] as number;
          }
          return proxy;
        };
      },
    });
    return proxy;
  };

  const builder = (): unknown =>
    new Proxy({}, { get: (_t, prop) => (prop === "build" ? () => ({}) : () => builder()) });

  const form = {
    addPageBreakItem: () => item("page"),
    addTextItem: () => item("text"),
    addParagraphTextItem: () => item("paragraph"),
    addMultipleChoiceItem: () => item("choice"),
    addListItem: () => item("list"),
    addCheckboxItem: () => item("checkbox"),
    addGridItem: () => item("grid"),
    addScaleItem: () => item("scale"),
    getPublishedUrl: () => "https://forms.test/published",
    getEditUrl: () => "https://forms.test/edit",
  };
  const formProxy = new Proxy(form, {
    get: (target, prop: string) =>
      prop in target ? target[prop as keyof typeof form] : () => formProxy,
  });

  const FormApp = {
    create: () => formProxy,
    DestinationType: { SPREADSHEET: "SPREADSHEET" },
    createTextValidation: builder,
    createCheckboxValidation: builder,
    createGridValidation: builder,
  };
  const SpreadsheetApp = {
    create: () => ({ getId: () => "sheet", getUrl: () => "https://sheet.test" }),
  };
  const Logger = { log: (m: string) => logs.push(m) };

  const source = readFileSync("docs/survey/create-intake-form.gs", "utf8");
  const run = new Function(
    "FormApp",
    "SpreadsheetApp",
    "Logger",
    `${source}\nreturn createIntakeForm();`,
  );
  run(FormApp, SpreadsheetApp, Logger);
  return { items: items.filter((i) => i.kind !== "page"), logs };
}

/** The response-sheet column(s) a form item produces: grids make one column per row. */
const headers = (i: Item) =>
  i.kind === "grid" ? i.rows.map((r) => `${i.title} [${r}]`) : [i.title];

const ID = /^([TPDCNAQ]\d{1,2})\b/;
const SUB = /\[([^\]]+)\]\s*$/;
const keyOf = (header: string) => {
  const id = header.match(ID)?.[1] ?? "";
  const sub = header.match(SUB)?.[1];
  return sub ? `${id}|${sub}` : id;
};

const TEAM = [
  "Jo Smith, jo@acme.test, Sales lead, sales, @jo",
  "Kim Wu, kim@acme.test, Sales rep, sales, @kim",
  "Ali Khan, ali@acme.test, Finance lead, accounts, @ali",
  "Dee Roy, dee@acme.test, Bookkeeper, accounts, @dee",
  "Hana Ito, hana@acme.test, HR lead, hr, @hana",
  "Lou Vale, lou@acme.test, HR assistant, hr, @lou",
  "Ray Fox, ray@acme.test, Operations manager, operations, @ray",
  "Eve Lin, eve@acme.test, Office manager, admin, @eve",
  "Zoe Park, zoe@acme.test, Executive assistant, admin, @zoe",
  "Sam Support, sam@acme.test, Support engineer, support, @sam",
].join("\n");

/** What a client would type into each free-text box. */
const TEXT: Record<string, string> = {
  "T1|Business name": "Acme Ltd",
  "T1|Owner's name": "Jane Doe",
  "T1|Role": "Founder",
  T8: "HubSpot",
  T9: "Xero",
  T11: "40",
  "T12|Team size": "12",
  "T12|Receiving delegated tasks": "4",
  "T13|Name": "Sam Lee",
  "T13|Email": "sam@acme.test",
  T15: "Internal wiki",
  T16: TEAM,
  P2: "Partnerships",
  "P3|Goal 1": "Reach 1m revenue",
  "P3|Goal 2": "Hire a COO",
  "P3|Goal 3": "Launch the new product",
  "P3|Goal 4": "Open a second office",
  "P3|Goal 5": "Cut costs",
  P4: "Henderson\n@bigco.com",
  P5: "Orbit Ltd",
  P6: "Investor Pat",
  P7: "School office\nMum",
  P8: "5000",
  "D2|Sales": "Jo Smith, backup Kim Wu",
  "D2|Accounts": "Ali Khan, backup Dee Roy",
  "D2|HR": "Hana Ito, backup Lou Vale",
  "D2|Operations": "Ray Fox, backup Eve Lin",
  "D2|Suppliers": "Ray Fox, backup Eve Lin",
  "D2|Admin": "Zoe Park, backup Eve Lin",
  "C1|Start time": "09:00",
  "C1|End time": "17:30",
  C2: "9 am to 11 am",
  C3: "300",
  C4: "3",
  C6: "No sales meetings before 10 am",
  "A2|Daily budget": "5",
  "A2|Urgent-work budget": "5",
  "A2|Monthly ceiling": "100",
};
// The two free-text boxes that share an id with a grid are told apart by their title.
const EXTRA_DEPARTMENTS = "Support: Always delegate\nEngineering: Always mine";
const EXTRA_DELEGATES = "Support: Sam Support, backup Ray Fox";

const CHECKBOX_DEFAULTS: Record<string, (i: Item) => string> = {
  "C1|Days": () => "Monday, Tuesday, Wednesday, Thursday, Friday",
  N1: () => "08:00, 13:00, 17:00",
  N2: (i) => `${i.choices[0]}, ${i.choices[1]}`,
  N3: (i) => i.choices[2]!,
};

/** A complete answer sheet for the form. `override` replaces the value of specific headers. */
function answerAll(items: Item[], override: Record<string, string> = {}) {
  const row: Record<string, string> = {};
  const missing: string[] = [];
  for (const it of items) {
    for (const h of headers(it)) {
      const key = keyOf(h);
      let value: string | undefined;
      if (it.kind === "text" || it.kind === "paragraph") {
        if (h.startsWith("D1. Other departments")) value = EXTRA_DEPARTMENTS;
        else if (h.startsWith("D2. Delegates for the other departments")) value = EXTRA_DELEGATES;
        else value = TEXT[key];
        if (value === undefined) {
          // Optional boxes may stay empty, but we want to know about any we forgot to answer.
          missing.push(h);
          value = "";
        }
      } else if (it.kind === "choice" || it.kind === "list") {
        value = it.choices[0];
      } else if (it.kind === "checkbox") {
        value = CHECKBOX_DEFAULTS[key]?.(it) ?? it.choices[0];
      } else if (it.kind === "scale") {
        value = String(Math.ceil((it.low + it.high) / 2));
      } else if (it.kind === "grid") {
        const rowLabel = h.match(SUB)![1]!;
        if (key.startsWith("P1|")) value = String(it.rows.indexOf(rowLabel) + 1);
        else if (key.startsWith("P9|")) value = it.columns[it.rows.indexOf(rowLabel)];
        else value = it.columns[0];
      }
      row[h] = value ?? "";
    }
  }
  return { row: { ...row, ...override }, missing };
}

describe("the intake form script", () => {
  const { items, logs } = buildForm();

  it("builds a form with a link to send, and every question starts with an id", () => {
    expect(logs.some((l) => l.startsWith("SEND THIS LINK"))).toBe(true);
    const bad = items.map((i) => i.title).filter((t) => !ID.test(t));
    expect(bad).toEqual([]);
  });

  it("covers every question of the pack (T1 to T16, P1 to P9, D1 to D4, C1 to C6, N1 to N3, A1 to A4, Q1 to Q10)", () => {
    const ids = new Set(items.map((i) => i.title.match(ID)![1]));
    const want = [
      ...Array.from({ length: 16 }, (_, n) => `T${n + 1}`),
      ...Array.from({ length: 9 }, (_, n) => `P${n + 1}`),
      ...Array.from({ length: 4 }, (_, n) => `D${n + 1}`),
      ...Array.from({ length: 6 }, (_, n) => `C${n + 1}`),
      ...Array.from({ length: 3 }, (_, n) => `N${n + 1}`),
      ...Array.from({ length: 4 }, (_, n) => `A${n + 1}`),
      ...Array.from({ length: 10 }, (_, n) => `Q${n + 1}`),
    ];
    expect(want.filter((id) => !ids.has(id))).toEqual([]);
  });

  it("a filled-in form imports with no errors, nothing unmapped and a team list", () => {
    const { row, missing } = answerAll(items);
    // Only the optional boxes we deliberately leave out may be unanswered.
    expect(missing).toEqual([]);
    const { settings, team, report } = importSurvey(row);
    expect(report.errors).toEqual([]);
    expect(report.unmapped).toEqual([]);
    expect(settings).not.toBeNull();
    expect(team).toHaveLength(10);
    expect(team.every((m) => m.email.includes("@"))).toBe(true);
    expect(settings!.departments.delegate.support).toBe("Sam Support");
    expect(settings!.departments.setting.engineering).toBe("always_mine");
    expect(settings!.scoring.tags.order[0]).toBe("client_relationships");
  });

  it("the questions marked optional can be left blank", () => {
    const optional = items
      .filter((i) => /^(T7|T10|P9|C4|C5|N2|N3|A4)\b/.test(i.title))
      .flatMap((i) => headers(i));
    expect(optional.length).toBeGreaterThanOrEqual(8);
    const { row } = answerAll(items);
    for (const h of optional) row[h] = "";
    const { settings, report } = importSurvey(row);
    expect(report.errors).toEqual([]);
    expect(settings).not.toBeNull();
    expect(settings!.urgency.sender_sla).toBeUndefined();
    expect(settings!.interrupts.conditions).toEqual([]);
  });

  it("only the helper-free entry point can be run from the editor", () => {
    const source = readFileSync("docs/survey/create-intake-form.gs", "utf8");
    const publicFunctions = [...source.matchAll(/^function ([A-Za-z0-9_]+)\(/gm)]
      .map((m) => m[1]!)
      .filter((name) => !name.endsWith("_"));
    expect(publicFunctions).toEqual(["createIntakeForm"]);
  });

  it("every option the form offers is understood", () => {
    const { row } = answerAll(items);
    const problems: string[] = [];
    let tested = 0;
    for (const it of items) {
      const options =
        it.kind === "grid"
          ? it.columns
          : ["choice", "list", "checkbox"].includes(it.kind)
            ? it.choices
            : [];
      const id = it.title.match(ID)![1]!;
      if (id === "P1" || id === "N1") continue; // ranks and times are covered by the fill-in above
      for (const option of options) {
        tested++;
        const trial = { ...row };
        for (const h of headers(it)) trial[h] = option;
        const { report } = importSurvey(trial);
        const bad = [
          ...report.errors.filter((e) => e.question === id),
          ...report.unmapped.filter((u) => u.column.startsWith(id)),
        ];
        if (bad.length > 0) {
          problems.push(`${id} "${option}": ${JSON.stringify(bad[0])}`);
        }
      }
    }
    expect(tested).toBeGreaterThan(100);
    expect(problems).toEqual([]);
  });

  it("every time zone in the dropdown is a real time zone", () => {
    const zones = items.find((i) => i.title.startsWith("T2. ") && i.title.includes("[Time zone]"))!;
    for (const tz of zones.choices) {
      expect(() => new Intl.DateTimeFormat("en", { timeZone: tz }), tz).not.toThrow();
    }
  });
});
