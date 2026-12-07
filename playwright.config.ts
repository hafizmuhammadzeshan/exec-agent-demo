import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const FAKE_PORT = 4100;
const FAKE_KEY = "test-key-not-a-secret";
const FAKE_WAHA_KEY = "waha-test-key";
const WAHA_WEBHOOK_SECRET = "webhook-test-secret";
const MCP_API_KEY = "mcp-test-key-0123456789-0123456789-abcdef"; // e2e/mcp.spec.ts sends the same value
const UNLOCK_PASSWORD = "u9Kd-3Qx"; // e2e/dash-proxy.spec.ts types the same value

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  // two retries on CI: the hold-to-lock and sidebar timing tests are slower on shared runners
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
    // Animations are off by default so assertions read final layout. The sidebar-motion tests opt back in.
    reducedMotion: "reduce",
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        permissions: ["clipboard-read", "clipboard-write"],
      },
    },
  ],
  // Two servers: a fake n8n (e2e/fake-n8n, nothing in src/ imports it) and the built app pointed at it.
  // Workers = 1 because the fake keeps state (tasks, settings, lock) that tests read back.
  workers: 1,
  webServer: [
    {
      command: "node e2e/fake-n8n/server.mjs",
      url: `http://127.0.0.1:${FAKE_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        FAKE_N8N_PORT: String(FAKE_PORT),
        FAKE_N8N_KEY: FAKE_KEY,
        FAKE_WAHA_KEY,
      },
    },
    {
      command: `pnpm build && pnpm exec next start -p ${PORT} -H 127.0.0.1`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: {
        OWNER_NAME: "Alex Morgan",
        N8N_BASE_URL: `http://127.0.0.1:${FAKE_PORT}/webhook`,
        DASHBOARD_API_KEY: FAKE_KEY,
        // WhatsApp: the fake also plays WAHA.
        WAHA_BASE_URL: `http://127.0.0.1:${FAKE_PORT}`,
        WAHA_API_KEY: FAKE_WAHA_KEY,
        WAHA_WEBHOOK_URL: `http://127.0.0.1:${PORT}/api/whatsapp/webhook`,
        WAHA_WEBHOOK_SECRET,
        MCP_API_KEY,
        DASHBOARD_UNLOCK_PASSWORD: UNLOCK_PASSWORD,
      },
    },
  ],
});
