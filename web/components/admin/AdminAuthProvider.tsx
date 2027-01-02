"use client";

import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { getFirebaseAuth, hasFirebaseConfig } from "@/lib/firebase";

export interface AdminAuthValue {
  configured: boolean;
  user: User | null;
  isAdmin: boolean;
  authLoading: boolean;
  logout: () => Promise<void>;
}

export const AdminAuthContext = createContext<AdminAuthValue | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(configured);

  useEffect(() => {
    if (!configured) return;
    const auth = getFirebaseAuth();
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setIsAdmin(false);
        setAuthLoading(false);
        router.replace("/login");
        return;
      }

      try {
        const tokenResult = await nextUser.getIdTokenResult(true);
        setUser(nextUser);
        setIsAdmin(tokenResult.claims.admin === true);
      } catch {
        setUser(nextUser);
        setIsAdmin(false);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => unsubscribe();
  }, [configured, router]);

  const logout = useCallback(async () => {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }, [router]);

  const value = useMemo<AdminAuthValue>(
    () => ({ configured, user, isAdmin, authLoading, logout }),
    [configured, user, isAdmin, authLoading, logout]
  );

  return (
    <AdminAuthContext.Provider value={value}>
      {children}
    </AdminAuthContext.Provider>
  );
}
