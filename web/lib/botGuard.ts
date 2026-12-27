const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "yopmail.com",
  "guerrillamail.com",
  "guerrillamail.net",
  "10minutemail.com",
  "temp-mail.org",
  "tempmail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "dispostable.com",
  "fakeinbox.com",
]);

export const MAX_FAILED_ATTEMPTS = 5;
export const COOLDOWN_SECONDS = 30;
export const MIN_SIGNUP_FILL_MS = 1500;

export function isDisposableEmail(email: string): boolean {
  const domain = email.trim().toLowerCase().split("@")[1];
  if (!domain) return false;
  return DISPOSABLE_DOMAINS.has(domain);
}

export async function verifyHumanToken(
  token: string | null
): Promise<string | null> {
  try {
    const res = await fetch("/api/auth/verify-human", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: token ?? "" }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || data.ok !== true) {
      return data.error || "Please complete the human verification check.";
    }
    return null;
  } catch {
    return "Could not verify human check. Please try again.";
  }
}
