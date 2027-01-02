import { NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { checkRateLimitAsync } from "@/lib/rateLimit";

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
  )
);

const URL_TTL_SECONDS = 120;
const SLIP_PUBLIC_ID_RE = /^slips\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9_-]{1,128}$/;

interface ResolvedSlipAsset {
  publicId: string;
  resourceType: "image" | "raw";
  format: string;
}

function getCloudinaryHttpCode(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const direct = (err as { http_code?: unknown }).http_code;
  if (typeof direct === "number") return direct;
  const nested = (err as { error?: { http_code?: unknown } }).error?.http_code;
  return typeof nested === "number" ? nested : null;
}

async function resolveSlipAsset(
  slipPublicId: string
): Promise<ResolvedSlipAsset | null> {
  try {
    const imgRes = (await cloudinary.api.resource(slipPublicId, {
      resource_type: "image",
      type: "authenticated",
    })) as { format?: unknown };
    return {
      publicId: slipPublicId,
      resourceType: "image",
      format: typeof imgRes?.format === "string" ? imgRes.format.toLowerCase() : "",
    };
  } catch (imgErr) {
    const code = getCloudinaryHttpCode(imgErr);
    if (code !== null && code !== 404) {
      throw imgErr;
    }
  }

  for (const candidateId of [slipPublicId, `${slipPublicId}.pdf`]) {
    try {
      const rawRes = (await cloudinary.api.resource(candidateId, {
        resource_type: "raw",
        type: "authenticated",
      })) as { format?: unknown };
      const detectedFormat =
        typeof rawRes?.format === "string" && rawRes.format
          ? rawRes.format.toLowerCase()
          : candidateId.endsWith(".pdf")
          ? "pdf"
          : "";
      return {
        publicId: candidateId,
        resourceType: "raw",
        format: detectedFormat,
      };
    } catch (rawErr) {
      const code = getCloudinaryHttpCode(rawErr);
      if (code !== null && code !== 404) {
        throw rawErr;
      }
    }
  }

  return null;
}

export async function POST(request: Request) {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!projectId || !cloudName || !apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "Server configuration is incomplete." },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return NextResponse.json(
      { error: "Missing authorization token." },
      { status: 401 }
    );
  }

  let adminUid = "admin";
  try {
    const { payload } = await jwtVerify(match[1], JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });

    if (payload.admin !== true) {
      return NextResponse.json(
        { error: "Admin access required." },
        { status: 403 }
      );
    }
    if (typeof payload.sub === "string" && payload.sub) {
      adminUid = payload.sub;
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid or expired authorization token." },
      { status: 401 }
    );
  }

  const rate = await checkRateLimitAsync(
    `admin:slips:url:${adminUid}`,
    30,
    60 * 1000
  );
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many slip requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSec) } }
    );
  }

  let body: { slipPublicId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (
    typeof body.slipPublicId !== "string" ||
    body.slipPublicId.length > 512 ||
    !SLIP_PUBLIC_ID_RE.test(body.slipPublicId)
  ) {
    return NextResponse.json(
      { error: "Invalid slipPublicId." },
      { status: 400 }
    );
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
  });

  let asset: ResolvedSlipAsset | null;
  try {
    asset = await resolveSlipAsset(body.slipPublicId);
  } catch {
    return NextResponse.json(
      { error: "Could not inspect payment slip asset." },
      { status: 502 }
    );
  }

  if (!asset) {
    return NextResponse.json(
      { error: "Payment slip not found." },
      { status: 404 }
    );
  }

  const expiresAt = Math.floor(Date.now() / 1000) + URL_TTL_SECONDS;
  const downloadFormat = asset.resourceType === "raw" ? "" : asset.format;
  const url = cloudinary.utils.private_download_url(
    asset.publicId,
    downloadFormat,
    {
      resource_type: asset.resourceType,
      type: "authenticated",
      expires_at: expiresAt,
    }
  );

  return NextResponse.json({
    url,
    expiresAt,
    format: asset.format,
    resourceType: asset.resourceType,
  });
}
