import { handleDashRequest } from "@/lib/dash/proxy";

/** Server proxy for the n8n dashboard API. See src/lib/dash/proxy.ts. POST only; never cached. */
export async function POST(request: Request, ctx: RouteContext<"/api/dash/[...path]">) {
  const { path } = await ctx.params;
  return handleDashRequest(path, request);
}
