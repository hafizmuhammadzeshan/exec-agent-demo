import { handleWhatsAppRequest } from "@/lib/whatsapp/proxy";

/** WhatsApp (WAHA) for the browser. See src/lib/whatsapp/proxy.ts. POST only; never cached. */
export async function POST(request: Request, ctx: RouteContext<"/api/whatsapp/[action]">) {
  const { action } = await ctx.params;
  return handleWhatsAppRequest(action, request);
}
