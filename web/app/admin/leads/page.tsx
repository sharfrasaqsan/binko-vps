"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Timestamp,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import {
  formatAdminDate,
  type AdminClientDoc,
  type AdminOrderDoc,
  type LeadDoc,
  type LeadStatus,
} from "@/components/admin/types";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import { formatPlanName } from "@/components/plans/types";

type PipelineStage = "new" | "purchased" | "approved" | "won" | "lost";

const PIPELINE_STAGES: { value: PipelineStage; label: string }[] = [
  { value: "new", label: "New" },
  { value: "purchased", label: "Purchased" },
  { value: "approved", label: "Approved" },
  { value: "won", label: "Won / Real client" },
  { value: "lost", label: "Lost (45d+)" },
];

const FORTY_FIVE_DAYS_MS = 45 * 24 * 60 * 60 * 1000;

interface UserProfileDoc {
  id: string;
  name?: string;
  phone?: string;
  updatedAt?: Timestamp | null;
}

interface PipelineItem {
  key: string;
  kind: "customer" | "manual";
  uid?: string;
  name: string;
  contact: string;
  source: string;
  stage: PipelineStage;
  notes: string;
  activityMs: number;
  hasClientDoc: boolean;
  manualLead?: LeadDoc;
}

function stageBadgeClass(stage: PipelineStage): string {
  switch (stage) {
    case "new":
      return "bg-brand-soft text-brand-text";
    case "purchased":
      return "bg-amber-soft text-amber-text";
    case "approved":
      return "bg-surface-subtle text-foreground";
    case "won":
      return "bg-teal-soft text-teal-text";
    case "lost":
      return "bg-danger-soft text-danger-text";
  }
}

function mapManualStatusToStage(status: LeadStatus): PipelineStage {
  switch (status) {
    case "converted":
      return "won";
    case "lost":
      return "lost";
    default:
      return "new";
  }
}

function mapStageToManualStatus(stage: PipelineStage): LeadStatus {
  switch (stage) {
    case "won":
      return "converted";
    case "lost":
      return "lost";
    default:
      return "new";
  }
}

function formatMsDate(ms: number): string {
  if (!ms) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(new Date(ms));
}

function AdminLeadsContent() {
  const [leads, setLeads] = useState<LeadDoc[]>([]);
  const [users, setUsers] = useState<UserProfileDoc[]>([]);
  const [clients, setClients] = useState<AdminClientDoc[]>([]);
  const [orders, setOrders] = useState<AdminOrderDoc[]>([]);
  const [history, setHistory] = useState<AdminOrderDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingLead, setEditingLead] = useState<LeadDoc | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [source, setSource] = useState("");
  const [status, setStatus] = useState<LeadStatus>("new");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const [viewMode, setViewMode] = useState<"kanban" | "table">("kanban");
  const [filterStage, setFilterStage] = useState<PipelineStage | "all">("all");
  const [filterYear, setFilterYear] = useState<string>("all");
  const [filterMonth, setFilterMonth] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<PipelineStage | null>(
    null
  );
  const [tablePage, setTablePage] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();

    const onSecondaryError = () => {
      setError("Some pipeline data could not be loaded.");
    };

    const unsubLeads = onSnapshot(
      query(collection(db, "leads"), orderBy("updatedAt", "desc"), limit(200)),
      (snap) => {
        setError(null);
        setNowMs(Date.now());
        setLeads(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<LeadDoc, "id">),
          }))
        );
        setLoading(false);
      },
      () => {
        setError("Could not load leads.");
        setLoading(false);
      }
    );

    const unsubUsers = onSnapshot(
      query(collection(db, "users"), limit(500)),
      (snap) => {
        setNowMs(Date.now());
        setUsers(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<UserProfileDoc, "id">),
          }))
        );
      },
      onSecondaryError
    );

    const unsubClients = onSnapshot(
      query(collection(db, "clients"), limit(500)),
      (snap) => {
        setNowMs(Date.now());
        setClients(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminClientDoc, "id">),
          }))
        );
      },
      onSecondaryError
    );

    const unsubOrders = onSnapshot(
      query(collection(db, "orders"), limit(200)),
      (snap) => {
        setNowMs(Date.now());
        setOrders(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
      },
      onSecondaryError
    );

    const unsubHistory = onSnapshot(
      query(
        collection(db, "orderHistory"),
        orderBy("completedAt", "desc"),
        limit(200)
      ),
      (snap) => {
        setHistory(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<AdminOrderDoc, "id">),
          }))
        );
      },
      onSecondaryError
    );

    return () => {
      unsubLeads();
      unsubUsers();
      unsubClients();
      unsubOrders();
      unsubHistory();
    };
  }, []);

  const pipelineItems = useMemo(() => {
    const userMap = new Map(users.map((u) => [u.id, u]));
    const clientMap = new Map(clients.map((c) => [c.id, c]));
    const orderMap = new Map<string, AdminOrderDoc>();
    for (const o of orders) {
      const ownerUid = o.uid || o.id;
      const existing = orderMap.get(ownerUid);
      if (
        !existing ||
        (o.createdAt?.toMillis?.() ?? 0) >
          (existing.createdAt?.toMillis?.() ?? 0)
      ) {
        orderMap.set(ownerUid, o);
      }
    }
    const historyByUid = new Map<string, AdminOrderDoc[]>();

    for (const h of history) {
      if (!h.uid) continue;
      const arr = historyByUid.get(h.uid) ?? [];
      arr.push(h);
      historyByUid.set(h.uid, arr);
    }

    const uids = new Set<string>([
      ...users.map((u) => u.id),
      ...clients.map((c) => c.uid || c.id),
      ...Array.from(orderMap.keys()),
      ...Array.from(historyByUid.keys()),
    ]);

    const items: PipelineItem[] = [];

    for (const uid of uids) {
      const u = userMap.get(uid);
      const c = clientMap.get(uid);
      const o = orderMap.get(uid);
      const hList = historyByUid.get(uid) ?? [];
      const latestHistory = hList[0];

      const lastActivityMs = Math.max(
        u?.updatedAt?.toMillis?.() ?? 0,
        c?.updatedAt?.toMillis?.() ?? 0,
        typeof c?.expiry === "number" ? c.expiry : 0,
        o?.createdAt?.toMillis?.() ?? 0,
        latestHistory?.completedAt?.toMillis?.() ??
          latestHistory?.createdAt?.toMillis?.() ??
          0
      );

      const isActiveClient = Boolean(
        c && (!c.expiry || c.expiry > nowMs)
      );
      const hasCompletedHistory = hList.some(
        (item) => (item.status ?? "completed") === "completed"
      );
      const isInactive45Days =
        nowMs > 0 &&
        lastActivityMs > 0 &&
        nowMs - lastActivityMs >= FORTY_FIVE_DAYS_MS;

      let stage: PipelineStage = "new";
      if (o?.status === "pending") {
        stage = "purchased";
      } else if (o?.status === "approved" || o?.status === "processing") {
        stage = "approved";
      } else if (isActiveClient) {
        stage = "won";
      } else if (isInactive45Days) {
        stage = "lost";
      } else if (hasCompletedHistory) {
        stage = "won";
      }

      const displayName =
        u?.name ||
        c?.name ||
        c?.xuiName ||
        o?.customerName ||
        latestHistory?.customerName ||
        o?.customerEmail ||
        latestHistory?.customerEmail ||
        uid;

      const contactText =
        u?.phone ||
        c?.phone ||
        o?.customerEmail ||
        latestHistory?.customerEmail ||
        c?.email ||
        uid;

      const planNote = c?.planId
        ? `${formatPlanName(c.planId)} · ${
            c.devices === 2 ? "2 connections" : "1 connection"
          }`
        : o?.planId
        ? `Order (${o.status}): ${formatPlanName(o.planId)}`
        : "Signed up · no order yet";

      items.push({
        key: `cust:${uid}`,
        kind: "customer",
        uid,
        name: displayName,
        contact: contactText,
        source: "Signed up",
        stage,
        notes: planNote,
        activityMs: lastActivityMs,
        hasClientDoc: Boolean(c),
      });
    }

    for (const lead of leads) {
      const leadMs =
        lead.updatedAt?.toMillis?.() ?? lead.createdAt?.toMillis?.() ?? 0;
      const isInactive45Days =
        nowMs > 0 && leadMs > 0 && nowMs - leadMs >= FORTY_FIVE_DAYS_MS;
      const baseStage = mapManualStatusToStage(lead.status);
      const stage: PipelineStage =
        baseStage !== "won" && isInactive45Days ? "lost" : baseStage;

      items.push({
        key: `lead:${lead.id}`,
        kind: "manual",
        name: lead.name,
        contact: lead.contact,
        source: lead.source || "Manual lead",
        stage,
        notes: lead.notes,
        activityMs: leadMs,
        hasClientDoc: false,
        manualLead: lead,
      });
    }

    return items.sort((a, b) => b.activityMs - a.activityMs);
  }, [users, clients, orders, history, leads, nowMs]);

  function resetForm() {
    setEditingLead(null);
    setName("");
    setContact("");
    setSource("");
    setStatus("new");
    setNotes("");
    setShowForm(false);
  }

  function startEdit(lead: LeadDoc) {
    setEditingLead(lead);
    setName(lead.name);
    setContact(lead.contact);
    setSource(lead.source);
    setStatus(lead.status);
    setNotes(lead.notes);
    setShowForm(true);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanContact = contact.trim();
    if (!cleanName || !cleanContact) {
      setError("Name and contact are required.");
      return;
    }

    setError(null);
    setSaving(true);
    try {
      const db = getFirebaseDb();
      if (editingLead) {
        await updateDoc(doc(db, "leads", editingLead.id), {
          name: cleanName,
          contact: cleanContact,
          source: source.trim(),
          status,
          notes: notes.trim(),
          createdAt: editingLead.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, "leads"), {
          name: cleanName,
          contact: cleanContact,
          source: source.trim(),
          status,
          notes: notes.trim(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      resetForm();
    } catch {
      setError("Could not save lead. Check fields and permissions.");
    } finally {
      setSaving(false);
    }
  }

  async function handleManualStageChange(
    lead: LeadDoc,
    nextStage: PipelineStage
  ) {
    setError(null);
    setBusyId(lead.id);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "leads", lead.id), {
        name: lead.name,
        contact: lead.contact,
        source: lead.source ?? "",
        status: mapStageToManualStatus(nextStage),
        notes: lead.notes ?? "",
        createdAt: lead.createdAt ?? serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      setError("Could not update lead status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setError(null);
    setBusyId(id);
    try {
      const db = getFirebaseDb();
      await deleteDoc(doc(db, "leads", id));
      setConfirmDeleteId(null);
    } catch {
      setError("Could not delete lead.");
    } finally {
      setBusyId(null);
    }
  }

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    if (nowMs > 0) years.add(new Date(nowMs).getFullYear());
    for (const item of pipelineItems) {
      if (item.activityMs > 0) {
        years.add(new Date(item.activityMs).getFullYear());
      }
    }
    return Array.from(years).sort((a, b) => b - a);
  }, [pipelineItems, nowMs]);

  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pipelineItems.filter((item) => {
      if (filterYear !== "all" || filterMonth !== "all") {
        if (!item.activityMs) return false;
        const d = new Date(item.activityMs);
        if (filterYear !== "all" && d.getFullYear() !== Number(filterYear)) {
          return false;
        }
        if (filterMonth !== "all" && d.getMonth() !== Number(filterMonth)) {
          return false;
        }
      }
      if (!q) return true;
      const hay = [item.name, item.contact, item.source, item.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [pipelineItems, filterYear, filterMonth, search]);

  const filtered = useMemo(() => {
    if (filterStage === "all") return baseFiltered;
    return baseFiltered.filter((item) => item.stage === filterStage);
  }, [baseFiltered, filterStage]);

  const totalTablePages = Math.max(1, Math.ceil(filtered.length / 15));
  const safeTablePage = Math.min(tablePage, totalTablePages - 1);

  return (
    <div className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger-text"
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setTablePage(0);
            }}
            placeholder="Search customers & leads by name, contact, or plan..."
            aria-label="Search leads"
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-brand focus:outline-none sm:max-w-xs"
          />

          <select
            aria-label="Filter by month"
            value={filterMonth}
            onChange={(e) => {
              setFilterMonth(e.target.value);
              setTablePage(0);
            }}
            className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
          >
            <option value="all">All months</option>
            {[
              "January",
              "February",
              "March",
              "April",
              "May",
              "June",
              "July",
              "August",
              "September",
              "October",
              "November",
              "December",
            ].map((m, idx) => (
              <option key={m} value={String(idx)}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by year"
            value={filterYear}
            onChange={(e) => {
              setFilterYear(e.target.value);
              setTablePage(0);
            }}
            className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
          >
            <option value="all">All years</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Leads view mode"
            className="inline-flex rounded-xl border border-border bg-surface-subtle p-1 text-xs"
          >
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors motion-reduce:transition-none ${
                viewMode === "kanban"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors motion-reduce:transition-none ${
                viewMode === "table"
                  ? "bg-surface text-foreground shadow-sm"
                  : "text-muted hover:text-foreground"
              }`}
            >
              Table
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (showForm) resetForm();
              else setShowForm(true);
            }}
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover motion-reduce:transition-none"
          >
            {showForm ? "Cancel" : "+ Add lead"}
          </button>
        </div>
      </div>

      {/* Stage Filter Pills (Table View) */}
      {viewMode === "table" && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFilterStage("all");
              setTablePage(0);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors motion-reduce:transition-none ${
              filterStage === "all"
                ? "border border-foreground bg-surface-subtle text-foreground"
                : "border border-border bg-transparent text-muted hover:text-foreground"
            }`}
          >
            All ({baseFiltered.length})
          </button>
          {PIPELINE_STAGES.map((s) => {
            const count = baseFiltered.filter(
              (i) => i.stage === s.value
            ).length;
            return (
              <button
                key={s.value}
                type="button"
                onClick={() => {
                  setFilterStage(s.value);
                  setTablePage(0);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors motion-reduce:transition-none ${
                  filterStage === s.value
                    ? "border border-foreground bg-surface-subtle text-foreground"
                    : "border border-border bg-transparent text-muted hover:text-foreground"
                }`}
              >
                {s.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Add / Edit Manual Lead Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-foreground">
            {editingLead ? "Edit manual lead" : "New manual lead"}
          </h2>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-muted">
                Name *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer name"
                className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Contact (WhatsApp / Phone / Email) *
              </label>
              <input
                type="text"
                required
                maxLength={160}
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="+94 77 ... or email"
                className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Source / Referrer
              </label>
              <input
                type="text"
                maxLength={120}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g. Referred by Amal, WhatsApp"
                className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted">
                Stage
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              >
                <option value="new">New</option>
                <option value="converted">Won / Real client</option>
                <option value="lost">Lost</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted">Notes</label>
            <textarea
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notes..."
              className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-foreground hover:bg-surface-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : editingLead
                ? "Save changes"
                : "Create lead"}
            </button>
          </div>
        </form>
      )}

      {/* Leads View */}
      {loading ? (
        <ListSkeleton count={4} columns={2} />
      ) : viewMode === "kanban" ? (
        <div className="grid grid-flow-col auto-cols-[260px] gap-3 overflow-x-auto pb-2 xl:grid-flow-row xl:grid-cols-5">
          {PIPELINE_STAGES.map((col) => {
            const colItems = baseFiltered.filter(
              (item) => item.stage === col.value
            );
            const isDropTarget = dragOverStage === col.value;

            return (
              <section
                key={col.value}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStage(col.value);
                }}
                onDragLeave={() => setDragOverStage(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStage(null);
                  const droppedKey =
                    e.dataTransfer.getData("text/plain") || draggedKey;
                  setDraggedKey(null);
                  const item = pipelineItems.find((i) => i.key === droppedKey);
                  if (item?.manualLead && item.stage !== col.value) {
                    void handleManualStageChange(item.manualLead, col.value);
                  }
                }}
                className={`flex min-h-[260px] flex-col rounded-2xl border p-3 transition-colors ${
                  isDropTarget
                    ? "border-brand bg-brand-soft/20"
                    : "border-border bg-surface-subtle/60"
                }`}
              >
                <div className="mb-3 flex items-center justify-between gap-2 px-1">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${stageBadgeClass(
                      col.value
                    )}`}
                  >
                    {col.label}
                  </span>
                  <span className="text-xs font-medium text-muted">
                    {colItems.length}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5">
                  {colItems.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[11px] text-muted">
                      No leads
                    </p>
                  ) : (
                    colItems.map((item) => (
                      <article
                        key={item.key}
                        draggable={item.kind === "manual"}
                        onDragStart={(e) => {
                          if (item.kind !== "manual") return;
                          setDraggedKey(item.key);
                          e.dataTransfer.setData("text/plain", item.key);
                        }}
                        onDragEnd={() => {
                          setDraggedKey(null);
                          setDragOverStage(null);
                        }}
                        className={`rounded-xl border border-border bg-surface p-3 text-xs shadow-sm ${
                          item.kind === "manual"
                            ? "cursor-grab active:cursor-grabbing"
                            : ""
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {item.name}
                          </p>
                          <span className="shrink-0 rounded-full bg-surface-subtle px-2 py-0.5 text-[10px] font-medium text-muted">
                            {item.kind === "customer" ? "Auto" : "Manual"}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-muted">
                          {item.contact}
                        </p>
                        {item.notes && (
                          <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap rounded-lg bg-surface-subtle p-2 text-[11px] text-muted">
                            {item.notes}
                          </p>
                        )}
                        <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-border pt-2 text-[11px]">
                          <span className="text-muted">
                            {formatMsDate(item.activityMs)}
                          </span>
                          {item.kind === "customer" ? (
                            item.hasClientDoc && item.uid ? (
                              <Link
                                href={`/admin/clients/${encodeURIComponent(
                                  item.uid
                                )}`}
                                className="font-medium text-brand-text hover:underline"
                              >
                                Profile →
                              </Link>
                            ) : (
                              <span className="text-muted">{item.source}</span>
                            )
                          ) : item.manualLead ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEdit(item.manualLead!)}
                                className="rounded-lg border border-border px-2 py-0.5 font-medium text-foreground hover:bg-surface-subtle"
                              >
                                Edit
                              </button>
                              {confirmDeleteId === item.manualLead.id ? (
                                <button
                                  type="button"
                                  disabled={busyId === item.manualLead.id}
                                  onClick={() =>
                                    handleDelete(item.manualLead!.id)
                                  }
                                  className="rounded-lg bg-danger px-2 py-0.5 font-medium text-white"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteId(item.manualLead!.id)
                                  }
                                  className="rounded-lg border border-danger/30 px-2 py-0.5 font-medium text-danger-text hover:bg-danger-soft"
                                >
                                  Del
                                </button>
                              )}
                            </div>
                          ) : null}
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </section>
            );
          })}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-6 text-sm text-muted">
          No matching customers or leads found.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-[11px] uppercase tracking-wider text-muted">
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Stage</th>
                <th className="px-4 py-3 font-semibold">Details</th>
                <th className="px-4 py-3 font-semibold">Last activity</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered
                .slice(safeTablePage * 15, (safeTablePage + 1) * 15)
                .map((item) => (
                  <tr key={item.key} className="hover:bg-surface-subtle/50">
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-foreground">
                      {item.name}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {item.contact}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">
                      {item.kind === "customer" ? "Auto" : "Manual"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${stageBadgeClass(
                          item.stage
                        )}`}
                      >
                        {PIPELINE_STAGES.find((s) => s.value === item.stage)
                          ?.label ?? item.stage}
                      </span>
                    </td>
                    <td className="max-w-xs truncate px-4 py-3 text-muted">
                      {item.notes || "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[11px] text-muted">
                      {item.activityMs
                        ? formatAdminDate({
                            toMillis: () => item.activityMs,
                          } as Timestamp)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      {item.kind === "customer" ? (
                        item.hasClientDoc && item.uid ? (
                          <Link
                            href={`/admin/clients/${encodeURIComponent(
                              item.uid
                            )}`}
                            className="font-medium text-brand-text hover:underline"
                          >
                            Profile →
                          </Link>
                        ) : (
                          <span className="text-muted">—</span>
                        )
                      ) : item.manualLead ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEdit(item.manualLead!)}
                            className="rounded-lg border border-border px-2.5 py-1 font-medium text-foreground hover:bg-surface-subtle"
                          >
                            Edit
                          </button>
                          {confirmDeleteId === item.manualLead.id ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId === item.manualLead.id}
                                onClick={() => handleDelete(item.manualLead!.id)}
                                className="rounded-lg bg-danger px-2.5 py-1 font-medium text-white"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border border-border px-2 py-1 text-muted"
                              >
                                Cancel
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteId(item.manualLead!.id)
                              }
                              className="rounded-lg border border-danger/30 px-2.5 py-1 font-medium text-danger-text hover:bg-danger-soft"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && viewMode === "table" && (
        <PaginationControls
          page={safeTablePage}
          totalPages={totalTablePages}
          totalItems={filtered.length}
          itemLabel="leads"
          onPageChange={setTablePage}
        />
      )}
    </div>
  );
}

export default function AdminLeadsPage() {
  return (
    <AdminGuard
      title="Leads"
      subtitle="Automatic customer pipeline & manual leads"
    >
      {() => <AdminLeadsContent />}
    </AdminGuard>
  );
}
