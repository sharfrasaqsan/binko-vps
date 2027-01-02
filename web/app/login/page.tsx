"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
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
  MAX_FAILED_ATTEMPTS,
  verifyHumanToken,
} from "@/lib/botGuard";

function getAuthErrorMessage(err: unknown): string {
  if (err instanceof FirebaseError) {
    switch (err.code) {
      case "auth/invalid-credential":
      case "auth/wrong-password":
      case "auth/user-not-found":
        return "Invalid email or password.";
      case "auth/invalid-email":
        return "Please enter a valid email address.";
      case "auth/user-disabled":
        return "This account has been disabled.";
      case "auth/too-many-requests":
        return "Too many attempts. Please wait a moment and try again.";
      case "auth/popup-closed-by-user":
        return "Google sign-in was cancelled.";
      case "auth/popup-blocked":
        return "Popup was blocked by your browser. Please allow popups and try again.";
      case "auth/account-exists-with-different-credential":
        return "An account already exists with this email using password sign-in.";
      default:
        return "Sign-in failed. Please try again.";
    }
  }
  return "Something went wrong. Please try again.";
}

export default function LoginPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [checkingAuth, setCheckingAuth] = useState(configured);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [honeypot, setHoneypot] = useState("");
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  function resetTurnstile() {
    setTurnstileToken(null);
    setTurnstileResetKey((k) => k + 1);
  }

  useEffect(() => {
    if (cooldownLeft <= 0) return;
    const id = setTimeout(() => setCooldownLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldownLeft]);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (user) {
        try {
          const token = await user.getIdTokenResult();
          router.replace(token.claims.admin === true ? "/admin" : "/");
        } catch {
          router.replace("/");
        }
      } else {
        setCheckingAuth(false);
      }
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

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (honeypot) {
      setError("Sign-in blocked.");
      return;
    }
    if (cooldownLeft > 0) {
      setError(`Please wait ${cooldownLeft}s before trying again.`);
      return;
    }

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
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setFailedAttempts(0);
      router.replace("/");
    } catch (err) {
      resetTurnstile();
      recordFailure(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError(null);
    setNotice(null);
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
      router.replace(token.claims.admin === true ? "/admin" : "/");
    } catch (err) {
      setError(getAuthErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Enter your email address to receive a reset link.");
      return;
    }

    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      await sendPasswordResetEmail(auth, trimmedEmail);
      setNotice("Password reset email sent. Check your inbox.");
    } catch (err) {
      if (
        err instanceof FirebaseError &&
        err.code === "auth/invalid-email"
      ) {
        setError("Please enter a valid email address.");
      } else if (
        err instanceof FirebaseError &&
        err.code === "auth/too-many-requests"
      ) {
        setError("Too many requests. Please wait a moment and try again.");
      } else {
        setNotice(
          "If an account exists for that email, a reset link has been sent."
        );
      }
    } finally {
      setSubmitting(false);
    }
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

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-background px-4 py-8">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-7">
        <div className="mb-6">
          <BinkoLogo showWordmark size="md" />
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-foreground">
            {resetMode ? "Reset password" : "Welcome back"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {resetMode
              ? "Enter your email to receive a reset link"
              : "Sign in to check your data usage and connection"}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 border-l-2 border-danger bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger-text"
          >
            {error}
          </div>
        )}

        {notice && (
          <div
            role="status"
            className="mb-4 border-l-2 border-teal bg-teal-soft/60 px-3.5 py-2.5 text-sm text-teal-text"
          >
            {notice}
          </div>
        )}

        <form
          onSubmit={resetMode ? handleResetPassword : handleSignIn}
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

          {!resetMode && (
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
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="mt-1.5 block w-full rounded-xl border border-border bg-surface-subtle px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/60 focus:border-brand focus:outline-none"
              />
            </div>
          )}

          {!resetMode && (
            <TurnstileWidget
              onToken={setTurnstileToken}
              resetKey={turnstileResetKey}
            />
          )}

          <button
            type="submit"
            disabled={submitting || cooldownLeft > 0}
            className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
          >
            {cooldownLeft > 0
              ? `Wait ${cooldownLeft}s`
              : submitting
              ? resetMode
                ? "Sending..."
                : "Signing in..."
              : resetMode
              ? "Send reset email"
              : "Sign in"}
          </button>
        </form>

        {!resetMode && (
          <div className="mt-4 space-y-3">
            <div className="relative flex items-center justify-center">
              <span className="h-px w-full bg-border" aria-hidden="true" />
              <span className="bg-surface px-2.5 text-[11px] uppercase tracking-wider text-muted">
                or
              </span>
              <span className="h-px w-full bg-border" aria-hidden="true" />
            </div>
            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              disabled={submitting}
            />
          </div>
        )}

        <div className="mt-5 flex flex-col items-center gap-2.5 border-t border-border pt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setResetMode((prev) => !prev);
              setError(null);
              setNotice(null);
            }}
            className="text-xs font-medium text-muted transition-colors hover:text-foreground"
          >
            {resetMode ? "Back to sign in" : "Forgot password?"}
          </button>
          <p className="text-xs text-muted">
            Invited to Binko?{" "}
            <Link
              href="/signup"
              className="font-medium text-brand-text hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
