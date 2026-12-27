"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { getFirebaseDb } from "@/lib/firebase";
import { AdminGuard } from "@/components/admin/AdminGuard";
import { ListSkeleton } from "@/components/LoadingSkeleton";
import { PaginationControls } from "@/components/PaginationControls";
import {
  formatAdminDate,
  type LeadDoc,
  type LeadStatus,
} from "@/components/admin/types";

const LEAD_STATUSES: { value: LeadStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "trial", label: "Trial" },
  { value: "converted", label: "Converted" },
  { value: "lost", label: "Lost" },
];

function leadStatusBadgeClass(status: LeadStatus): string {
  switch (status) {
    case "new":
      return "bg-brand-soft text-brand-text";
    case "contacted":
      return "bg-surface-subtle text-foreground";
    case "trial":
      return "bg-amber-soft text-amber-text";
    case "converted":
      return "bg-teal-soft text-teal-text";
    case "lost":
      return "bg-danger-soft text-danger-text";
  }
}

function AdminLeadsContent() {
  const [leads, setLeads] = useState<LeadDoc[]>([]);
  const [loading, setLoading] = useState(true);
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
  const [filterStatus, setFilterStatus] = useState<LeadStatus | "all">("all");
  const [search, setSearch] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<LeadStatus | null>(null);
  const [tablePage, setTablePage] = useState(0);

  useEffect(() => {
    const db = getFirebaseDb();
    const unsub = onSnapshot(
      query(collection(db, "leads"), orderBy("updatedAt", "desc")),
      (snap) => {
        setError(null);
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
    return () => unsub();
  }, []);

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

  async function handleQuickStatus(lead: LeadDoc, nextStatus: LeadStatus) {
    setError(null);
    setBusyId(lead.id);
    try {
      const db = getFirebaseDb();
      await updateDoc(doc(db, "leads", lead.id), {
        name: lead.name,
        contact: lead.contact,
        source: lead.source ?? "",
        status: nextStatus,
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads.filter((l) => {
      if (filterStatus !== "all" && l.status !== filterStatus) return false;
      if (!q) return true;
      const hay = [l.name, l.contact, l.source, l.notes]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [leads, filterStatus, search]);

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

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <input
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setTablePage(0);
          }}
          placeholder="Search leads by name, contact, source..."
          aria-label="Search leads"
          className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-brand focus:outline-none sm:max-w-sm"
        />

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Leads view mode"
            className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs"
          >
            <button
              type="button"
              onClick={() => setViewMode("kanban")}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                viewMode === "kanban"
                  ? "bg-brand text-white"
                  : "text-muted hover:text-foreground"
              }`}
            >
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                viewMode === "table"
                  ? "bg-brand text-white"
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
            className="rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-brand-hover"
          >
            {showForm ? "Cancel" : "+ Add lead"}
          </button>
        </div>
      </div>

      {/* Status Filter Pills (Table View) */}
      {viewMode === "table" && (
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setFilterStatus("all");
              setTablePage(0);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              filterStatus === "all"
                ? "bg-brand text-white"
                : "border border-border bg-surface text-muted hover:text-foreground"
            }`}
          >
            All ({leads.length})
          </button>
          {LEAD_STATUSES.map((s) => {
            const count = leads.filter((l) => l.status === s.value).length;
            return (
              <button
                key={s.value}
                type="button"
                onClick={() => {
                  setFilterStatus(s.value);
                  setTablePage(0);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                  filterStatus === s.value
                    ? "bg-brand text-white"
                    : "border border-border bg-surface text-muted hover:text-foreground"
                }`}
              >
                {s.label} ({count})
              </button>
            );
          })}
        </div>
      )}

      {/* Add / Edit Lead Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-border bg-surface p-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-foreground">
            {editingLead ? "Edit lead" : "New lead"}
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
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="mt-1 w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground focus:border-brand focus:outline-none"
              >
                {LEAD_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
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
              placeholder="Plan interest, follow-up date, notes..."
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
          {LEAD_STATUSES.map((col) => {
            const q = search.trim().toLowerCase();
            const colLeads = leads.filter((l) => {
              if (l.status !== col.value) return false;
              if (!q) return true;
              return [l.name, l.contact, l.source, l.notes]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(q);
            });
            const isDropTarget = dragOverStatus === col.value;

            return (
              <section
                key={col.value}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverStatus(col.value);
                }}
                onDragLeave={() => setDragOverStatus(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStatus(null);
                  const droppedId =
                    e.dataTransfer.getData("text/plain") || draggedLeadId;
                  setDraggedLeadId(null);
                  const lead = leads.find((l) => l.id === droppedId);
                  if (lead && lead.status !== col.value) {
                    void handleQuickStatus(lead, col.value);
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
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${leadStatusBadgeClass(
                      col.value
                    )}`}
                  >
                    {col.label}
                  </span>
                  <span className="text-xs font-medium text-muted">
                    {colLeads.length}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-2.5">
                  {colLeads.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-[11px] text-muted">
                      No leads
                    </p>
                  ) : (
                    colLeads.map((lead) => (
                      <article
                        key={lead.id}
                        draggable
                        onDragStart={(e) => {
                          setDraggedLeadId(lead.id);
                          e.dataTransfer.setData("text/plain", lead.id);
                        }}
                        onDragEnd={() => {
                          setDraggedLeadId(null);
                          setDragOverStatus(null);
                        }}
                        className="cursor-grab rounded-xl border border-border bg-surface p-3 text-xs shadow-sm active:cursor-grabbing"
                      >
                        <p className="truncate text-sm font-semibold text-foreground">
                          {lead.name}
                        </p>
                        <p className="mt-0.5 truncate text-muted">
                          {lead.contact}
                        </p>
                        {lead.source && (
                          <p className="mt-1.5 truncate text-[11px] text-muted">
                            Source:{" "}
                            <span className="text-foreground">
                              {lead.source}
                            </span>
                          </p>
                        )}
                        {lead.notes && (
                          <p className="mt-1.5 line-clamp-2 whitespace-pre-wrap rounded-lg bg-surface-subtle p-2 text-[11px] text-muted">
                            {lead.notes}
                          </p>
                        )}
                        <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-border pt-2">
                          <select
                            aria-label={`Move ${lead.name} status`}
                            disabled={busyId === lead.id}
                            value={lead.status}
                            onChange={(e) =>
                              handleQuickStatus(
                                lead,
                                e.target.value as LeadStatus
                              )
                            }
                            className="rounded-lg border border-border bg-surface-subtle px-2 py-1 text-[11px] text-foreground focus:border-brand focus:outline-none"
                          >
                            {LEAD_STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(lead)}
                              className="rounded-lg border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-surface-subtle"
                            >
                              Edit
                            </button>
                            {confirmDeleteId === lead.id ? (
                              <button
                                type="button"
                                disabled={busyId === lead.id}
                                onClick={() => handleDelete(lead.id)}
                                className="rounded-lg bg-danger px-2 py-1 text-[11px] font-medium text-white"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(lead.id)}
                                className="rounded-lg border border-danger/30 px-2 py-1 text-[11px] font-medium text-danger-text hover:bg-danger-soft"
                              >
                                Del
                              </button>
                            )}
                          </div>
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
          No leads found.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-sm">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-subtle text-[11px] uppercase tracking-wider text-muted">
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">Source</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Notes</th>
                <th className="px-4 py-3 font-semibold">Updated</th>
                <th className="px-4 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered
                .slice(
                  Math.min(
                    tablePage,
                    Math.max(0, Math.ceil(filtered.length / 15) - 1)
                  ) * 15,
                  (Math.min(
                    tablePage,
                    Math.max(0, Math.ceil(filtered.length / 15) - 1)
                  ) +
                    1) *
                    15
                )
                .map((lead) => (
                <tr key={lead.id} className="hover:bg-surface-subtle/50">
                  <td className="whitespace-nowrap px-4 py-3 font-semibold text-foreground">
                    {lead.name}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">
                    {lead.contact}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted">
                    {lead.source || "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <select
                      aria-label={`Change status for ${lead.name}`}
                      disabled={busyId === lead.id}
                      value={lead.status}
                      onChange={(e) =>
                        handleQuickStatus(lead, e.target.value as LeadStatus)
                      }
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium focus:outline-none ${leadStatusBadgeClass(
                        lead.status
                      )}`}
                    >
                      {LEAD_STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-muted">
                    {lead.notes || "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-[11px] text-muted">
                    {formatAdminDate(lead.updatedAt ?? lead.createdAt)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEdit(lead)}
                        className="rounded-lg border border-border px-2.5 py-1 font-medium text-foreground hover:bg-surface-subtle"
                      >
                        Edit
                      </button>
                      {confirmDeleteId === lead.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busyId === lead.id}
                            onClick={() => handleDelete(lead.id)}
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
                          onClick={() => setConfirmDeleteId(lead.id)}
                          className="rounded-lg border border-danger/30 px-2.5 py-1 font-medium text-danger-text hover:bg-danger-soft"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!loading && viewMode === "table" && (
        <PaginationControls
          page={Math.min(
            tablePage,
            Math.max(0, Math.ceil(filtered.length / 15) - 1)
          )}
          totalPages={Math.max(1, Math.ceil(filtered.length / 15))}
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
      subtitle="Track prospects, trials, and referrals"
    >
      {() => <AdminLeadsContent />}
    </AdminGuard>
  );
}
