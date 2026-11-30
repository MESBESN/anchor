import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { parsePositiveInt, resolveWardrobeWorker } from "@/lib/wardrobeAuth";
import { putWardrobeAsset, wardrobeStorageMode } from "@/lib/wardrobeBlob";
import { inferContentType, isOwnedWardrobePath } from "@/lib/wardrobeCore";
import { getWardrobeJob } from "@/lib/wardrobeDb";

const ALLOWED_WORKER_EXTS = new Set(["spz", "splat", "ply", "json", "png", "jpg", "jpeg", "webp"]);
const MAX_WORKER_UPLOAD_BYTES = 80 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const auth = await resolveWardrobeWorker(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized worker" }, { status: 401 });

  if (wardrobeStorageMode() === "unconfigured") {
    return NextResponse.json({ error: "Wardrobe storage is not configured." }, { status: 503 });
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const jobIdRaw = String(form?.get("jobId") || "");
  const nameHint = String(form?.get("name") || (file instanceof File ? file.name : "output.spz"));

  const jobId = parsePositiveInt(jobIdRaw);
  if (!jobId) return NextResponse.json({ error: "Missing or invalid jobId." }, { status: 400 });

  const job = await getWardrobeJob(auth.userId, jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No output file provided." }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_WORKER_UPLOAD_BYTES) {
    return NextResponse.json({ error: "Worker output exceeds 80 MB limit." }, { status: 400 });
  }

  const cleanName = nameHint.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "output.spz";
  const extIdx = cleanName.lastIndexOf(".");
  const ext = extIdx >= 0 ? cleanName.slice(extIdx + 1).toLowerCase() : "";
  if (!ALLOWED_WORKER_EXTS.has(ext)) {
    return NextResponse.json({ error: "Unsupported worker artifact extension." }, { status: 400 });
  }

  const pathname = `wardrobe/${auth.userId}/avatars/job-${job.id}-${randomBytes(3).toString("hex")}-${cleanName}`;
  if (!isOwnedWardrobePath(auth.userId, pathname)) {
    return NextResponse.json({ error: "Invalid output path." }, { status: 400 });
  }

  const resolvedType = file.type || inferContentType(pathname);
  await putWardrobeAsset(pathname, file, resolvedType);
  return NextResponse.json({ path: pathname, contentType: resolvedType });
}
