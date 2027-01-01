import { handleMcp } from "@/lib/mcp/handler";

// The Claude app's custom connector takes a URL and no header, so the key
// rides in the path: <origin>/api/mcp/k/<key>/mcp. Treat that URL as the
// secret it is. See Settings → Claude access.

export const dynamic = "force-dynamic";
export const maxDuration = 30;

async function handler(request: Request, { params }: { params: { key: string; transport: string } }) {
  if (params.transport !== "mcp") return new Response("Not found", { status: 404 });
  return handleMcp(request, decodeURIComponent(params.key));
}

export { handler as GET, handler as POST, handler as DELETE };
