import { generateClientTokenFromReadWriteToken } from "@vercel/blob/client";
import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { parsePositiveInt, resolveWardrobeWorker } from "@/lib/wardrobeAuth";
import { getPrivateBlobToken, putWardrobeAsset, wardrobeStorageMode } from "@/lib/wardrobeBlob";
import {
  inferContentType,
  isOwnedWardrobePath,
  workerArtifactFolder,
  workerUploadLimit,
} from "@/lib/wardrobeCore";
import { getWardrobeJob, recordWorkerUpload } from "@/lib/wardrobeDb";

function resolveWorkerArtifactTarget(
  userId: number,
  job: { id: number; job_type: string },
  nameHint: string,
  sizeBytes: number,
): { pathname: string; maxBytes: number } | { error: string } {
  const cleanName = nameHint.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "output.spz";
  const maxBytes = workerUploadLimit(cleanName);
  if (maxBytes === null) {
    return { error: "Unsupported worker artifact extension." };
  }
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
    return { error: `Worker output must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MB for this file type.` };
  }

  const folder = workerArtifactFolder(job.job_type);
  const pathname = `wardrobe/${userId}/${folder}/job-${job.id}-${randomBytes(3).toString("hex")}-${cleanName}`;
  if (!isOwnedWardrobePath(userId, pathname)) {
    return { error: "Invalid output path." };
  }

  return { pathname, maxBytes };
}

export async function POST(request: NextRequest) {
  const auth = await resolveWardrobeWorker(request);
  if (!auth) return NextResponse.json({ error: "Unauthorized worker" }, { status: 401 });

  const mode = wardrobeStorageMode();
  if (mode === "unconfigured") {
    return NextResponse.json({ error: "Wardrobe storage is not configured." }, { status: 503 });
  }

  const reqContentType = request.headers.get("content-type") || "";
  if (reqContentType.includes("application/json")) {
    const body = (await request.json().catch(() => null)) as {
      jobId?: unknown;
      name?: unknown;
      contentType?: unknown;
      sizeBytes?: unknown;
    } | null;

    const jobId = parsePositiveInt(String(body?.jobId ?? ""));
    if (!jobId) return NextResponse.json({ error: "Missing or invalid jobId." }, { status: 400 });

    const job = await getWardrobeJob(auth.userId, jobId);
    if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });

    const sizeBytes = typeof body?.sizeBytes === "number" ? body.sizeBytes : Number(body?.sizeBytes);
    const nameHint = typeof body?.name === "string" ? body.name : "output.spz";
    const target = resolveWorkerArtifactTarget(auth.userId, job, nameHint, sizeBytes);
    if ("error" in target) {
      return NextResponse.json({ error: target.error }, { status: 400 });
    }

    const { pathname, maxBytes } = target;
    await recordWorkerUpload(auth.userId, job.id, pathname);
    const resolvedType =
      (typeof body?.contentType === "string" && body.contentType.trim()) ||
      inferContentType(pathname);

    if (mode === "vercel-private") {
      const rwToken = getPrivateBlobToken()!;
      const storeId = rwToken.split("_")[3] || "";
      if (!storeId) {
        return NextResponse.json({ error: "Invalid private Blob token." }, { status: 503 });
      }

      const clientToken = await generateClientTokenFromReadWriteToken({
        token: rwToken,
        pathname,
        allowedContentTypes: Array.from(new Set([resolvedType, "application/octet-stream"])),
        maximumSizeInBytes: maxBytes,
        addRandomSuffix: false,
        allowOverwrite: true,
        validUntil: Date.now() + 15 * 60 * 1000,
      });

      return NextResponse.json({
        mode: "direct",
        path: pathname,
        contentType: resolvedType,
        uploadUrl: `https://vercel.com/api/blob/?pathname=${encodeURIComponent(pathname)}`,
        mpuUrl: `https://vercel.com/api/blob/mpu?pathname=${encodeURIComponent(pathname)}`,
        headers: {
          authorization: `Bearer ${clientToken}`,
          "x-api-version": "12",
          "x-vercel-blob-store-id": storeId,
          "x-vercel-blob-access": "private",
          "x-content-type": resolvedType,
          "x-api-blob-request-id": `${storeId}:${Date.now()}:${randomBytes(4).toString("hex")}`,
          "x-api-blob-request-attempt": "0",
        },
      });
    }

    return NextResponse.json({
      mode: "multipart",
      path: pathname,
      contentType: resolvedType,
    });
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
  const target = resolveWorkerArtifactTarget(auth.userId, job, nameHint, file.size);
  if ("error" in target) {
    return NextResponse.json({ error: target.error }, { status: 400 });
  }
  const { pathname } = target;

  const resolvedType = inferContentType(pathname) !== "application/octet-stream"
    ? inferContentType(pathname)
    : file.type || "application/octet-stream";
  await recordWorkerUpload(auth.userId, job.id, pathname);
  await putWardrobeAsset(pathname, file, resolvedType);
  return NextResponse.json({ path: pathname, contentType: resolvedType });
}
