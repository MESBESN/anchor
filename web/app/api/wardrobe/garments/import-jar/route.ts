import { randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { resolveUserId } from "@/lib/currentUser";
import { isPrivateAddress } from "@/lib/priceWatch";
import { putWardrobeAsset } from "@/lib/wardrobeBlob";
import { isFitType, isGarmentCategory } from "@/lib/wardrobeCore";
import { createWardrobeGarment, getJarGoalForImport } from "@/lib/wardrobeDb";

const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

async function assertPublicHttps(rawUrl: string): Promise<URL> {
  let url = new URL(rawUrl);
  for (let hop = 0; hop < 4; hop++) {
    if (url.protocol !== "https:") throw new Error("Only HTTPS photo links can be imported.");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
    if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
      throw new Error("Blocked private network image link.");
    }
    return url;
  }
  throw new Error("Invalid URL");
}

export async function POST(request: NextRequest) {
  const userId = await resolveUserId(request);
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const raw = body as Record<string, unknown>;
  const jarGoalClientId = typeof raw.jarGoalClientId === "string" ? raw.jarGoalClientId.trim() : "";
  const category = isGarmentCategory(raw.category) ? raw.category : "top";
  const fitType = isFitType(raw.fitType) ? raw.fitType : "regular";
  const sizeLabel =
    typeof raw.sizeLabel === "string" && raw.sizeLabel.trim() ? raw.sizeLabel.trim().slice(0, 32) : null;

  if (!jarGoalClientId) {
    return NextResponse.json({ error: "Missing Jar goal id." }, { status: 400 });
  }

  const goal = await getJarGoalForImport(userId, jarGoalClientId);
  if (!goal) {
    return NextResponse.json({ error: "Jar goal with photo not found." }, { status: 404 });
  }

  let fetched: Response;
  try {
    const safeUrl = await assertPublicHttps(goal.photo_url);
    fetched = await fetch(safeUrl, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not fetch Jar photo." },
      { status: 400 },
    );
  }
  if (!fetched.ok) {
    return NextResponse.json({ error: "Could not download the Jar goal photo." }, { status: 502 });
  }

  const mime = (fetched.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_MIME_EXT[mime] ?? "jpg";
  const bytes = Buffer.from(await fetched.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_IMPORT_BYTES) {
    return NextResponse.json({ error: "Imported photo is empty or exceeds 8 MB." }, { status: 400 });
  }

  const frontPath = `wardrobe/${userId}/garments/${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
  await putWardrobeAsset(frontPath, bytes, mime in ALLOWED_MIME_EXT ? mime : "image/jpeg");

  const garment = await createWardrobeGarment(userId, {
    name: goal.name,
    category,
    frontPath,
    backPath: null,
    sizeLabel,
    fitType,
    colorNote: null,
    fabricNote: null,
    sourceUrl: goal.link,
    jarGoalClientId: goal.client_id,
  });

  return NextResponse.json({ garment }, { status: 201 });
}
