"use client";

import { useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { getFirebaseAuth, hasFirebaseConfig } from "@/lib/firebase";
import { AdminAuthContext } from "@/components/admin/AdminAuthProvider";

export function useAdminAuth() {
  const shared = useContext(AdminAuthContext);
  const router = useRouter();
  const configured = hasFirebaseConfig();

  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(configured);

  useEffect(() => {
    if (shared !== null || !configured) return;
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
  }, [shared, configured, router]);

  async function logout() {
    const auth = getFirebaseAuth();
    await signOut(auth);
    router.replace("/login");
  }

  if (shared !== null) {
    return shared;
  }

  return { configured, user, isAdmin, authLoading, logout };
}
