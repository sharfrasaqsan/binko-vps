const DAY_MS = 24 * 60 * 60 * 1000;

export const EXPIRY_THRESHOLDS = [
  { key: "expired", maxMsLeft: 0 },
  { key: "1d", maxMsLeft: 1 * DAY_MS },
  { key: "3d", maxMsLeft: 3 * DAY_MS },
  { key: "7d", maxMsLeft: 7 * DAY_MS },
];

export function pickExpiryStage(msLeft) {
  for (const item of EXPIRY_THRESHOLDS) {
    if (msLeft <= item.maxMsLeft) return item.key;
  }
  return null;
}

export function buildExpiryMessage(stage, xuiName) {
  const label = xuiName ? ` (${xuiName})` : "";
  switch (stage) {
    case "expired":
      return {
        title: "Binko connection expired",
        body: `Your connection${label} has expired. Renew or delete it from your Dashboard.`,
      };
    case "1d":
      return {
        title: "Binko expires in 1 day",
        body: `Your connection${label} expires within 24 hours. Renew on Plans to stay connected.`,
      };
    case "3d":
      return {
        title: "Binko expires in 3 days",
        body: `Your connection${label} expires in 3 days. Renew anytime to add time.`,
      };
    case "7d":
      return {
        title: "Binko expires in 7 days",
        body: `Your connection${label} expires in 7 days.`,
      };
    default:
      return null;
  }
}

export async function processExpiryNotifications({
  db,
  messaging,
  clientDocs,
  now = Date.now(),
  dryRun = false,
  log = console,
}) {
  if (!messaging) return { sent: 0, skipped: 0, failed: 0 };

  const docs = Array.isArray(clientDocs)
    ? clientDocs
    : (await db.collection("clients").get()).docs;
  const tokenCache = new Map();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const docSnap of docs) {
    const data = docSnap.data() || {};
    if (data.serverMissing === true) {
      skipped += 1;
      continue;
    }

    const expiryMs =
      typeof data.paidUntil === "number" && data.paidUntil > 0
        ? data.paidUntil
        : typeof data.expiry === "number" && data.expiry > 0
          ? data.expiry
          : 0;

    if (!expiryMs) {
      skipped += 1;
      continue;
    }

    const stage = pickExpiryStage(expiryMs - now);
    if (!stage) {
      skipped += 1;
      continue;
    }

    const prevExpiryMs =
      typeof data.notifiedExpiryMs === "number" ? data.notifiedExpiryMs : 0;
    const prevStages =
      prevExpiryMs === expiryMs && Array.isArray(data.notifiedStages)
        ? data.notifiedStages
        : [];

    if (prevStages.includes(stage)) {
      skipped += 1;
      continue;
    }

    const ownerUid =
      (typeof data.uid === "string" && data.uid.trim()) || docSnap.id;
    let token;
    if (tokenCache.has(ownerUid)) {
      token = tokenCache.get(ownerUid);
    } else {
      const tokenSnap = await db.collection("pushTokens").doc(ownerUid).get();
      const rawToken = tokenSnap.exists ? tokenSnap.data()?.token : null;
      token =
        typeof rawToken === "string" && rawToken.trim()
          ? rawToken.trim()
          : null;
      tokenCache.set(ownerUid, token);
    }
    if (!token) {
      skipped += 1;
      continue;
    }

    const msg = buildExpiryMessage(stage, data.xuiName);
    if (!msg) {
      skipped += 1;
      continue;
    }

    if (dryRun) {
      log.log(`[dry-run] notify ${ownerUid} (${docSnap.id}): ${stage}`);
      sent += 1;
      continue;
    }

    try {
      await messaging.send({
        token,
        notification: msg,
        webpush: { fcmOptions: { link: "/" } },
      });
      await docSnap.ref.set(
        {
          notifiedExpiryMs: expiryMs,
          notifiedStages: [...prevStages, stage],
        },
        { merge: true }
      );
      sent += 1;
    } catch (err) {
      failed += 1;
      const code = err?.code || err?.errorInfo?.code || "";
      if (code === "messaging/registration-token-not-registered") {
        tokenCache.set(ownerUid, null);
        await db.collection("pushTokens").doc(ownerUid).delete().catch(() => {});
      }
      const errMsg = err instanceof Error ? err.message : String(err);
      log.warn(`Push failed for ${ownerUid} (${docSnap.id}): ${errMsg}`);
    }
  }

  return { sent, skipped, failed };
}
