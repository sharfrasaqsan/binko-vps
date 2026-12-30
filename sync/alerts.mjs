import { readFileSync } from "node:fs";
import { v2 as cloudinary } from "cloudinary";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { buildInitialKeyboard } from "./bot.mjs";

const DRY_RUN = process.argv.includes("--dry-run");
const REQUEST_TIMEOUT_MS = 15_000;

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function initFirebase(credentialsPath) {
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({
          credential: cert(serviceAccount),
        });
  return {
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

function mimeToExt(contentType) {
  if (contentType.includes("png")) return "png";
  if (contentType.includes("pdf")) return "pdf";
  return "jpg";
}

function buildSignedSlipUrl(slipPublicId) {
  return cloudinary.url(slipPublicId, {
    type: "authenticated",
    resource_type: "image",
    sign_url: true,
    secure: true,
  });
}

async function fetchSlipFile(slipPublicId) {
  const signedUrl = buildSignedSlipUrl(slipPublicId);
  const res = await fetch(signedUrl, {
    method: "GET",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch slip (${res.status} ${res.statusText})`);
  }
  const contentType = res.headers.get("content-type") || "application/octet-stream";
  const buffer = await res.arrayBuffer();
  return {
    blob: new Blob([buffer], { type: contentType }),
    ext: mimeToExt(contentType),
  };
}

async function sendTelegramDocument(
  botToken,
  chatId,
  caption,
  slipFile,
  filename,
  replyMarkup
) {
  const form = new FormData();
  form.append("chat_id", chatId);
  form.append("caption", caption);
  form.append("document", slipFile.blob, filename);
  if (replyMarkup) {
    form.append("reply_markup", JSON.stringify(replyMarkup));
  }

  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) {
    const desc = typeof body?.description === "string" ? body.description : res.statusText;
    throw new Error(`Telegram sendDocument failed (${res.status}): ${desc}`);
  }
}

async function resolveUserInfo(auth, db, uid) {
  let name = "Unknown";
  let email = "Unknown";

  try {
    const userRecord = await auth.getUser(uid);
    if (userRecord.displayName) name = userRecord.displayName;
    if (userRecord.email) email = userRecord.email;
  } catch {
    // Fallback to clients/{uid} if Auth lookup fails
  }

  if (name === "Unknown") {
    const [userSnap, clientSnap] = await Promise.all([
      db.collection("users").doc(uid).get(),
      db.collection("clients").doc(uid).get(),
    ]);
    const profileName = userSnap.get("name");
    const clientName = clientSnap.get("name");
    if (typeof profileName === "string" && profileName.trim()) {
      name = profileName.trim();
    } else if (typeof clientName === "string" && clientName.trim()) {
      name = clientName.trim();
    }
  }

  return { name, email };
}

async function resolvePlanAmount(db, planId, months, devices) {
  const planSnap = await db.collection("plans").doc(planId).get();
  if (!planSnap.exists) {
    throw new Error(`Plan "${planId}" not found`);
  }
  const prices = planSnap.get("prices");
  const base = prices && typeof prices === "object" ? prices[String(months)] : undefined;
  if (typeof base !== "number" || !Number.isFinite(base)) {
    throw new Error(`Price missing for plan "${planId}" (${months} months)`);
  }
  const extraRaw = planSnap.get("extraDevicePrice");
  const extraDevicePrice =
    typeof extraRaw === "number" && Number.isFinite(extraRaw) ? extraRaw : 0;
  return base + (devices === 3 ? extraDevicePrice * months : 0);
}

function formatCaption({
  orderId,
  uid,
  name,
  email,
  planId,
  months,
  devices,
  amount,
  paymentReference,
}) {
  return [
    "New Binko order (pending)",
    `Name: ${name}`,
    `Email: ${email}`,
    ...(orderId && orderId !== uid ? [`Order ID: ${orderId}`] : []),
    `UID: ${uid}`,
    `Plan: ${planId}`,
    `Duration: ${months} ${months === 1 ? "month" : "months"}`,
    `Connections: ${devices}`,
    `Amount: Rs ${amount}`,
    ...(paymentReference ? [`Ref: ${paymentReference}`] : []),
  ].join("\n");
}

async function main() {
  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");
  const telegramBotToken = requireEnv("TELEGRAM_BOT_TOKEN");
  const telegramChatId = requireEnv("TELEGRAM_CHAT_ID");
  const cloudName = requireEnv("CLOUDINARY_CLOUD_NAME");
  const cloudApiKey = requireEnv("CLOUDINARY_API_KEY");
  const cloudApiSecret = requireEnv("CLOUDINARY_API_SECRET");

  cloudinary.config({
    cloud_name: cloudName,
    api_key: cloudApiKey,
    api_secret: cloudApiSecret,
  });

  const { auth, db } = initFirebase(credentialsPath);
  const snapshot = await db
    .collection("orders")
    .where("status", "==", "pending")
    .get();

  const pendingDocs = snapshot.docs.filter((doc) => doc.get("notifiedAt") == null);

  if (pendingDocs.length === 0) {
    console.log("No unnotified pending orders.");
    return;
  }

  let notified = 0;
  let failed = 0;

  for (const doc of pendingDocs) {
    const orderId = doc.id;
    const rawUid = doc.get("uid");
    const uid = typeof rawUid === "string" && rawUid ? rawUid : doc.id;
    const planId = doc.get("planId");
    const paymentReference = doc.get("paymentReference");
    const months = doc.get("months");
    const rawDevices = doc.get("devices");
    const devices = rawDevices === 3 ? 3 : rawDevices === 2 ? 2 : 1;
    const slipPublicId = doc.get("slipPublicId");

    try {
      if (typeof planId !== "string" || typeof months !== "number" || typeof slipPublicId !== "string") {
        throw new Error("Order is missing required fields (planId, months, or slipPublicId)");
      }

      const [{ name, email }, amount] = await Promise.all([
        resolveUserInfo(auth, db, uid),
        resolvePlanAmount(db, planId, months, devices),
      ]);

      const caption = formatCaption({
        orderId,
        uid,
        name,
        email,
        planId,
        months,
        devices,
        amount,
        paymentReference,
      });
      const createdAtMs = doc.get("createdAt")?.toMillis?.() ?? 0;
      const replyMarkup = buildInitialKeyboard(orderId, createdAtMs);

      if (DRY_RUN) {
        console.log(
          `[dry-run] orders/${uid}:`,
          JSON.stringify({
            customerName: name,
            customerEmail: email,
            planId,
            months,
            devices,
            amount,
            slipPublicId,
            replyMarkup,
            notifiedAt: "<serverTimestamp>",
          })
        );
      } else {
        const slipFile = await fetchSlipFile(slipPublicId);
        const filename = `slip-${uid.slice(0, 8)}.${slipFile.ext}`;
        await sendTelegramDocument(
          telegramBotToken,
          telegramChatId,
          caption,
          slipFile,
          filename,
          replyMarkup
        );
        await doc.ref.set(
          {
            customerName: name,
            customerEmail: email,
            amount,
            notifiedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
        console.log(`Notified orders/${uid} (${planId}, ${months}m, Rs ${amount})`);
      }

      notified += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`Failed orders/${uid}: ${message}`);
    }
  }

  console.log(`Done. notified=${notified} failed=${failed}${DRY_RUN ? " (dry-run)" : ""}`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Fatal error: ${message}`);
  process.exit(1);
});
