"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, type User } from "firebase/auth";
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type Timestamp,
} from "firebase/firestore";
import {
  getFirebaseAuth,
  getFirebaseDb,
  hasFirebaseConfig,
} from "@/lib/firebase";

interface PlanDoc {
  id: string;
  gb: number;
  prices: Record<string, number>;
  extraDevicePrice: number;
}

type OrderStatus =
  | "pending"
  | "approved"
  | "processing"
  | "completed"
  | "rejected"
  | "failed";

interface OrderDoc {
  uid?: string;
  planId?: string;
  months?: number;
  devices?: number;
  amount?: number;
  status?: OrderStatus;
  error?: string;
  createdAt?: Timestamp | null;
}

const DURATIONS = [1, 2, 3] as const;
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

function formatPlanCopy(gb: number, months: number): {
  headline: string;
  subline: string | null;
} {
  const totalDays = months * 30;
  if (gb === 0) {
    return {
      headline: "Unlimited",
      subline: `${totalDays} days`,
    };
  }
  if (months === 1) {
    return {
      headline: `${gb} GB for 30 days`,
      subline: null,
    };
  }
  return {
    headline: `${gb} GB every 30 days`,
    subline: `${gb * months} GB total over ${totalDays} days`,
  };
}

function getOrderStatusStyle(status: OrderStatus | undefined): {
  label: string;
  badgeClass: string;
  description: string;
} {
  switch (status) {
    case "pending":
      return {
        label: "Pending review",
        badgeClass:
          "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
        description:
          "Your payment slip was received and is waiting for owner approval.",
      };
    case "approved":
      return {
        label: "Approved",
        badgeClass:
          "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
        description:
          "Your order is approved and queued for activation on the server.",
      };
    case "processing":
      return {
        label: "Processing",
        badgeClass:
          "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
        description: "Activating your plan now. This usually takes a minute.",
      };
    case "completed":
      return {
        label: "Completed",
        badgeClass:
          "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
        description: "Your plan is active. Check the dashboard for your usage.",
      };
    case "rejected":
      return {
        label: "Rejected",
        badgeClass:
          "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
        description:
          "Your previous order was rejected. You can submit a new order below.",
      };
    case "failed":
      return {
        label: "Failed",
        badgeClass:
          "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
        description:
          "Activation encountered an error. Please contact the administrator.",
      };
    default:
      return {
        label: "Unknown",
        badgeClass:
          "bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200",
        description: "Order status is unavailable.",
      };
  }
}

export default function PlansPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);

  const [plans, setPlans] = useState<PlanDoc[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);
  const [plansError, setPlansError] = useState<string | null>(null);

  const [order, setOrder] = useState<OrderDoc | null>(null);
  const [orderLoading, setOrderLoading] = useState(true);

  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [months, setMonths] = useState<1 | 2 | 3>(1);
  const [devices, setDevices] = useState<1 | 2>(1);
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }
      if (!nextUser.emailVerified) {
        void nextUser.reload().then(async () => {
          if (auth.currentUser?.emailVerified) {
            await auth.currentUser.getIdToken(true);
          }
          setUser(auth.currentUser);
          setAuthLoading(false);
        });
        return;
      }
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [configured, router]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsubscribe = onSnapshot(
      collection(db, "plans"),
      (snap) => {
        setPlansError(null);
        const list: PlanDoc[] = snap.docs
          .map((d) => {
            const data = d.data();
            return {
              id: d.id,
              gb: typeof data.gb === "number" ? data.gb : 0,
              prices:
                data.prices && typeof data.prices === "object"
                  ? (data.prices as Record<string, number>)
                  : {},
              extraDevicePrice:
                typeof data.extraDevicePrice === "number"
                  ? data.extraDevicePrice
                  : 0,
            };
          })
          .sort((a, b) => {
            const aVal = a.gb === 0 ? Number.POSITIVE_INFINITY : a.gb;
            const bVal = b.gb === 0 ? Number.POSITIVE_INFINITY : b.gb;
            return aVal - bVal;
          });
        setPlans(list);
        setSelectedPlanId((prev) =>
          prev && list.some((p) => p.id === prev) ? prev : list[0]?.id ?? null
        );
        setPlansLoading(false);
      },
      () => {
        setPlansError("Could not load plans. Please try again.");
        setPlansLoading(false);
      }
    );
    return () => unsubscribe();
  }, [configured, user]);

  useEffect(() => {
    if (!configured || !user) return;
    const db = getFirebaseDb();
    const unsubscribe = onSnapshot(
      doc(db, "orders", user.uid),
      (snap) => {
        setOrder(snap.exists() ? (snap.data() as OrderDoc) : null);
        setOrderLoading(false);
      },
      () => {
        setOrderLoading(false);
      }
    );
    return () => unsubscribe();
  }, [configured, user]);

  async function handleSubmitOrder(e: FormEvent) {
    e.preventDefault();
    setSubmitError(null);
    setSubmitSuccess(null);

    if (!user || !user.emailVerified) {
      setSubmitError("Please verify your email before placing an order.");
      return;
    }
    if (!selectedPlanId) {
      setSubmitError("Please select a plan.");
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
      setSubmitError("Please choose your bank transfer slip (JPG, PNG, or PDF).");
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
        planId: selectedPlanId,
        months,
        devices,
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

  if (!configured) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="w-full max-w-md rounded-2xl border border-amber-200 bg-white p-6 text-sm text-amber-900 shadow-sm dark:border-amber-900/50 dark:bg-zinc-900 dark:text-amber-200">
          Firebase client configuration is missing. Set the{" "}
          <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code> variables in{" "}
          <code className="font-mono">.env.local</code>.
        </div>
      </main>
    );
  }

  if (authLoading || (!user && !authLoading)) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900 dark:border-zinc-700 dark:border-t-zinc-100" />
      </main>
    );
  }

  const selectedPlan = plans.find((p) => p.id === selectedPlanId) ?? null;
  const basePrice = selectedPlan?.prices?.[String(months)];
  const selectedPrice =
    typeof basePrice === "number"
      ? basePrice +
        (devices === 2 ? (selectedPlan?.extraDevicePrice ?? 0) * months : 0)
      : undefined;
  const hasOpenOrder =
    order !== null &&
    order.status !== "completed" &&
    order.status !== "rejected";
  const orderStyle = order ? getOrderStatusStyle(order.status) : null;
  const hasBankDetails = Boolean(
    BANK_DETAILS.bankName ||
      BANK_DETAILS.accountName ||
      BANK_DETAILS.accountNumber
  );

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-6 dark:bg-zinc-950">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <header className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Plans
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              1 month = 30 days · quota resets every 30 days
            </p>
          </div>
          <Link
            href="/"
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            Dashboard
          </Link>
        </header>

        {user && !user.emailVerified && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200"
          >
            Please{" "}
            <Link href="/signup" className="font-medium underline">
              verify your email
            </Link>{" "}
            before placing an order.
          </div>
        )}

        {!orderLoading && order && orderStyle && (
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                Current order
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${orderStyle.badgeClass}`}
              >
                {orderStyle.label}
              </span>
            </div>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {orderStyle.description}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800">
              <div>
                <dt className="text-zinc-500 dark:text-zinc-400">Plan</dt>
                <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                  {order.planId ?? "—"} · {order.months ?? "—"}{" "}
                  {order.months === 1 ? "month" : "months"} ·{" "}
                  {order.devices === 2 ? "2 connections" : "1 connection"}
                </dd>
              </div>
              {typeof order.amount === "number" && (
                <div>
                  <dt className="text-zinc-500 dark:text-zinc-400">Amount</dt>
                  <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                    Rs {order.amount}
                  </dd>
                </div>
              )}
            </dl>
            {order.error && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
              >
                {order.error}
              </div>
            )}
            {hasOpenOrder && (
              <p className="mt-3 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                You cannot place another order while this order is open.
              </p>
            )}
          </section>
        )}

        {plansLoading ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <div className="animate-pulse space-y-3">
              <div className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
            </div>
          </section>
        ) : plansError ? (
          <section
            role="alert"
            className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
          >
            {plansError}
          </section>
        ) : plans.length === 0 ? (
          <section className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
              No plans available
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Plans have not been added yet. Please check back soon.
            </p>
          </section>
        ) : (
          <>
            <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Duration
              </h2>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {DURATIONS.map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setMonths(d)}
                    className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                      months === d
                        ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                        : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {d} {d === 1 ? "month" : "months"}
                  </button>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
              <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Connections
              </h2>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDevices(1)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    devices === 1
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  1 connection (IP)
                </button>
                <button
                  type="button"
                  onClick={() => setDevices(2)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                    devices === 2
                      ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
                      : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  2 connections
                </button>
              </div>
            </section>

            <section className="space-y-2.5">
              {plans.map((plan) => {
                const rawPrice = plan.prices[String(months)];
                const price =
                  typeof rawPrice === "number"
                    ? rawPrice +
                      (devices === 2 ? plan.extraDevicePrice * months : 0)
                    : undefined;
                const isSelected = plan.id === selectedPlanId;
                const copy = formatPlanCopy(plan.gb, months);
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => setSelectedPlanId(plan.id)}
                    className={`flex w-full items-center justify-between rounded-2xl border p-4 text-left transition-colors ${
                      isSelected
                        ? "border-zinc-900 bg-white ring-1 ring-zinc-900 dark:border-zinc-100 dark:bg-zinc-900 dark:ring-zinc-100"
                        : "border-zinc-200 bg-white hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/70"
                    }`}
                  >
                    <div>
                      <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                        {copy.headline}
                      </p>
                      {copy.subline && (
                        <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          {copy.subline}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                        {typeof price === "number" ? `Rs ${price}` : "—"}
                      </p>
                    </div>
                  </button>
                );
              })}
            </section>

            {selectedPlan && (
              <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    Selected
                  </span>
                  <div className="text-right">
                    <p className="font-medium text-zinc-900 dark:text-zinc-50">
                      {formatPlanCopy(selectedPlan.gb, months).headline} ·{" "}
                      {devices === 2 ? "2 connections" : "1 connection (IP)"}
                    </p>
                    {formatPlanCopy(selectedPlan.gb, months).subline && (
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {formatPlanCopy(selectedPlan.gb, months).subline}
                      </p>
                    )}
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between text-sm">
                  <span className="text-zinc-500 dark:text-zinc-400">
                    Total
                  </span>
                  <span className="text-base font-semibold text-zinc-900 dark:text-zinc-50">
                    {typeof selectedPrice === "number"
                      ? `Rs ${selectedPrice}`
                      : "—"}
                  </span>
                </div>
              </section>
            )}

            {!orderLoading && !hasOpenOrder && user?.emailVerified && (
              <>
                <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    Bank transfer details
                  </h2>
                  {hasBankDetails ? (
                    <dl className="mt-3 space-y-2 text-sm">
                      {BANK_DETAILS.bankName && (
                        <div className="flex justify-between gap-4">
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            Bank
                          </dt>
                          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                            {BANK_DETAILS.bankName}
                          </dd>
                        </div>
                      )}
                      {BANK_DETAILS.accountName && (
                        <div className="flex justify-between gap-4">
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            Account name
                          </dt>
                          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                            {BANK_DETAILS.accountName}
                          </dd>
                        </div>
                      )}
                      {BANK_DETAILS.accountNumber && (
                        <div className="flex justify-between gap-4">
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            Account number
                          </dt>
                          <dd className="font-mono font-medium text-zinc-900 dark:text-zinc-100 select-all">
                            {BANK_DETAILS.accountNumber}
                          </dd>
                        </div>
                      )}
                      {BANK_DETAILS.branch && (
                        <div className="flex justify-between gap-4">
                          <dt className="text-zinc-500 dark:text-zinc-400">
                            Branch
                          </dt>
                          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
                            {BANK_DETAILS.branch}
                          </dd>
                        </div>
                      )}
                    </dl>
                  ) : (
                    <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
                      Bank details are not configured yet.
                    </p>
                  )}
                </section>

                <section className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    Upload payment slip
                  </h2>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    JPG, PNG, or PDF · max 5 MB
                  </p>

                  {submitError && (
                    <div
                      role="alert"
                      className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
                    >
                      {submitError}
                    </div>
                  )}

                  {submitSuccess && (
                    <div
                      role="status"
                      className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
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
                      className="block w-full text-xs text-zinc-600 file:mr-3 file:rounded-lg file:border file:border-zinc-300 file:bg-zinc-50 file:px-3 file:py-2 file:text-xs file:font-medium file:text-zinc-700 hover:file:bg-zinc-100 dark:text-zinc-400 dark:file:border-zinc-700 dark:file:bg-zinc-800 dark:file:text-zinc-200"
                    />

                    <button
                      type="submit"
                      disabled={submitting || !selectedPlan}
                      className="w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                    >
                      {submitting
                        ? "Uploading & submitting..."
                        : "Upload slip & submit order"}
                    </button>
                  </form>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
