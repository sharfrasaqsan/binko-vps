"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { getFirebaseAuth, hasFirebaseConfig } from "@/lib/firebase";
import { AppShell } from "@/components/AppShell";
import { PageLoadingSpinner } from "@/components/LoadingSkeleton";
import { FAQ_CONTENT, type FaqLang } from "@/components/faq/faqData";

const LANG_KEYS: FaqLang[] = ["en", "ta", "si"];

export default function FaqPage() {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(configured);
  const [lang, setLang] = useState<FaqLang>("en");
  const [search, setSearch] = useState("");
  const [openKey, setOpenKey] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, [configured, router]);

  async function handleLogout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  const content = FAQ_CONTENT[lang];

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return content.categories;
    return content.categories
      .map((cat) => ({
        ...cat,
        items: cat.items.filter(
          (item) =>
            item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
        ),
      }))
      .filter((cat) => cat.items.length > 0);
  }, [content, search]);

  if (!configured || authLoading || !user) {
    return <PageLoadingSpinner label="Loading FAQ..." />;
  }

  return (
    <AppShell
      title="FAQ"
      subtitle="English / தமிழ் / සිංහල"
      userEmail={user.email}
      onLogout={handleLogout}
    >
      <div className="max-w-3xl space-y-8">
        <div className="flex flex-col gap-4 border-b border-border pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="FAQ language"
            className="flex gap-5"
          >
            {LANG_KEYS.map((key) => {
              const active = lang === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setLang(key);
                    setOpenKey(null);
                  }}
                  className={`-mb-4 border-b-2 pb-4 text-xs font-medium transition-colors motion-reduce:transition-none ${
                    active
                      ? "border-foreground text-foreground"
                      : "border-transparent text-muted hover:text-foreground"
                  }`}
                >
                  {FAQ_CONTENT[key].label}
                </button>
              );
            })}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={content.searchPlaceholder}
            aria-label={content.searchPlaceholder}
            className="w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-foreground placeholder:text-muted focus:border-foreground focus:outline-none sm:max-w-xs"
          />
        </div>

        {filteredCategories.length === 0 ? (
          <div className="py-8 text-sm text-muted">{content.emptyText}</div>
        ) : (
          <div className="space-y-8">
            {filteredCategories.map((cat) => (
              <section key={cat.key}>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {cat.title}
                </h2>

                <div className="mt-3 divide-y divide-border border-t border-border">
                  {cat.items.map((item, idx) => {
                    const id = `${cat.key}-${idx}`;
                    const isOpen = openKey === id;
                    return (
                      <div key={id} className="py-3.5">
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenKey(isOpen ? null : id)}
                          className="flex w-full items-center justify-between gap-4 text-left text-sm font-medium text-foreground transition-colors hover:text-muted motion-reduce:transition-none"
                        >
                          <span>{item.q}</span>
                          <span
                            className="shrink-0 text-base text-muted"
                            aria-hidden="true"
                          >
                            {isOpen ? "−" : "+"}
                          </span>
                        </button>
                        {isOpen && (
                          <p className="mt-2.5 text-xs leading-relaxed text-muted">
                            {item.a}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
