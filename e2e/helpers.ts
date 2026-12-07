import { test as base, expect, type Page } from "@playwright/test";

/** Control surface of the fake n8n (e2e/fake-n8n/server.mjs). */
export const FAKE = "http://127.0.0.1:4100";

export async function fake(path: string, body: object = {}) {
  const res = await fetch(`${FAKE}/__control/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json()) as Record<string, unknown>;
}

export interface Call {
  path: string;
  body: Record<string, unknown>;
  authed: boolean;
}

/** Every dash call the fake has received since the last reset. */
export async function calls(path?: string): Promise<Call[]> {
  const { log } = (await fake("log")) as { log: Call[] };
  return path ? log.filter((c) => c.path === path) : log;
}

/** Every test starts from a clean fake n8n: everything connected, nothing locked. */
export const test = base.extend<{ reset: void }>({
  reset: [
    async ({}, use) => {
      await fake("reset");
      await use();
    },
    { auto: true },
  ],
});

export { expect };
export type { Page };
