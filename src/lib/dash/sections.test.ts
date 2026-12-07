import { beforeEach, describe, expect, it } from "vitest";
import {
  SECTIONS_STORAGE_KEY,
  isSectionCollapsed,
  markSectionsSynced,
  mergeServerSections,
  parseStored,
  resetSectionsForTest,
  setSectionCollapsed,
  unsyncedSections,
} from "./sections";

beforeEach(() => {
  window.localStorage.clear();
  resetSectionsForTest();
});

describe("section memory", () => {
  it("keeps a toggle on this device and queues it for the server", () => {
    setSectionCollapsed("today.needs-you", true);
    expect(isSectionCollapsed("today.needs-you")).toBe(true);
    expect(unsyncedSections()).toEqual({ "today.needs-you": true });

    resetSectionsForTest(); // a reload
    expect(isSectionCollapsed("today.needs-you")).toBe(true);
    expect(unsyncedSections()).toEqual({ "today.needs-you": true });
  });

  it("takes the server's copy, except for a toggle not yet confirmed", () => {
    setSectionCollapsed("today.calendar", true);
    mergeServerSections({ "today.calendar": false, "today.needs-you": true });
    expect(isSectionCollapsed("today.calendar")).toBe(true);
    expect(isSectionCollapsed("today.needs-you")).toBe(true);

    markSectionsSynced({ "today.calendar": true });
    expect(unsyncedSections()).toEqual({});
    mergeServerSections({ "today.calendar": false });
    expect(isSectionCollapsed("today.calendar")).toBe(false);
  });

  it("keeps a key toggled again while the save was in flight", () => {
    setSectionCollapsed("today.calendar", true);
    const sent = unsyncedSections();
    setSectionCollapsed("today.calendar", false);
    markSectionsSynced(sent);
    expect(unsyncedSections()).toEqual({ "today.calendar": false });
  });

  it("ignores junk in storage and from the server", () => {
    window.localStorage.setItem(SECTIONS_STORAGE_KEY, "{not json");
    expect(isSectionCollapsed("today.calendar")).toBeUndefined();
    mergeServerSections({ "today.calendar": "yes", "today.tasks": true });
    expect(isSectionCollapsed("today.calendar")).toBeUndefined();
    expect(isSectionCollapsed("today.tasks")).toBe(true);
    expect(parseStored('{"collapsed":[1],"unsynced":null}')).toEqual({
      collapsed: {},
      unsynced: {},
    });
  });
});
