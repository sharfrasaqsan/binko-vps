import { readFileSync } from "node:fs";
import { applicationDefault, cert, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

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

function initFirestore(credentialsPath) {
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app = initializeApp({
    credential: serviceAccount ? cert(serviceAccount) : applicationDefault(),
  });
  return getFirestore(app);
}

async function main() {
  const baseUrl = requireEnv("XUI_BASE_URL");
  const basePath = process.env.XUI_BASE_PATH ?? "";
  const token = requireEnv("XUI_TOKEN");
  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");
  const filterXuiName = process.env.XUI_NAME?.trim() || null;

  const db = initFirestore(credentialsPath);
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
    return;
  }

  let synced = 0;
  let failed = 0;

  for (const doc of docs) {
    const xuiName = doc.get("xuiName");
    if (typeof xuiName !== "string" || !xuiName.trim()) {
      console.warn(`Skipping clients/${doc.id}: missing xuiName`);
      continue;
    }

    try {
      const traffic = await fetchClientTraffic(baseUrl, basePath, token, xuiName.trim());

      if (DRY_RUN) {
        console.log(
          `[dry-run] clients/${doc.id} (${xuiName}):`,
          JSON.stringify({ ...traffic, updatedAt: "<serverTimestamp>" })
        );
      } else {
        await doc.ref.set(
          {
            ...traffic,
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        console.log(`Synced clients/${doc.id} (${xuiName})`);
      }
      synced += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed clients/${doc.id} (${xuiName}): ${message}`);
    }
  }

  console.log(`Done. synced=${synced} failed=${failed}${DRY_RUN ? " (dry-run)" : ""}`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Fatal error: ${message}`);
  process.exit(1);
});
