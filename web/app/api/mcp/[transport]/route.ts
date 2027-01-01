import { handleMcp } from "@/lib/mcp/handler";

// Claude Code: `claude mcp add --transport http anchor <origin>/api/mcp/mcp
// --header "Authorization: Bearer <key>"`. See Settings → Claude access.

export const dynamic = "force-dynamic";
export const maxDuration = 30;

async function handler(request: Request, { params }: { params: { transport: string } }) {
  if (params.transport !== "mcp") return new Response("Not found", { status: 404 });
  return handleMcp(request, null);
}

export { handler as GET, handler as POST, handler as DELETE };
