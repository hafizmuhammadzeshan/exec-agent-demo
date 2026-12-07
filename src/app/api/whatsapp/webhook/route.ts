import { forwardToN8n } from "@/lib/dash/proxy";
import { wahaConfig } from "@/lib/whatsapp/config";
import { toIngest, verifySignature, type WahaEvent } from "@/lib/whatsapp/webhook";

/**
 * WAHA posts WhatsApp events here. Every request must carry WAHA's HMAC signature made with
 * WAHA_WEBHOOK_SECRET. The text of each message is handed to n8n (`whatsapp/ingest`), where the
 * owner's EA decides whether it implies a task and files a proposal. WhatsApp is read-only: nothing
 * here sends a message, and n8n's answer is not passed back to WAHA.
 *
 * `whatsapp/ingest` is deliberately not in ENDPOINTS, so the browser can't call it.
 */
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

export async function POST(request: Request) {
  const config = wahaConfig();
  if (!config?.webhookSecret) return json(503, { ok: false, error: "Webhook is not set up" });

  const raw = await request.text();
  if (!verifySignature(raw, request.headers.get("x-webhook-hmac"), config.webhookSecret)) {
    return json(401, { ok: false, error: "Bad signature" });
  }
  let event: WahaEvent;
  try {
    event = JSON.parse(raw) as WahaEvent;
  } catch {
    return json(400, { ok: false, error: "Body must be valid JSON" });
  }

  const message = toIngest(event, config.session);
  if (!message) return json(200, { ok: true, forwarded: false });

  const upstream = await forwardToN8n("whatsapp/ingest", JSON.stringify(message));
  // n8n down or erroring: let WAHA retry (its webhook policy does). A 4xx, including "this part of
  // the dashboard isn't running" while the agents are locked, is final: acknowledge and move on.
  if (upstream.status >= 500) return json(502, { ok: false, error: "Could not reach n8n" });
  return json(200, { ok: true, forwarded: upstream.ok });
}
