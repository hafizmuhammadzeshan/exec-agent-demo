import { describe, expect, it } from "vitest";
import { agentProfile, daysText } from "./agent-profile";
import { exampleResponse as response } from "./fixture";
import { importSurvey } from "./survey";

const imported = () => {
  const { settings, team } = importSurvey(response({}));
  if (!settings) throw new Error("the example response should import");
  return { settings, team };
};

describe("agentProfile: the agent's rules from the survey", () => {
  it("writes who the owner is: hours, goals, what matters, tiers, family, money", () => {
    const { settings, team } = imported();
    const p = agentProfile(settings, team).prioritiesProfile;
    expect(p).toContain("## Who Jane Doe is (from the questionnaire)");
    expect(p).toContain("Time zone **Europe/London**. Currency GBP.");
    expect(p).toContain("Works **Mon–Fri 09:00–17:30**");
    expect(p).toContain("Focus time **09:00–11:00** is protected");
    expect(p).toContain("(1) **Reach £1m revenue**");
    expect(p).toContain("1 Client relationships · 2 Money and revenue");
    expect(p).toContain("**Tier A clients:** Henderson, @bigco.com.");
    expect(p).toContain("**Always reach Jane:** School office, Mum");
    expect(p).toContain("anything above **GBP 5000** is Jane's call");
    expect(p).toContain('In Jane\'s own words: "No sales meetings before 10 am"');
  });

  it("writes departments, delegates, interrupts and the tie-break dials", () => {
    const { settings, team } = imported();
    const p = agentProfile(settings, team).prioritiesProfile;
    expect(p).toContain("Sales Jo Smith (backup Kim Wu)");
    expect(p).toContain("never anyone outside the team");
    expect(p).toContain("outside them only for a family or school emergency");
    expect(p).toContain("Everything else waits for the summaries (08:00, 13:00, 17:00)");
    expect(p).toContain("urgent beats important-but-not-urgent");
    expect(p).toContain('unknown senders\' "deadlines" are not urgent');
  });

  it("turns the self-rating into how to work with the owner", () => {
    const { settings, team } = imported();
    const p = agentProfile(settings, team).prioritiesProfile;
    expect(p).toContain("## How to work with Jane right now");
    expect(p).toContain("overwhelmed 5/7, in control 3/7");
    expect(p).toContain("take load off");
  });

  it("gives the chat agent a short profile and a tone", () => {
    const { settings, team } = imported();
    const a = agentProfile(settings, team).assistantProfile;
    expect(a).toContain("## How to talk to Jane");
    expect(a).toContain("Tier A: **Henderson, @bigco.com**");
    expect(a.split("\n").length).toBeLessThan(20);
  });

  it("sets the agent's working day and the dashboard's summaries and quiet hours", () => {
    const { settings, team } = imported();
    const p = agentProfile(settings, team);
    expect(p.prioEnv).toEqual({
      OWNER_NAME: "Jane Doe",
      PRIO_TZ: "Europe/London",
      WORK_START: "09:00",
      WORK_END: "17:30",
      FOCUS_MINUTES: "300",
    });
    expect(p.dashboardSettings).toEqual({
      timezone: "Europe/London",
      // quiet from the end of the day or half an hour after the last summary, whichever is later
      quietHours: { start: "17:30", end: "09:00" },
      schedules: {
        needsYou: {
          windows: ["08:00-08:30", "13:00-13:30", "17:00-17:30"],
          respectQuietHours: true,
        },
      },
    });
  });

  it("is the same every time for the same survey", () => {
    const { settings, team } = imported();
    expect(agentProfile(settings, team)).toEqual(agentProfile(settings, team));
  });
});

describe("daysText", () => {
  it("writes a run as a range and anything else as a list", () => {
    expect(daysText(["mon", "tue", "wed", "thu", "fri"])).toBe("Mon–Fri");
    expect(daysText(["mon", "wed", "fri"])).toBe("Mon, Wed, Fri");
    expect(daysText(["sat", "sun"])).toBe("Sat, Sun");
  });
});
