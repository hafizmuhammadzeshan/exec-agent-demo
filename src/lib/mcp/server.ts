import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { getEnvBrand } from "@/lib/brand";
import { mcpInstructions, registerReadTools } from "./tools";
import { mcpCanAct, registerWriteTools } from "./write-tools";

/** A fresh server per request: the endpoint is stateless, nothing is kept between calls. */
export function createMcpServer(): McpServer {
  const { productName } = getEnvBrand();
  const canAct = mcpCanAct();
  const server = new McpServer(
    { name: `${productName} dashboard`, version: "2.0.0" },
    { instructions: mcpInstructions(canAct) },
  );
  registerReadTools(server);
  if (canAct) registerWriteTools(server);
  return server;
}
