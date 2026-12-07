import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authorizeMcp } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";

/**
 * The dashboard as an MCP server (Streamable HTTP, stateless), for Claude's custom connector: it
 * reads and, unless MCP_READ_ONLY=1, acts as the dashboard's buttons do. Closed unless MCP_API_KEY
 * is set. See src/lib/mcp/.
 */
export const maxDuration = 130; // the assistant can take two minutes to answer

async function handle(request: Request): Promise<Response> {
  const denied = authorizeMcp(request);
  if (denied) return denied;

  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
