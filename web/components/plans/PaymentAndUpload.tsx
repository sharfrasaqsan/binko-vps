"use client";

import { useRef, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import { collection, doc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import {
  computeOrderTotal,
  formatConnectionsLabel,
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

function resolveSlipMimeType(file: File): string | null {
  if (ALLOWED_MIME_TYPES.has(file.type)) {
    return file.type;
  }
  if (!file.type || file.type === "application/octet-stream") {
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
      return "image/jpeg";
    }
    if (lower.endsWith(".png")) {
      return "image/png";
    }
    if (lower.endsWith(".pdf")) {
      return "application/pdf";
    }
  }
  return null;
}

const BANK_DETAILS = {
  bankName: process.env.NEXT_PUBLIC_BANK_NAME?.trim() ?? "",
  accountName: process.env.NEXT_PUBLIC_BANK_ACCOUNT_NAME?.trim() ?? "",
  accountNumber: process.env.NEXT_PUBLIC_BANK_ACCOUNT_NUMBER?.trim() ?? "",
  branch: process.env.NEXT_PUBLIC_BANK_BRANCH?.trim() ?? "",
};

interface PaymentAndUploadProps {
  user: User;
  selectedPlan: PlanDoc | null;
  selectedInboundId?: number | null;
  selectedInboundName?: string | null;
  hasInbounds?: boolean;
  paymentReference: string;
  months: 1 | 2 | 3;
  devices: 1 | 2 | 3;
  targetClientId?: string | null;
  existingOrders?: OrderDoc[];
  maxConnectionsReached?: boolean;
  accountBlocked?: boolean;
  onOrderSubmitted?: () => void;
}

export function PaymentAndUpload({
  user,
  selectedPlan,
  selectedInboundId = null,
  selectedInboundName = null,
  hasInbounds = false,
  paymentReference,
  months,
  devices,
  targetClientId = null,
  existingOrders = [],
  maxConnectionsReached = false,
  accountBlocked = false,
  onOrderSubmitted,
}: PaymentAndUploadProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inFlightRef = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [confirmedDetails, setConfirmedDetails] = useState(false);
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
    if (inFlightRef.current || submitting) return;
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!user.emailVerified) {
      setSubmitError("Please verify your email before placing an order.");
      return;
    }
    if (accountBlocked) {
      setSubmitError(
        "Your account is currently restricted from placing orders. Please contact support."
      );
      return;
    }
    if (maxConnectionsReached && !targetClientId) {
      setSubmitError(
        "Maximum of 3 connections reached. Renew an existing connection or delete an expired one from your Dashboard."
      );
      return;
    }
    if (!selectedPlan) {
      setSubmitError("Please select a plan.");
      return;
    }
    if (!confirmedDetails) {
      setSubmitError(
        "Please confirm your order details and non-refundable policy before submitting."
      );
      return;
    }

    const openOrders = existingOrders.filter(
      (o) =>
        o.status === "pending" ||
        o.status === "approved" ||
        o.status === "processing"
    );
    if (targetClientId) {
      const dupRenewal = openOrders.some(
        (o) => o.targetClientId === targetClientId
      );
      if (dupRenewal) {
        setSubmitError(
          "You already have an open renewal order for this connection. Please wait for review."
        );
        return;
      }
    } else {
      const dupNew = openOrders.some(
        (o) =>
          !o.targetClientId &&
          o.planId === selectedPlan.id &&
          o.months === months &&
          (o.devices ?? 2) === devices &&
          (o.inboundId ?? null) === (selectedInboundId ?? null)
      );
      if (dupNew) {
        setSubmitError(
          "You already have a pending order with these exact details. Please wait for review."
        );
        return;
      }
    }

    const now = Date.now();
    const submittedTooRecently = existingOrders.some((o) => {
      const ms = o.createdAt?.toMillis?.() ?? 0;
      return ms > 0 && now - ms < 60_000;
    });
    if (submittedTooRecently) {
      setSubmitError(
        "An order was just submitted. Please wait 1 minute before placing another order."
      );
      return;
    }

    if (!paymentReference) {
      setSubmitError("Payment reference code is not ready yet. Please try again.");
      return;
    }
    if (!file) {
      setSubmitError(
        "Please choose your bank transfer slip (JPG, PNG, or PDF)."
      );
      return;
    }
    const resolvedMimeType = resolveSlipMimeType(file);
    if (!resolvedMimeType) {
      setSubmitError("Only JPG, PNG, or PDF files are allowed.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
      setSubmitError("File must be 5 MB or smaller.");
      return;
    }

    inFlightRef.current = true;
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
          contentType: resolvedMimeType,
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
        allowedFormats?: string;
      };

      if (
        !signRes.ok ||
        !signData.cloudName ||
        !signData.apiKey ||
        !signData.timestamp ||
        !signData.signature ||
        !signData.publicId ||
        !signData.type ||
        !signData.allowedFormats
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
      formData.append("allowed_formats", signData.allowedFormats);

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
      await setDoc(doc(collection(db, "orders")), {
        uid: user.uid,
        planId: selectedPlan.id,
        months,
        devices,
        paymentReference,
        slipPublicId: signData.publicId,
        status: "pending",
        createdAt: serverTimestamp(),
        ...(targetClientId ? { targetClientId } : {}),
        ...(typeof selectedInboundId === "number" && selectedInboundId > 0
          ? { inboundId: selectedInboundId }
          : {}),
      });

      setFile(null);
      setConfirmedDetails(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      onOrderSubmitted?.();
      setSubmitSuccess("Order submitted! We will review your slip shortly.");
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not submit order."
      );
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  }

  const payStep = hasInbounds ? "05" : "04";
  const uploadStep = hasInbounds ? "06" : "05";

  return (
    <aside className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6 lg:sticky lg:top-6">
      {/* Summary & Bank Transfer */}
      <div>
        <div className="flex items-baseline gap-2.5">
          <span className="text-xs font-semibold tabular-nums text-muted">
            {payStep}
          </span>
          <h2 className="text-sm font-semibold text-foreground">
            Pay by bank transfer
          </h2>
        </div>

        {selectedPlan && (
          <div className="mt-4 space-y-2 border-b border-border pb-4 text-sm">
            {selectedInboundName && (
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted">Server</span>
                <span className="font-medium text-foreground">
                  {selectedInboundName}
                </span>
              </div>
            )}
            <div className="flex items-start justify-between gap-3">
              <span className="text-muted">Plan</span>
              <div className="text-right">
                <p className="font-medium text-foreground">
                  {formatPlanCopy(selectedPlan.gb, months).headline} ·{" "}
                  {formatConnectionsLabel(devices)}
                </p>
                {formatPlanCopy(selectedPlan.gb, months).subline && (
                  <p className="text-xs text-muted">
                    {formatPlanCopy(selectedPlan.gb, months).subline}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-muted">Total to transfer</span>
              <span className="text-xl font-bold tabular-nums text-foreground">
                {typeof selectedPrice === "number"
                  ? `Rs ${selectedPrice}`
                  : "—"}
              </span>
            </div>
          </div>
        )}

        {/* Payment Reference Code */}
        <div className="mt-4 border-b border-border pb-4">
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
              className="rounded-lg border border-border bg-surface-subtle px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface disabled:opacity-50 motion-reduce:transition-none"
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
          <dl className="mt-4 space-y-2 border-b border-border pb-4 text-sm">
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
          <p className="mt-4 border-b border-border pb-4 text-xs text-amber-text">
            Bank details are not configured yet.
          </p>
        )}
      </div>

      {/* Upload */}
      {user.emailVerified && (
        <div className="mt-4">
          <div className="flex items-baseline gap-2.5">
            <span className="text-xs font-semibold tabular-nums text-muted">
              {uploadStep}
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
              className="mt-3 border-l-2 border-danger bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger-text"
            >
              {submitError}
            </div>
          )}

          {submitSuccess && (
            <div
              role="status"
              className="mt-3 border-l-2 border-teal bg-teal-soft/60 px-3.5 py-2.5 text-sm text-teal-text"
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

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber/40 bg-amber-soft/50 px-3.5 py-2.5 text-xs text-amber-text">
              <input
                type="checkbox"
                checked={confirmedDetails}
                onChange={(e) => setConfirmedDetails(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border accent-brand"
              />
              <span>
                <strong className="font-semibold">Non-refundable:</strong> I
                confirm the server, plan, duration, and transfer amount are
                correct. Payments are non-refundable once approved.
              </span>
            </label>

            <button
              type="submit"
              disabled={
                submitting ||
                !selectedPlan ||
                !confirmedDetails ||
                accountBlocked ||
                (maxConnectionsReached && !targetClientId)
              }
              className="w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none"
            >
              {accountBlocked
                ? "Account restricted"
                : maxConnectionsReached && !targetClientId
                ? "Connection limit reached (3 / 3)"
                : submitting
                ? "Uploading & submitting..."
                : "Upload slip & submit order"}
            </button>
          </form>
        </div>
      )}
    </aside>
  );
}
