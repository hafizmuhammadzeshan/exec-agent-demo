import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dashApi, getCurrentFocus, setCurrentFocus, viewerTimeZone } from "./client";
import { DashError } from "./errors";

const fetchMock = vi.fn();
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  setCurrentFocus("everything");
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("dashApi", () => {
  it("POSTs to /api/dash/<path> with JSON, uncached", async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, data: {}, meta: {} }));
    await dashApi("tasks/list", { view: "list" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/dash/tasks/list");
    expect(init.method).toBe("POST");
    expect(init.headers["content-type"]).toBe("application/json");
    expect(init.cache).toBe("no-store");
  });

  it("never sends the dashboard key (that is the server's job)", async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, data: {}, meta: {} }));
    await dashApi("settings/get");
    expect(JSON.stringify(fetchMock.mock.calls[0]![1])).not.toMatch(/x-dashboard-key/i);
  });

  it("adds the viewer's tz and the global focus", async () => {
    setCurrentFocus("work");
    fetchMock.mockResolvedValue(reply({ ok: true, data: {}, meta: {} }));
    await dashApi("tasks/list", { view: "list" });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({
      tz: viewerTimeZone(),
      focus: "work",
      view: "list",
    });
  });

  it("lets the caller override tz and focus", async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, data: {}, meta: {} }));
    await dashApi("x", { tz: "Asia/Tokyo", focus: "family" });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      tz: "Asia/Tokyo",
      focus: "family",
    });
  });

  it("resolves { data, meta } from an ok envelope", async () => {
    fetchMock.mockResolvedValue(reply({ ok: true, data: { n: 1 }, meta: { nextCursor: "9" } }));
    await expect(dashApi("x")).resolves.toEqual({ data: { n: 1 }, meta: { nextCursor: "9" } });
  });

  it("throws a typed DashError from a failed envelope", async () => {
    fetchMock.mockResolvedValue(
      reply(
        {
          ok: false,
          error: { code: "NOT_CONNECTED", message: "Gmail is not connected", source: "gmail" },
        },
        502,
      ),
    );
    const error = await dashApi("replies/list").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DashError);
    expect(error).toMatchObject({
      code: "NOT_CONNECTED",
      source: "gmail",
      status: 502,
      message: "Gmail is not connected",
    });
  });

  it("keeps the 423 status on LOCKED", async () => {
    fetchMock.mockResolvedValue(
      reply({ ok: false, error: { code: "LOCKED", message: "Locked" } }, 423),
    );
    await expect(dashApi("x")).rejects.toMatchObject({ code: "LOCKED", status: 423 });
  });

  it("a network failure is an UPSTREAM_ERROR, not a crash", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(dashApi("x")).rejects.toMatchObject({ code: "UPSTREAM_ERROR" });
  });

  it("a non-JSON reply is an INTERNAL error", async () => {
    fetchMock.mockResolvedValue(new Response("<html>oops</html>", { status: 500 }));
    await expect(dashApi("x")).rejects.toMatchObject({ code: "INTERNAL", status: 500 });
  });

  it("passes an abort through untouched", async () => {
    fetchMock.mockRejectedValue(new DOMException("aborted", "AbortError"));
    await expect(dashApi("x")).rejects.toMatchObject({ name: "AbortError" });
  });

  it("tracks the focus it will send", () => {
    setCurrentFocus("family");
    expect(getCurrentFocus()).toBe("family");
  });
});
