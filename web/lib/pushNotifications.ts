"use client";

import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import { getMessaging, getToken, isSupported } from "firebase/messaging";
import { getFirebaseApp, getFirebaseDb } from "@/lib/firebase";

export function hasVapidKey(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim());
}

export async function registerWebPushToken(uid: string): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return false;
  }
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY?.trim();
  if (!vapidKey) return false;

  const supported = await isSupported().catch(() => false);
  if (!supported) return false;

  const permission =
    Notification.permission === "granted"
      ? "granted"
      : await Notification.requestPermission();
  if (permission !== "granted") return false;

  const registration = await navigator.serviceWorker.ready;
  const messaging = getMessaging(getFirebaseApp());
  const token = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });
  if (!token) return false;

  const db = getFirebaseDb();
  await setDoc(doc(db, "pushTokens", uid), {
    uid,
    token,
    updatedAt: serverTimestamp(),
  });
  return true;
}
