"use client";

import { useState, type FormEvent } from "react";
import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
  type User,
} from "firebase/auth";
import { FirebaseError } from "firebase/app";

interface ChangePasswordCardProps {
  user: User;
}

export function ChangePasswordCard({ user }: ChangePasswordCardProps) {
  const [open, setOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [needsReauth, setNeedsReauth] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function resetForm() {
    setNewPassword("");
    setConfirmPassword("");
    setCurrentPassword("");
    setNeedsReauth(false);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      if (needsReauth) {
        if (!user.email) {
          setError("Cannot re-authenticate without an account email.");
          return;
        }
        const credential = EmailAuthProvider.credential(
          user.email,
          currentPassword
        );
        await reauthenticateWithCredential(user, credential);
      }

      await updatePassword(user, newPassword);
      setSuccess("Password updated.");
      resetForm();
    } catch (err) {
      if (err instanceof FirebaseError) {
        switch (err.code) {
          case "auth/requires-recent-login":
            setNeedsReauth(true);
            setError(
              "For your security, please enter your current password to confirm this change."
            );
            break;
          case "auth/invalid-credential":
          case "auth/wrong-password":
            setError("Current password is incorrect.");
            break;
          case "auth/weak-password":
            setError("Password is too weak. Use at least 6 characters.");
            break;
          case "auth/too-many-requests":
            setError("Too many attempts. Please wait a moment and try again.");
            break;
          default:
            setError("Failed to update password. Please try again.");
        }
      } else {
        setError("Failed to update password. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">
            Account security
          </h2>
          <p className="truncate text-xs text-muted">{user.email}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((prev) => !prev);
            setError(null);
            setSuccess(null);
          }}
          className="shrink-0 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-subtle"
        >
          {open ? "Close" : "Change password"}
        </button>
      </div>

      {success && (
        <div
          role="status"
          className="mt-4 rounded-xl bg-teal-soft px-3.5 py-2.5 text-sm text-teal-text"
        >
          {success}
        </div>
      )}

      {open && (
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          {error && (
            <div
              role="alert"
              className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger-text"
            >
              {error}
            </div>
          )}

          {needsReauth && (
            <div>
              <label
                htmlFor="current-password"
                className="block text-xs font-medium text-muted"
              >
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1 block w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="new-password"
              className="block text-xs font-medium text-muted"
            >
              New password
            </label>
            <input
              id="new-password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="confirm-password"
              className="block text-xs font-medium text-muted"
            >
              Confirm new password
            </label>
            <input
              id="confirm-password"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-sm text-foreground focus:border-brand focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? "Updating..."
              : needsReauth
              ? "Confirm & update password"
              : "Update password"}
          </button>
        </form>
      )}
    </section>
  );
}
