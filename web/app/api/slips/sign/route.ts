import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { checkRateLimitAsync, getClientIp } from "@/lib/rateLimit";

const JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"
  )
);

const CONTENT_TYPE_ALLOWED_FORMATS: Record<string, string> = {
  "image/jpeg": "jpg,jpeg",
  "image/png": "png",
  "application/pdf": "pdf",
};
const MAX_FILE_BYTES = 5 * 1024 * 1024;

function signCloudinaryParams(
  params: Record<string, string>,
  apiSecret: string
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1").update(`${sorted}${apiSecret}`).digest("hex");
}

export async function POST(request: Request) {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!projectId || !cloudName || !apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "Server upload configuration is incomplete." },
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

  let uid: string;
  try {
    const { payload } = await jwtVerify(match[1], JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });

    if (typeof payload.sub !== "string" || !payload.sub) {
      return NextResponse.json(
        { error: "Invalid token subject." },
        { status: 401 }
      );
    }
    if (payload.email_verified !== true) {
      return NextResponse.json(
        { error: "Please verify your email before uploading a slip." },
        { status: 403 }
      );
    }
    uid = payload.sub;
  } catch {
    return NextResponse.json(
      { error: "Invalid or expired authorization token." },
      { status: 401 }
    );
  }

  const [userLimit, ipLimit] = await Promise.all([
    checkRateLimitAsync(`slips:sign:uid:${uid}`, 10, 10 * 60 * 1000),
    checkRateLimitAsync(
      `slips:sign:ip:${getClientIp(request)}`,
      20,
      10 * 60 * 1000
    ),
  ]);
  if (!userLimit.allowed || !ipLimit.allowed) {
    const retryAfter = Math.max(userLimit.retryAfterSec, ipLimit.retryAfterSec);
    return NextResponse.json(
      { error: "Too many upload requests. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: { contentType?: unknown; size?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const allowedFormats =
    typeof body.contentType === "string"
      ? CONTENT_TYPE_ALLOWED_FORMATS[body.contentType]
      : undefined;

  if (!allowedFormats) {
    return NextResponse.json(
      { error: "Only JPG, PNG, or PDF files are allowed." },
      { status: 400 }
    );
  }

  if (
    typeof body.size !== "number" ||
    !Number.isFinite(body.size) ||
    body.size <= 0 ||
    body.size > MAX_FILE_BYTES
  ) {
    return NextResponse.json(
      { error: "File size must be between 1 byte and 5 MB." },
      { status: 400 }
    );
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `slips/${uid}/${randomUUID()}`;
  const type = "authenticated";

  const signature = signCloudinaryParams(
    {
      allowed_formats: allowedFormats,
      public_id: publicId,
      timestamp: String(timestamp),
      type,
    },
    apiSecret
  );

  return NextResponse.json({
    cloudName,
    apiKey,
    timestamp,
    signature,
    publicId,
    type,
    allowedFormats,
  });
}
