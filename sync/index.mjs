import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { processExpiryNotifications } from "./notify.mjs";

const DRY_RUN = process.argv.includes("--dry-run");
const REQUEST_TIMEOUT_MS = 15_000;

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function normalizeBasePath(rawPath) {
  const trimmed = (rawPath ?? "").trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
}

export function buildClientIpsUrls(baseUrl, basePath, xuiName) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = normalizeBasePath(basePath);
  const encoded = encodeURIComponent(xuiName);
  return [
    `${cleanBase}${cleanPath}/panel/api/inbounds/clientIps/${encoded}`,
    `${cleanBase}${cleanPath}/panel/api/clients/ips/${encoded}`,
  ];
}

export function parseClientIpsPayload(payload) {
  if (!payload || payload.success !== true) return null;

  let raw = payload.obj;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed || /^no ip record$/i.test(trimmed)) {
      return { connectedIps: [], connectedIpCount: 0 };
    }
    if (trimmed.startsWith("[")) {
      try {
        raw = JSON.parse(trimmed);
      } catch {
        raw = trimmed.split(/[\r\n,]+/);
      }
    } else {
      raw = trimmed.split(/[\r\n,]+/);
    }
  }

  const rawList = Array.isArray(raw) ? raw : [];
  const seen = new Set();
  const connectedIps = [];
  for (const entry of rawList) {
    const ip =
      typeof entry === "string"
        ? entry.trim()
        : entry && typeof entry === "object" && typeof entry.ip === "string"
          ? entry.ip.trim()
          : "";
    if (!ip || /^no ip record$/i.test(ip) || seen.has(ip)) continue;
    seen.add(ip);
    connectedIps.push(ip);
  }

  return {
    connectedIps,
    connectedIpCount: connectedIps.length,
  };
}

export async function fetchClientIps(
  baseUrl,
  basePath,
  token,
  xuiName,
  fetchFn = fetch
) {
  const urls = buildClientIpsUrls(baseUrl, basePath, xuiName);
  let lastStatus = null;

  for (const url of urls) {
    try {
      const res = await fetchFn(url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }
      const payload = await res.json();
      const parsed = parseClientIpsPayload(payload);
      if (parsed) return parsed;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`Warning: IP fetch failed for ${xuiName} (${url}): ${msg}`);
    }
  }

  if (lastStatus !== null) {
    console.warn(`Warning: IP fetch HTTP ${lastStatus} for ${xuiName}`);
  }
  return null;
}

function buildTrafficUrl(baseUrl, basePath, xuiName) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = normalizeBasePath(basePath);
  return `${cleanBase}${cleanPath}/panel/api/clients/traffic/${encodeURIComponent(xuiName)}`;
}

function parseTrafficPayload(payload, xuiName) {
  if (!payload || typeof payload !== "object") {
    throw new Error(`Invalid JSON payload for ${xuiName}`);
  }
  if (payload.success !== true || !payload.obj || typeof payload.obj !== "object") {
    const msg = typeof payload.msg === "string" && payload.msg ? payload.msg : "unknown error";
    throw new Error(`Panel returned failure for ${xuiName}: ${msg}`);
  }

  const { up, down, total, expiryTime } = payload.obj;
  const fields = { up, down, total, expiryTime };
  for (const [key, val] of Object.entries(fields)) {
    if (typeof val !== "number" || !Number.isFinite(val)) {
      throw new Error(`Invalid numeric field "${key}" in response for ${xuiName}`);
    }
  }

  return {
    upload: up,
    download: down,
    limit: total,
    expiry: expiryTime,
  };
}

async function fetchClientTraffic(baseUrl, basePath, token, xuiName) {
  const url = buildTrafficUrl(baseUrl, basePath, xuiName);
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} for ${xuiName}`);
  }

  const payload = await res.json();
  return parseTrafficPayload(payload, xuiName);
}

function buildInboundsListUrl(baseUrl, basePath) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = normalizeBasePath(basePath);
  return `${cleanBase}${cleanPath}/panel/api/inbounds/list`;
}

async function fetchInboundsList(baseUrl, basePath, token) {
  const url = buildInboundsListUrl(baseUrl, basePath);
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText} for inbounds/list`);
  }

  const payload = await res.json();
  if (!payload || payload.success !== true || !Array.isArray(payload.obj)) {
    throw new Error("Invalid inbounds/list response from panel");
  }

  return payload.obj;
}

async function syncInboundsCollection(inboundsList, db) {
  const seenIds = new Set();
  const existingSnap = await db.collection("inbounds").get();
  const existingById = new Map(existingSnap.docs.map((d) => [d.id, d.data() || {}]));

  for (const inbound of inboundsList) {
    const id = Number(inbound?.id);
    if (!Number.isInteger(id) || id <= 0) continue;
    const docId = String(id);
    seenIds.add(docId);

    const remark = typeof inbound.remark === "string" ? inbound.remark.trim() : "";
    const name = remark || `Server ${id}`;
    const panelEnabled = inbound.enable !== false;
    const protocol = typeof inbound.protocol === "string" ? inbound.protocol : "";
    const port = typeof inbound.port === "number" && Number.isFinite(inbound.port) ? inbound.port : 0;

    const existing = existingById.get(docId);
    const unchanged =
      existing &&
      existing.id === id &&
      existing.name === name &&
      existing.xuiRemark === remark &&
      existing.protocol === protocol &&
      existing.port === port &&
      (panelEnabled || existing.enable === false);

    if (unchanged) continue;

    // Preserve admin displayName & enable toggle for existing docs unless 3X-UI disables it
    const payload = {
      id,
      name,
      xuiRemark: remark,
      protocol,
      port,
      updatedAt: FieldValue.serverTimestamp(),
      ...(!existing ? { enable: panelEnabled } : {}),
      ...(!panelEnabled ? { enable: false } : {}),
    };

    if (DRY_RUN) {
      console.log(`[dry-run] inbounds/${docId}:`, JSON.stringify(payload));
    } else {
      await db.collection("inbounds").doc(docId).set(payload, { merge: true });
    }
  }

  for (const existingDoc of existingSnap.docs) {
    if (!seenIds.has(existingDoc.id)) {
      if (DRY_RUN) {
        console.log(`[dry-run] delete stale inbounds/${existingDoc.id}`);
      } else {
        await existingDoc.ref.delete();
      }
    }
  }
}

async function syncServerBandwidth(inboundsList, db) {
  const monthKey = new Date().toISOString().slice(0, 7);
  let rawTotalBytes = 0;
  for (const inbound of inboundsList) {
    const up = typeof inbound?.up === "number" && Number.isFinite(inbound.up) ? inbound.up : 0;
    const down = typeof inbound?.down === "number" && Number.isFinite(inbound.down) ? inbound.down : 0;
    rawTotalBytes += up + down;
  }
  const statsRef = db.collection("serverStats").doc(monthKey);
  const snap = await statsRef.get();

  const prevUsed = snap.exists && typeof snap.get("usedBytes") === "number" ? snap.get("usedBytes") : 0;
  const prevRaw = snap.exists ? snap.get("lastRawTotalBytes") : null;
  const delta =
    typeof prevRaw === "number" && Number.isFinite(prevRaw)
      ? rawTotalBytes >= prevRaw
        ? rawTotalBytes - prevRaw
        : rawTotalBytes
      : 0;
  const nextUsedBytes = prevUsed + delta;

  if (DRY_RUN) {
    console.log(
      `[dry-run] serverStats/${monthKey}:`,
      JSON.stringify({
        month: monthKey,
        usedBytes: nextUsedBytes,
        lastRawTotalBytes: rawTotalBytes,
        delta,
      })
    );
  } else {
    await statsRef.set(
      {
        month: monthKey,
        usedBytes: nextUsedBytes,
        lastRawTotalBytes: rawTotalBytes,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    console.log(`Synced serverStats/${monthKey} (usedBytes=${nextUsedBytes})`);
  }
}

function initFirestore(credentialsPath) {
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app = initializeApp({
    credential: serviceAccount ? cert(serviceAccount) : applicationDefault(),
  });
  return { db: getFirestore(app), messaging: getMessaging(app) };
}

export function extractLiveClientEmails(inboundsList) {
  if (!Array.isArray(inboundsList)) return null;
  const emails = new Set();
  for (const inbound of inboundsList) {
    if (Array.isArray(inbound?.clientStats)) {
      for (const stat of inbound.clientStats) {
        if (typeof stat?.email === "string" && stat.email.trim()) {
          emails.add(stat.email.trim());
        }
      }
    }
    if (typeof inbound?.settings === "string" && inbound.settings.trim()) {
      try {
        const parsed = JSON.parse(inbound.settings);
        if (Array.isArray(parsed?.clients)) {
          for (const c of parsed.clients) {
            if (typeof c?.email === "string" && c.email.trim()) {
              emails.add(c.email.trim());
            }
          }
        }
      } catch {
        // ignore malformed settings JSON
      }
    }
  }
  return emails;
}

export function extractLiveClientLimits(inboundsList) {
  if (!Array.isArray(inboundsList)) return null;
  const limits = new Map();
  for (const inbound of inboundsList) {
    if (typeof inbound?.settings === "string" && inbound.settings.trim()) {
      try {
        const parsed = JSON.parse(inbound.settings);
        if (Array.isArray(parsed?.clients)) {
          for (const c of parsed.clients) {
            const email =
              typeof c?.email === "string" ? c.email.trim() : "";
            const limitIp = Number(c?.limitIp);
            if (email && Number.isInteger(limitIp) && limitIp >= 0) {
              limits.set(email, limitIp);
            }
          }
        }
      } catch {
        // ignore malformed settings JSON
      }
    }
  }
  return limits;
}

export function shouldSyncInboundsAndPresence(inboundsList) {
  return Array.isArray(inboundsList) && inboundsList.length > 0;
}

export function mergeSyncedClientDocs(originalDocs, syncedPatchesById) {
  return originalDocs.map((doc) => {
    const patch = syncedPatchesById.get(doc.id);
    if (!patch) return doc;
    const baseData = typeof doc.data === "function" ? doc.data() || {} : {};
    const merged = { ...baseData, ...patch };
    return {
      id: doc.id,
      ref: doc.ref,
      data: () => merged,
    };
  });
}

async function main() {
  const baseUrl = requireEnv("XUI_BASE_URL");
  const basePath = process.env.XUI_BASE_PATH ?? "";
  const token = requireEnv("XUI_TOKEN");
  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");
  const filterXuiName = process.env.XUI_NAME?.trim() || null;

  const { db, messaging } = initFirestore(credentialsPath);
  const snapshot = await db.collection("clients").get();

  const docs = snapshot.docs.filter((doc) => {
    if (!filterXuiName) return true;
    return doc.get("xuiName") === filterXuiName;
  });

  if (docs.length === 0) {
    console.log(
      filterXuiName
        ? `No clients found with xuiName="${filterXuiName}".`
        : "No documents found in clients collection."
    );
  }

  let synced = 0;
  let failed = 0;

  let inboundsList = null;
  let liveClientEmails = null;
  let liveClientLimits = null;
  if (!filterXuiName) {
    try {
      const fetchedInbounds = await fetchInboundsList(baseUrl, basePath, token);
      if (shouldSyncInboundsAndPresence(fetchedInbounds)) {
        inboundsList = fetchedInbounds;
        liveClientEmails = extractLiveClientEmails(inboundsList);
        liveClientLimits = extractLiveClientLimits(inboundsList);
      } else {
        failed += 1;
        console.warn(
          "Received empty inbounds list from 3X-UI; skipping serverMissing checks, inbounds cleanup, and bandwidth sync."
        );
      }
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed inbounds/list fetch: ${message}`);
    }
  }

  const syncedPatchesById = new Map();

  for (const doc of docs) {
    const xuiName = doc.get("xuiName");
    if (typeof xuiName !== "string" || !xuiName.trim()) {
      console.warn(`Skipping clients/${doc.id}: missing xuiName`);
      continue;
    }

    const trimmedName = xuiName.trim();
    if (liveClientEmails && !liveClientEmails.has(trimmedName)) {
      if (doc.get("serverMissing") !== true) {
        if (DRY_RUN) {
          console.log(`[dry-run] clients/${doc.id} (${trimmedName}): serverMissing=true`);
        } else {
          await doc.ref.set(
            { serverMissing: true, updatedAt: FieldValue.serverTimestamp() },
            { merge: true }
          );
          console.warn(`Marked clients/${doc.id} (${trimmedName}) serverMissing=true`);
        }
        syncedPatchesById.set(doc.id, { serverMissing: true });
      }
      continue;
    }

    try {
      const [traffic, ipInfo] = await Promise.all([
        fetchClientTraffic(baseUrl, basePath, token, trimmedName),
        fetchClientIps(baseUrl, basePath, token, trimmedName),
      ]);
      const existingPaidUntil = doc.get("paidUntil");
      const shouldSyncPaidUntil =
        typeof existingPaidUntil === "number" &&
        traffic.expiry > 0 &&
        existingPaidUntil !== traffic.expiry;

      const liveDevices = liveClientLimits?.get(trimmedName);
      const shouldSyncDevices =
        typeof liveDevices === "number" && doc.get("devices") !== liveDevices;

      const payload = {
        ...traffic,
        ...(shouldSyncPaidUntil ? { paidUntil: traffic.expiry } : {}),
        ...(shouldSyncDevices ? { devices: liveDevices } : {}),
        ...(ipInfo ?? {}),
        serverMissing: false,
      };

      if (DRY_RUN) {
        console.log(
          `[dry-run] clients/${doc.id} (${xuiName}):`,
          JSON.stringify({ ...payload, updatedAt: "<serverTimestamp>" })
        );
      } else {
        await doc.ref.set(
          {
            ...payload,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        console.log(`Synced clients/${doc.id} (${xuiName})`);
      }
      syncedPatchesById.set(doc.id, payload);
      synced += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed clients/${doc.id} (${xuiName}): ${message}`);
    }
  }

  if (!filterXuiName && shouldSyncInboundsAndPresence(inboundsList)) {
    try {
      await syncInboundsCollection(inboundsList, db);
      await syncServerBandwidth(inboundsList, db);
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed inbounds/serverStats sync: ${message}`);
    }
  }

  if (!filterXuiName) {
    try {
      const mergedDocs = mergeSyncedClientDocs(snapshot.docs, syncedPatchesById);
      const notifyRes = await processExpiryNotifications({
        db,
        messaging,
        clientDocs: mergedDocs,
        dryRun: DRY_RUN,
      });
      if (notifyRes.sent > 0) {
        console.log(`Push notifications sent=${notifyRes.sent}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Expiry push notification warning: ${message}`);
    }

    if (!DRY_RUN) {
      await db
        .collection("serverStats")
        .doc("health")
        .set({ lastSyncAt: FieldValue.serverTimestamp() }, { merge: true })
        .catch(() => {});
    }
  }

  console.log(`Done. synced=${synced} failed=${failed}${DRY_RUN ? " (dry-run)" : ""}`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

const isMainModule =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMainModule) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Fatal error: ${message}`);
    process.exit(1);
  });
}
