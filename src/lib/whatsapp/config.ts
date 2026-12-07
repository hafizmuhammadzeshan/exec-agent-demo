/**
 * WAHA (WhatsApp HTTP API) settings. Server only: none of these have a NEXT_PUBLIC_ copy, and the
 * browser only ever talks to /api/whatsapp/<action>. WhatsApp is read-only; nothing here sends.
 *
 *   WAHA_BASE_URL         required  e.g. https://waha.example.com (no /api)
 *   WAHA_API_KEY          optional  sent as X-Api-Key (set it: WAHA without a key is open)
 *   WAHA_SESSION          optional  session name, default "default" (WAHA Core only has "default")
 *   WAHA_WEBHOOK_URL      optional  public URL of /api/whatsapp/webhook; turns on task suggestions
 *   WAHA_WEBHOOK_SECRET   optional  HMAC key WAHA signs each event with; required with the URL
 */
export interface WahaConfig {
  baseUrl: string;
  apiKey: string | null;
  session: string;
  webhookUrl: string | null;
  webhookSecret: string | null;
}

const env = (name: string) => process.env[name]?.trim() || null;

/** null when WAHA isn't set up on this server (no WAHA_BASE_URL). */
export function wahaConfig(): WahaConfig | null {
  const baseUrl = env("WAHA_BASE_URL")
    ?.replace(/\/+$/, "")
    .replace(/\/api$/, "");
  if (!baseUrl) return null;
  return {
    baseUrl,
    apiKey: env("WAHA_API_KEY"),
    session: env("WAHA_SESSION") ?? "default",
    webhookUrl: env("WAHA_WEBHOOK_URL"),
    webhookSecret: env("WAHA_WEBHOOK_SECRET"),
  };
}

/** Why message events can't reach this app because of this server's settings, or null if they can. */
export function repliesConfigProblem(config: WahaConfig): string | null {
  if (!config.webhookUrl) return "WAHA_WEBHOOK_URL is not set on the server.";
  if (!config.webhookSecret) return "WAHA_WEBHOOK_SECRET is not set on the server.";
  return null;
}
