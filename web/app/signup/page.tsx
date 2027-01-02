"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb, hasFirebaseConfig } from "@/lib/firebase";
import { BinkoLogo } from "@/components/BinkoLogo";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { PasswordInput } from "@/components/PasswordInput";
import {
  hasTurnstileEnabled,
  TurnstileWidget,
} from "@/components/TurnstileWidget";
import {
  COOLDOWN_SECONDS,
  isDisposableEmail,
  MAX_FAILED_ATTEMPTS,
  MIN_SIGNUP_FILL_MS,
  verifyHumanToken,
} from "@/lib/botGuard";

function getSignUpErrorMessage(err: unknown): string {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/email-already-in-use":
        return "An account with this email already exists.";
      case "auth/invalid-email":
        return "Please enter a valid email address.";
      case "auth/weak-password":
        return "Password is too weak. Use at least 6 characters.";
      case "auth/too-many-requests":
        return "Too many attempts. Please wait a moment and try again.";
      case "auth/popup-closed-by-user":
        return "Google sign-up was cancelled.";
      case "auth/popup-blocked":
        return "Popup was blocked by your browser. Please allow popups and try again.";
      case "auth/account-exists-with-different-credential":
        return "An account already exists with this email using password sign-in.";
      default:
        return "Sign-up failed. Please try again.";
    }
  }
  return "Something went wrong. Please try again.";
}

export default function SignUpPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [checkingAuth, setCheckingAuth] = useState(configured);
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [step, setStep] = useState<"details" | "terms">("details");
  const [pendingMethod, setPendingMethod] = useState<"email" | "google">("email");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const mountTimeRef = useRef(0);

  function resetTurnstile() {
    setTurnstileToken(null);
    setTurnstileResetKey((k) => k + 1);
  }

  useEffect(() => {
    mountTimeRef.current = Date.now();
  }, []);

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const id = setTimeout(() => setCooldownLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldownLeft]);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (nextUser?.emailVerified) {
        try {
          const token = await nextUser.getIdTokenResult();
          router.replace(token.claims.admin === true ? "/admin" : "/plans");
        } catch {
          router.replace("/plans");
        }
        return;
      }
      setUser(nextUser);
      setCheckingAuth(false);
    });
    return () => unsubscribe();
  }, [configured, router]);

  function recordFailure(message: string) {
    const nextCount = failedAttempts + 1;
    setFailedAttempts(nextCount);
    if (nextCount >= MAX_FAILED_ATTEMPTS) {
      setCooldownLeft(COOLDOWN_SECONDS);
      setFailedAttempts(0);
      setError(
        `Too many failed attempts. Please wait ${COOLDOWN_SECONDS}s before trying again.`
      );
    } else {
      setError(message);
    }
  }

  function handleContinueToTerms(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (honeypot) {
      setError("Sign-up blocked.");
      return;
    }
    if (cooldownLeft > 0) {
      setError(`Please wait ${cooldownLeft}s before trying again.`);
      return;
    }
    if (
      mountTimeRef.current > 0 &&
      Date.now() - mountTimeRef.current < MIN_SIGNUP_FILL_MS
    ) {
      setError("Please take a moment to review the form and try again.");
      return;
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter your name.");
      return;
    }
    if (isDisposableEmail(email)) {
      setError("Temporary or disposable email addresses are not allowed.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setPendingMethod("email");
    setAcceptedTerms(false);
    setStep("terms");
  }

  function handleGoogleContinueToTerms() {
    setError(null);
    setNotice(null);
    setPendingMethod("google");
    setAcceptedTerms(false);
    setStep("terms");
  }

  async function handleAcceptAndCreate() {
    if (!acceptedTerms) {
      setError("Please accept the Terms of Service and Privacy Policy.");
      return;
    }
    if (pendingMethod === "google") {
      await handleGoogleSignUp();
      return;
    }

    setError(null);
    setNotice(null);
    const trimmedName = name.trim();

    setSubmitting(true);
    try {
      if (hasTurnstileEnabled) {
        const humanErr = await verifyHumanToken(turnstileToken);
        if (humanErr) {
          resetTurnstile();
          setError(humanErr);
          return;
        }
      }
      const auth = getFirebaseAuth();
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      await updateProfile(cred.user, { displayName: trimmedName });
      try {
        const db = getFirebaseDb();
        await setDoc(doc(db, "users", cred.user.uid), {
          name: trimmedName.slice(0, 120),
          phone: "",
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking: profile doc can still be saved later
      }
      await sendEmailVerification(cred.user);
      setFailedAttempts(0);
      setUser(cred.user);
      setNotice("Verification email sent. Please check your inbox.");
    } catch (err) {
      resetTurnstile();
      recordFailure(getSignUpErrorMessage(err));
      setStep("details");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignUp() {
    setError(null);
    setNotice(null);
    if (!acceptedTerms) {
      setError("Please accept the Terms of Service and Privacy Policy.");
      return;
    }
    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      try {
        const db = getFirebaseDb();
        const userRef = doc(db, "users", cred.user.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const fallbackName = (
            cred.user.displayName ||
            cred.user.email?.split("@")[0] ||
            "Client"
          ).slice(0, 120);
          await setDoc(userRef, {
            name: fallbackName,
            phone: "",
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking
      }
      const token = await cred.user.getIdTokenResult();
      router.replace(token.claims.admin === true ? "/admin" : "/plans");
    } catch (err) {
      setError(getSignUpErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    if (!user) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      await sendEmailVerification(user);
      setNotice("Verification email sent again. Please check your inbox.");
    } catch (err) {
      if (
        err instanceof FirebaseError &&
        err.code === "auth/too-many-requests"
      ) {
        setError("Too many requests. Please wait a moment before resending.");
      } else {
        setError("Could not resend verification email. Please try again.");
      }
    } finally {
      setResending(false);
    }
  }

  async function handleCheckVerified() {
    const auth = getFirebaseAuth();
    const current = auth.currentUser;
    if (!current) return;
    setError(null);
    setNotice(null);
    setCheckingVerification(true);
    try {
      await current.reload();
      if (auth.currentUser?.emailVerified) {
        await auth.currentUser.getIdToken(true);
        router.replace("/plans");
      } else {
        setNotice(
          "Your email is not verified yet. Click the link in your inbox, then check again."
        );
      }
    } catch {
      setError("Could not check verification status. Please try again.");
    } finally {
      setCheckingVerification(false);
    }
  }

  async function handleSignOut() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    setUser(null);
    setError(null);
    setNotice(null);
  }

  if (!configured) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 text-sm text-amber-text shadow-sm">
          Firebase client configuration is missing. Set the{" "}
          <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> variables in{" "}
          <code className="font-mono">.env.local</code>.
        </div>
      </main>
    );
  }

  if (checkingAuth) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background px-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-brand" />
      </main>
    );
  }

  if (user && !user.emailVerified) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-6">
        <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-7 shadow-sm">
          <BinkoLogo showWordmark size="md" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">
            Verify your email
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            We sent a verification link to{" "}
            <span className="font-medium text-foreground">{user.email}</span>.
            Verify your email before choosing a plan.
          </p>

          {error && (
            <div
              role="alert"
              className="mt-4 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger-text"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mt-4 rounded-xl bg-teal-soft px-3.5 py-2.5 text-sm text-teal-text"
            >
              {notice}
            </div>
          )}

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              onClick={handleCheckVerified}
              disabled={checkingVerification}
              className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {checkingVerification ? "Checking..." : "I've verified my email"}
            </button>

            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-60"
            >
              {resending ? "Sending..." : "Resend verification email"}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full pt-1 text-center text-xs font-medium text-muted hover:text-foreground"
            >
              Use a different email
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div
        className={`w-full rounded-3xl border border-border bg-surface p-7 shadow-sm ${
          step === "terms" ? "max-w-lg" : "max-w-sm"
        }`}
      >
        <div className="mb-6">
          <div className="flex items-center justify-between gap-2">
            <BinkoLogo showWordmark size="md" />
            <span className="rounded-full border border-border bg-surface-subtle px-2.5 py-0.5 text-[11px] font-medium text-muted">
              Step {step === "details" ? "1" : "2"} of 2
            </span>
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">
            {step === "details"
              ? "Create account"
              : "Accept Terms & Conditions"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {step === "details"
              ? "Sign up to choose your Binko plan"
              : "Please review and accept our terms before creating your account."}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger-text"
          >
            {error}
          </div>
        )}

        {step === "terms" ? (
          <div className="space-y-4">
            <div className="max-h-72 space-y-3 overflow-y-auto rounded-2xl border border-border bg-surface-subtle/60 p-4 text-xs leading-relaxed text-muted">
              <section className="space-y-1">
                <h2 className="font-semibold text-foreground">
                  1. Private Invited Service
                </h2>
                <p>
                  Binko is a private service for invited and referred users. You
                  are responsible for keeping your account credentials and
                  personal connection link private.
                </p>
              </section>

              <section className="space-y-1">
                <h2 className="font-semibold text-foreground">
                  2. Plans, Servers, Resets &amp; Connections
                </h2>
                <p>
                  Data allowances reset every 30 days during an active plan, and
                  unused data expires at each reset. Existing connections keep
                  their selected server, plan, and simultaneous connection limit
                  (1, 2 by default, or 3 depending on the order) until expiry;
                  separate new connections can be ordered independently at any
                  time. P2P / Torrent traffic is restricted.
                </p>
              </section>

              <section className="space-y-1">
                <h2 className="font-semibold text-foreground">
                  3. Payments &amp; Non-Refundable Policy
                </h2>
                <p>
                  Bank transfer orders are verified manually after slip upload,
                  and in-person cash payments may be recorded by an admin. All
                  approved orders are non-refundable.
                </p>
              </section>

              <section className="space-y-1">
                <h2 className="font-semibold text-foreground">
                  4. Privacy &amp; Data Usage
                </h2>
                <p>
                  We store only your account details, order records and payment
                  slips, support tickets, active connected IP counts, and
                  aggregate byte-count usage needed to operate your plan.
                </p>
              </section>

              <p className="pt-1 text-[11px]">
                Read full{" "}
                <Link
                  href="/terms"
                  target="_blank"
                  className="font-medium text-brand-text hover:underline"
                >
                  Terms of Service
                </Link>{" "}
                and{" "}
                <Link
                  href="/privacy"
                  target="_blank"
                  className="font-medium text-brand-text hover:underline"
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-subtle/40 px-3.5 py-3 text-xs text-foreground">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border accent-brand"
              />
              <span>
                I have read and accept the{" "}
                <span className="font-semibold">Terms of Service</span> and{" "}
                <span className="font-semibold">Privacy Policy</span>.
              </span>
            </label>

            {pendingMethod === "email" && (
              <TurnstileWidget
                onToken={setTurnstileToken}
                resetKey={turnstileResetKey}
              />
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setError(null);
                  resetTurnstile();
                  setStep("details");
                }}
                className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-subtle disabled:opacity-60"
              >
                ← Back
              </button>
              <button
                type="button"
                disabled={submitting || !acceptedTerms}
                onClick={handleAcceptAndCreate}
                className="flex-1 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting
                  ? pendingMethod === "google"
                    ? "Connecting Google..."
                    : "Creating account..."
                  : pendingMethod === "google"
                  ? "Accept & Continue with Google"
                  : "Accept & Create account"}
              </button>
            </div>
          </div>
        ) : (
          <>
            <form
              onSubmit={handleContinueToTerms}
              className="relative space-y-4"
            >
          <input
            type="text"
            name="website"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="pointer-events-none absolute -left-[9999px] h-0 w-0 opacity-0"
          />
          <div>
            <label
              htmlFor="name"
              className="block text-xs font-medium text-muted"
            >
              Name
            </label>
            <input
              id="name"
              type="text"
              required
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              className="mt-1.5 block w-full rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/60 focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className="block text-xs font-medium text-muted"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1.5 block w-full rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/60 focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs font-medium text-muted"
            >
              Password
            </label>
            <PasswordInput
              id="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1.5 block w-full rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/60 focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-medium text-muted"
            >
              Confirm password
            </label>
            <PasswordInput
              id="confirm-password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1.5 block w-full rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/60 focus:border-brand focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || cooldownLeft > 0}
            className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {cooldownLeft > 0
              ? `Wait ${cooldownLeft}s`
              : "Continue"}
          </button>
        </form>

        <div className="mt-4 space-y-3">
          <div className="relative flex items-center justify-center">
            <span className="h-px w-full bg-border" aria-hidden="true" />
            <span className="bg-surface px-2.5 text-[11px] uppercase tracking-wider text-muted">
              or
            </span>
            <span className="h-px w-full bg-border" aria-hidden="true" />
          </div>
          <GoogleSignInButton
            onClick={handleGoogleContinueToTerms}
            disabled={submitting}
            label="Sign up with Google"
          />
        </div>
          </>
        )}

        <p className="mt-5 border-t border-border pt-4 text-center text-xs text-muted">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-medium text-brand-text hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
