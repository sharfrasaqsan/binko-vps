"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";
import { getFirebaseAuth, hasFirebaseConfig } from "@/lib/firebase";
import { BinkoLogo } from "@/components/BinkoLogo";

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
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (nextUser?.emailVerified) {
        router.replace("/plans");
        return;
      }
      setUser(nextUser);
      setCheckingAuth(false);
    });
    return () => unsubscribe();
  }, [configured, router]);

  async function handleSignUp(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Please enter your name.");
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

    setSubmitting(true);
    try {
      const auth = getFirebaseAuth();
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );
      await updateProfile(cred.user, { displayName: trimmedName });
      await sendEmailVerification(cred.user);
      setUser(cred.user);
      setNotice("Verification email sent. Please check your inbox.");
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
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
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
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-border border-t-brand" />
      </main>
    );
  }

  if (user && !user.emailVerified) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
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
      <div className="w-full max-w-sm rounded-3xl border border-border bg-surface p-7 shadow-sm">
        <div className="mb-6">
          <BinkoLogo showWordmark size="md" />
          <h1 className="mt-4 text-xl font-semibold tracking-tight text-foreground">
            Create account
          </h1>
          <p className="mt-1 text-sm text-muted">
            Sign up to choose your Binko plan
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

        <form onSubmit={handleSignUp} className="space-y-4">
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
            <input
              id="password"
              type="password"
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
            <input
              id="confirm-password"
              type="password"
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
            disabled={submitting}
            className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Creating account..." : "Create account"}
          </button>
        </form>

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
