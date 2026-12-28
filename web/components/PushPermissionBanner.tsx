"use client";

import { useEffect, useState } from "react";
import {
  hasVapidKey,
  registerWebPushToken,
} from "@/lib/pushNotifications";

export function PushPermissionBanner({ uid }: { uid: string }) {
  const [visible, setVisible] = useState(false);
  const [enabling, setEnabling] = useState(false);
  const [enabledMsg, setEnabledMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!hasVapidKey()) return;
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      void registerWebPushToken(uid).catch(() => {});
      return;
    }
    if (Notification.permission === "default") {
      let shouldShow = true;
      try {
        shouldShow = !window.localStorage.getItem("binko_push_dismissed");
      } catch {
        shouldShow = true;
      }
      if (shouldShow) {
        const id = setTimeout(() => setVisible(true), 0);
        return () => clearTimeout(id);
      }
    }
  }, [uid]);

  if (!visible && !enabledMsg) return null;

  if (enabledMsg) {
    return (
      <div
        role="status"
        className="border-l-2 border-teal bg-teal-soft/50 px-4 py-2.5 text-xs text-teal-text"
      >
        {enabledMsg}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-xs">
      <div>
        <p className="font-semibold text-foreground">
          Get expiry &amp; order notifications
        </p>
        <p className="mt-0.5 text-muted">
          Receive alerts 7, 3, and 1 day before your plan expires.
        </p>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            try {
              window.localStorage.setItem("binko_push_dismissed", "1");
            } catch {
              // ignore
            }
            setVisible(false);
          }}
          className="rounded-xl border border-border px-3 py-1.5 font-medium text-muted hover:text-foreground"
        >
          Not now
        </button>
        <button
          type="button"
          disabled={enabling}
          onClick={async () => {
            setEnabling(true);
            try {
              const ok = await registerWebPushToken(uid);
              setVisible(false);
              if (ok) {
                setEnabledMsg("Expiry notifications enabled.");
              }
            } finally {
              setEnabling(false);
            }
          }}
          className="rounded-xl bg-brand px-3.5 py-1.5 font-semibold text-white hover:bg-brand-hover disabled:opacity-60"
        >
          {enabling ? "Enabling..." : "Enable alerts"}
        </button>
      </div>
    </div>
  );
}
