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

  const expiresAt = Math.floor(Date.now() / 1000) + URL_TTL_SECONDS;
  const url = cloudinary.utils.private_download_url(body.slipPublicId, "", {
    resource_type: "image",
    type: "authenticated",
    expires_at: expiresAt,
  });

  return NextResponse.json({ url, expiresAt });
}
