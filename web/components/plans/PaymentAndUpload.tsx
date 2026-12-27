"use client";

import { useRef, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import {
  computeOrderTotal,
  formatPlanCopy,
  type OrderDoc,
  type PlanDoc,
} from "@/components/plans/types";

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);
const MAX_FILE_BYTES = 5 * 1024 * 1024;

const BANK_DETAILS = {
  bankName: process.env.NEXT_PUBLIC_BANK_NAME?.trim() ?? "",
  accountName: process.env.NEXT_PUBLIC_BANK_ACCOUNT_NAME?.trim() ?? "",
  accountNumber: process.env.NEXT_PUBLIC_BANK_ACCOUNT_NUMBER?.trim() ?? "",
  branch: process.env.NEXT_PUBLIC_BANK_BRANCH?.trim() ?? "",
};

interface PaymentAndUploadProps {
  user: User;
  selectedPlan: PlanDoc | null;
  selectedIspPackage: string;
  paymentReference: string;
  months: 1 | 2 | 3;
  devices: 1 | 2;
  order: OrderDoc | null;
  hasOpenOrder: boolean;
}

export function PaymentAndUpload({
  user,
  selectedPlan,
  selectedIspPackage,
  paymentReference,
  months,
  devices,
  order,
  hasOpenOrder,
}: PaymentAndUploadProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [copiedAcc, setCopiedAcc] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);

  const selectedPrice = computeOrderTotal(selectedPlan, months, devices);
  const hasBankDetails = Boolean(
    BANK_DETAILS.bankName ||
      BANK_DETAILS.accountName ||
      BANK_DETAILS.accountNumber
  );

  async function handleCopyAccount() {
    if (!BANK_DETAILS.accountNumber) return;
    try {
      await navigator.clipboard.writeText(BANK_DETAILS.accountNumber);
      setCopiedAcc(true);
      setTimeout(() => setCopiedAcc(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleCopyReference() {
    if (!paymentReference) return;
    try {
      await navigator.clipboard.writeText(paymentReference);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleSubmitOrder(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!user.emailVerified) {
      setSubmitError("Please verify your email before placing an order.");
      return;
    }
    if (!selectedPlan) {
      setSubmitError("Please select a plan.");
      return;
    }
    if (!selectedIspPackage) {
      setSubmitError("Please select an ISP package.");
      return;
    }
    if (!paymentReference) {
      setSubmitError("Payment reference code is not ready yet. Please try again.");
      return;
    }
    if (
      order !== null &&
      order.status !== "completed" &&
      order.status !== "rejected"
    ) {
      setSubmitError("You already have an open order.");
      return;
    }
    if (!file) {
      setSubmitError(
        "Please choose your bank transfer slip (JPG, PNG, or PDF)."
      );
      return;
    }
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setSubmitError("Only JPG, PNG, or PDF files are allowed.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      setSubmitError("File must be 5 MB or smaller.");
      return;
    }

    setSubmitting(true);
    try {
      const idToken = await user.getIdToken(true);
      const signRes = await fetch("/api/slips/sign", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          contentType: file.type,
          size: file.size,
        }),
      });

      const signData = (await signRes.json()) as {
        error?: string;
        cloudName?: string;
        apiKey?: string;
        timestamp?: number;
        signature?: string;
        publicId?: string;
        type?: string;
      };

      if (
        !signRes.ok ||
        !signData.cloudName ||
        !signData.apiKey ||
        !signData.timestamp ||
        !signData.signature ||
        !signData.publicId ||
        !signData.type
      ) {
        throw new Error(signData.error || "Could not prepare slip upload.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("api_key", signData.apiKey);
      formData.append("timestamp", String(signData.timestamp));
      formData.append("signature", signData.signature);
      formData.append("public_id", signData.publicId);
      formData.append("type", signData.type);

      const uploadRes = await fetch(
        `https://api.cloudinary.com/v1_1/${signData.cloudName}/auto/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      if (!uploadRes.ok) {
        throw new Error("Slip upload failed. Please try again.");
      }

      const db = getFirebaseDb();
      await setDoc(doc(db, "orders", user.uid), {
        uid: user.uid,
        planId: selectedPlan.id,
        ispPackage: selectedIspPackage,
        months,
        devices,
        paymentReference,
        slipPublicId: signData.publicId,
        status: "pending",
        createdAt: serverTimestamp(),
      });

      setFile(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setSubmitSuccess("Order submitted! We will review your slip shortly.");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not submit order."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Step 4: Pay */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
            4
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Pay by bank transfer
          </h2>
        </div>

        {selectedPlan && (
          <div className="mt-4 rounded-xl bg-surface-subtle p-3.5 text-sm">
            <div className="flex items-start justify-between gap-3">
              <span className="text-muted">ISP Package</span>
              <span className="text-right font-medium text-foreground">
                {selectedIspPackage}
              </span>
            </div>
            <div className="mt-2 flex items-start justify-between gap-3">
              <span className="text-muted">Plan</span>
              <div className="text-right">
                <p className="font-medium text-foreground">
                  {formatPlanCopy(selectedPlan.gb, months).headline} ·{" "}
                  {devices === 2 ? "2 connections" : "1 connection (IP)"}
                </p>
                {formatPlanCopy(selectedPlan.gb, months).subline && (
                  <p className="text-xs text-muted">
                    {formatPlanCopy(selectedPlan.gb, months).subline}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
              <span className="text-muted">Total to transfer</span>
              <span className="text-base font-bold tabular-nums text-foreground">
                {typeof selectedPrice === "number"
                  ? `Rs ${selectedPrice}`
                  : "—"}
              </span>
            </div>
          </div>
        )}

        {/* Payment Reference Code */}
        <div className="mt-4 rounded-xl border border-brand/30 bg-brand-soft/30 p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                Payment reference code
              </p>
              <p className="mt-0.5 font-mono text-base font-bold tracking-wide text-foreground select-all">
                {paymentReference || "—"}
              </p>
            </div>
            <button
              type="button"
              disabled={!paymentReference}
              onClick={handleCopyReference}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-subtle disabled:opacity-50"
            >
              {copiedRef ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">
            Put <strong className="text-foreground">only</strong> this code in
            your bank transfer remark/reference. Do not write Binko, VPN, or
            VPS.
          </p>
        </div>

        {hasBankDetails ? (
          <dl className="mt-4 space-y-2 text-sm">
            {BANK_DETAILS.bankName && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Bank</dt>
                <dd className="font-medium text-foreground">
                  {BANK_DETAILS.bankName}
                </dd>
              </div>
            )}
            {BANK_DETAILS.accountName && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Account name</dt>
                <dd className="font-medium text-foreground">
                  {BANK_DETAILS.accountName}
                </dd>
              </div>
            )}
            {BANK_DETAILS.accountNumber && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-muted">Account number</dt>
                <dd className="flex items-center gap-2">
                  <span className="font-mono font-medium text-foreground select-all">
                    {BANK_DETAILS.accountNumber}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    className="rounded-md border border-border px-2 py-0.5 text-xs font-medium text-foreground hover:bg-surface-subtle"
                  >
                    {copiedAcc ? "Copied" : "Copy"}
                  </button>
                </dd>
              </div>
            )}
            {BANK_DETAILS.branch && (
              <div className="flex justify-between gap-4">
                <dt className="text-muted">Branch</dt>
                <dd className="font-medium text-foreground">
                  {BANK_DETAILS.branch}
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="mt-3 text-xs text-amber-text">
            Bank details are not configured yet.
          </p>
        )}
      </section>

      {/* Step 5: Upload */}
      {!hasOpenOrder && user.emailVerified && (
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand text-[11px] font-semibold text-white">
              5
            </span>
            <h2 className="text-sm font-semibold text-foreground">
              Upload payment slip
            </h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            JPG, PNG, or PDF · max 5 MB
          </p>

          {submitError && (
            <div
              role="alert"
              className="mt-3 rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm text-danger-text"
            >
              {submitError}
            </div>
          )}

          {submitSuccess && (
            <div
              role="status"
              className="mt-3 rounded-xl bg-teal-soft px-3.5 py-2.5 text-sm text-teal-text"
            >
              {submitSuccess}
            </div>
          )}

          <form onSubmit={handleSubmitOrder} className="mt-4 space-y-4">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              onChange={(e) => {
                setSubmitError(null);
                setSubmitSuccess(null);
                setFile(e.target.files?.[0] ?? null);
              }}
              className="block w-full text-xs text-muted file:mr-3 file:rounded-xl file:border file:border-border file:bg-surface-subtle file:px-3.5 file:py-2 file:text-xs file:font-medium file:text-foreground hover:file:bg-surface"
            />

            <button
              type="submit"
              disabled={submitting || !selectedPlan}
              className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting
                ? "Uploading & submitting..."
                : "Upload slip & submit order"}
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
