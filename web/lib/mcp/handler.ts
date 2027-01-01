import { createMcpHandler } from "mcp-handler";
import { authenticateMcp } from "@/lib/mcp/keys";
import { registerAnchorTools } from "@/lib/mcp/tools";
import { userForMcpKeyHash } from "@/lib/mcpKeysDb";

// The MCP endpoint, stateless Streamable HTTP. The caller is found from the
// personal key (Bearer header, or the secret path segment the Claude app's
// connector carries), then a server is built for that one request with the
// user closed over, so no tool can reach another account.

const SERVER_INFO = { name: "anchor", version: "1.0.0" };

const INSTRUCTIONS =
  "Anchor is the owner's personal app: lessons and quotes, habits, money, an hourly calendar, work notes, people and goal roadmaps. " +
  "Dates default to today in Europe/Istanbul; pass localDate or timeZone if the owner is elsewhere. " +
  "Keep replies short and spoken-friendly. Amounts are Turkish lira.";

function unauthorized(): Response {
  // No WWW-Authenticate challenge: there is no OAuth server to point at, and a
  // challenge would send clients off looking for one.
  return new Response(JSON.stringify({ error: "A valid Anchor MCP key is required. Create one in Anchor → Settings → Claude access." }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
}

export async function handleMcp(request: Request, pathKey: string | null): Promise<Response> {
  const userId = await authenticateMcp(request, pathKey, userForMcpKeyHash);
  if (!userId) return unauthorized();
  const handler = createMcpHandler((server) => registerAnchorTools(server, userId), {
    serverInfo: SERVER_INFO,
    instructions: INSTRUCTIONS,
    telemetry: false,
    verboseLogs: false,
  });
  return handler(request);
}
