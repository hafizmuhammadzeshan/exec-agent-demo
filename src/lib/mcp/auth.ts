import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Access to the MCP endpoint (/api/mcp). The dashboard itself has no login, so this endpoint is
 * closed unless MCP_API_KEY is set to a long random secret (server env only, never NEXT_PUBLIC_).
 *
 * The secret is accepted as `Authorization: Bearer <key>` (Claude Code, Claude Desktop, the
 * connector's header field) or as a `?key=<key>` query parameter, for connectors that can only be
 * given a URL. Fails closed: no key configured means every request is refused.
 */
export const MIN_KEY_LENGTH = 32;

const JSON_HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

const digest = (value: string) => createHash("sha256").update(value).digest();

function refuse(status: number, message: string, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify({ ok: false, error: message }), {
    status,
    headers: { ...JSON_HEADERS, ...headers },
  });
}

/** null when the request may proceed, otherwise the response to send back. */
export function authorizeMcp(request: Request): Response | null {
  const expected = process.env.MCP_API_KEY?.trim();
  if (!expected || expected.length < MIN_KEY_LENGTH) {
    return refuse(503, "MCP is not set up on this server");
  }
  const header = request.headers.get("authorization") ?? "";
  const bearer = /^Bearer\s+(.+)$/i.exec(header)?.[1]?.trim();
  const given = bearer ?? new URL(request.url).searchParams.get("key") ?? "";
  if (!given || !timingSafeEqual(digest(given), digest(expected))) {
    return refuse(401, "Unauthorized", { "www-authenticate": "Bearer" });
  }
  return null;
}
