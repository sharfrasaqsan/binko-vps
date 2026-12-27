import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  let body: { token?: unknown };
  try {
    body = (await request.json()) as { token?: unknown };
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }

  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token) {
    return NextResponse.json(
      { ok: false, error: "Please complete the human verification check." },
      { status: 400 }
    );
  }

  try {
    const form = new URLSearchParams();
    form.set("secret", secret);
    form.set("response", token);

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      }
    );
    const data = (await res.json()) as { success?: boolean };
    if (!res.ok || data.success !== true) {
      return NextResponse.json(
        { ok: false, error: "Human verification failed. Please try again." },
        { status: 403 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not verify human check." },
      { status: 502 }
    );
  }
}
