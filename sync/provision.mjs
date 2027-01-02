import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";

export const MONTH_MS = 30 * 24 * 60 * 60 * 1000;
export const BYTES_PER_GB = 1024 ** 3;
const REQUEST_TIMEOUT_MS = 15_000;

function requireEnv(name, env = process.env) {
  const value = env[name]?.trim();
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

export function createXuiClient({
  baseUrl,
  basePath = "",
  token,
  fetchImpl = fetch,
}) {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = normalizeBasePath(basePath);

  async function request(method, path, body) {
    const url = `${cleanBase}${cleanPath}${path}`;
    const res = await fetchImpl(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const json = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, json };
  }

  return {
    async getInbound(inboundId) {
      const res = await request("GET", `/panel/api/inbounds/get/${inboundId}`);
      if (!res.ok || !res.json?.success || !res.json?.obj) {
        throw new Error(`Failed to fetch inbound ${inboundId}: HTTP ${res.status}`);
      }
      return res.json.obj;
    },

    async getClient(email) {
      const res = await request(
        "GET",
        `/panel/api/clients/get/${encodeURIComponent(email)}`
      );
      if (res.status === 404 || (res.ok && res.json?.success === false)) {
        return null;
      }
      if (!res.ok || !res.json?.success || !res.json?.obj) {
        throw new Error(`Failed to fetch client ${email}: HTTP ${res.status}`);
      }
      return res.json.obj;
    },

    async getClientTraffic(email) {
      const res = await request(
        "GET",
        `/panel/api/clients/traffic/${encodeURIComponent(email)}`
      );
      if (res.status === 404 || (res.ok && res.json?.success === false)) {
        return null;
      }
      if (!res.ok || !res.json?.success || !res.json?.obj) {
        throw new Error(`Failed to fetch traffic for ${email}: HTTP ${res.status}`);
      }
      return res.json.obj;
    },

    async addClient(client, inboundIds) {
      const res = await request("POST", "/panel/api/clients/add", {
        client,
        inboundIds,
      });
      if (!res.ok || !res.json?.success) {
        const msg = res.json?.msg || `HTTP ${res.status}`;
        throw new Error(`Failed to add client ${client.email}: ${msg}`);
      }
      return res.json;
    },

    async updateClient(email, clientPayload) {
      const res = await request(
        "POST",
        `/panel/api/clients/update/${encodeURIComponent(email)}`,
        clientPayload
      );
      if (!res.ok || !res.json?.success) {
        const msg = res.json?.msg || `HTTP ${res.status}`;
        throw new Error(`Failed to update client ${email}: ${msg}`);
      }
      return res.json;
    },

    async resetClientTraffic(email) {
      const res = await request(
        "POST",
        `/panel/api/clients/resetTraffic/${encodeURIComponent(email)}`
      );
      if (!res.ok || !res.json?.success) {
        const msg = res.json?.msg || `HTTP ${res.status}`;
        throw new Error(`Failed to reset traffic for ${email}: ${msg}`);
      }
      return res.json;
    },

    async deleteClient(email, inboundId, uuid, options = {}) {
      const res = await request(
        "POST",
        `/panel/api/clients/delete/${encodeURIComponent(email)}`
      );
      if (res.ok && res.json?.success) {
        return res.json;
      }
      if (res.status === 404 && inboundId && uuid) {
        const fallback = await request(
          "POST",
          `/panel/api/inbounds/${inboundId}/delClient/${encodeURIComponent(uuid)}`
        );
        if (fallback.ok && fallback.json?.success) {
          return fallback.json;
        }
        if (fallback.status === 404) {
          return { success: true, alreadyDeleted: true };
        }
        const fbMsg = fallback.json?.msg || `HTTP ${fallback.status}`;
        throw new Error(`Failed to delete client ${email}: ${fbMsg}`);
      }
      if (res.status === 404) {
        if (options.confirmedExists === true) {
          throw new Error(
            `Failed to delete client ${email}: delete endpoint returned 404 and fallback inboundId/uuid is missing`
          );
        }
        return { success: true, alreadyDeleted: true };
      }
      const msg = res.json?.msg || `HTTP ${res.status}`;
      throw new Error(`Failed to delete client ${email}: ${msg}`);
    },

    async getClientLinks(email) {
      const res = await request(
        "GET",
        `/panel/api/clients/links/${encodeURIComponent(email)}`
      );
      if (!res.ok || !res.json?.success || !Array.isArray(res.json?.obj)) {
        const msg = res.json?.msg || `HTTP ${res.status}`;
        throw new Error(`Failed to fetch links for ${email}: ${msg}`);
      }
      return res.json.obj;
    },
  };
}

export function extractTemplateSettings(inbound) {
  let settings = inbound?.settings;
  if (typeof settings === "string") {
    try {
      settings = JSON.parse(settings);
    } catch {
      settings = null;
    }
  }
  const firstClient = Array.isArray(settings?.clients)
    ? settings.clients[0]
    : null;

  const template = {};
  if (typeof firstClient?.flow === "string" && firstClient.flow) {
    template.flow = firstClient.flow;
  }
  return template;
}

async function resolveDisplayName(auth, uid, existingName) {
  if (typeof existingName === "string" && existingName.trim()) {
    return existingName.trim();
  }
  try {
    const userRecord = await auth.getUser(uid);
    if (userRecord?.displayName?.trim()) {
      return userRecord.displayName.trim();
    }
  } catch {
    // ignore auth lookup failure
  }
  return null;
}

function serverTimestampOrNow(serverTimestampFn) {
  return typeof serverTimestampFn === "function"
    ? serverTimestampFn()
    : FieldValue.serverTimestamp();
}

export async function sendTelegramMessage(
  botToken,
  chatId,
  text,
  fetchImpl = fetch
) {
  const res = await fetchImpl(
    `https://api.telegram.org/bot${botToken}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }
  );
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.ok) {
    const desc =
      typeof body?.description === "string" ? body.description : res.statusText;
    throw new Error(`Telegram sendMessage failed (${res.status}): ${desc}`);
  }
}

export function buildNewXuiName({ email, uid, orderId, targetClientId }) {
  const rawLocal =
    typeof email === "string" && email.includes("@") ? email.split("@")[0] : "";
  const cleaned = rawLocal
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 24);
  if (cleaned) {
    return `${cleaned}-${uid.slice(0, 4)}`;
  }
  return orderId === uid && !targetClientId
    ? `b-${uid.slice(0, 10)}`
    : `b-${uid.slice(0, 8)}-${orderId.slice(0, 6)}`;
}

async function resolveUserEmail(auth, uid, orderData) {
  if (typeof orderData?.customerEmail === "string" && orderData.customerEmail.includes("@")) {
    return orderData.customerEmail.trim();
  }
  if (!auth || typeof auth.getUser !== "function") return null;
  try {
    const userRecord = await auth.getUser(uid);
    if (typeof userRecord?.email === "string" && userRecord.email.includes("@")) {
      return userRecord.email.trim();
    }
  } catch {
    // ignore Auth lookup failure
  }
  return null;
}

async function notifyOrderFailed({
  notifyFailure,
  auth,
  uid,
  orderData,
  clientName,
  planId,
  amount,
  errorMessage,
  log,
}) {
  if (typeof notifyFailure !== "function") return;
  try {
    const resolvedName =
      (typeof clientName === "string" && clientName.trim()) ||
      (typeof orderData?.customerName === "string" &&
        orderData.customerName.trim()) ||
      (await resolveDisplayName(auth, uid, null)) ||
      uid;
    const planLabel = typeof planId === "string" && planId ? planId : "Unknown";
    const resolvedAmount =
      typeof amount === "number"
        ? amount
        : typeof orderData?.amount === "number"
        ? orderData.amount
        : null;
    const amountLabel =
      resolvedAmount !== null ? `Rs ${resolvedAmount}` : "Unknown";

    const text = [
      "Binko provisioning failed",
      `Customer: ${resolvedName}`,
      `Plan: ${planLabel}`,
      `Amount: ${amountLabel}`,
      `Error: ${errorMessage}`,
    ].join("\n");

    await notifyFailure(text);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error(`Failed to send Telegram failure alert for orders/${uid}: ${msg}`);
  }
}

export async function processApprovedOrders({
  db,
  auth,
  xui,
  inboundId,
  dryRun = false,
  now = Date.now(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
  notifyFailure = null,
  log = console,
}) {
  const ordersSnap = await db
    .collection("orders")
    .where("status", "==", "approved")
    .get();

  let processed = 0;
  let failed = 0;

  for (const orderDoc of ordersSnap.docs) {
    const orderId = orderDoc.id;
    const orderData = orderDoc.data();
    const uid =
      typeof orderData?.uid === "string" && orderData.uid
        ? orderData.uid
        : orderDoc.id;
    const targetClientId =
      typeof orderData?.targetClientId === "string" &&
      orderData.targetClientId.trim()
        ? orderData.targetClientId.trim()
        : null;
    const clientDocId = targetClientId || orderId;
    const planId = orderData?.planId;
    const months = orderData?.months;
    const devices =
      orderData?.devices === 3 ? 3 : orderData?.devices === 2 ? 2 : 1;
    let resolvedAmount = null;
    let resolvedClientName = null;

    try {
      if (
        typeof planId !== "string" ||
        !planId ||
        typeof months !== "number" ||
        months < 1 ||
        months > 3
      ) {
        throw new Error("Invalid order planId or months");
      }

      const planSnap = await db.collection("plans").doc(planId).get();
      if (!planSnap.exists) {
        throw new Error(`Plan "${planId}" not found`);
      }
      const planData = planSnap.data();
      const gb = planData?.gb;
      const prices = planData?.prices;
      const basePrice =
        prices && typeof prices === "object" ? prices[String(months)] : undefined;
      const extraDevicePrice =
        typeof planData?.extraDevicePrice === "number" &&
        Number.isFinite(planData.extraDevicePrice)
          ? planData.extraDevicePrice
          : 0;

      if (typeof gb !== "number" || gb < 0) {
        throw new Error(`Invalid gb on plan "${planId}"`);
      }
      if (typeof basePrice !== "number" || !Number.isFinite(basePrice)) {
        throw new Error(`Missing price for plan "${planId}" (${months} months)`);
      }

      const userSnap = await db.collection("users").doc(uid).get();
      const isPersonalOrder =
        orderData?.isPersonal === true ||
        (userSnap.exists && userSnap.data()?.isPersonal === true);

      const amount = isPersonalOrder
        ? 0
        : basePrice + (devices === 3 ? extraDevicePrice * months : 0);
      resolvedAmount = amount;

      const clientRef = db.collection("clients").doc(clientDocId);
      const clientSnap = await clientRef.get();
      const clientData = clientSnap.exists ? clientSnap.data() : null;
      if (
        targetClientId &&
        clientSnap.exists &&
        clientData?.uid &&
        clientData.uid !== uid
      ) {
        throw new Error("Target subscription does not belong to order user");
      }
      resolvedClientName =
        typeof clientData?.name === "string" ? clientData.name : null;

      const existingXuiName =
        typeof clientData?.xuiName === "string" && clientData.xuiName.trim()
          ? clientData.xuiName.trim()
          : null;
      const currentPaidUntil =
        typeof clientData?.paidUntil === "number" ? clientData.paidUntil : null;
      const currentPlanId =
        typeof clientData?.planId === "string" ? clientData.planId : null;

      // Different plan is only allowed after the current paid plan expires
      if (
        currentPaidUntil !== null &&
        currentPaidUntil > now &&
        currentPlanId &&
        currentPlanId !== planId
      ) {
        const msg =
          "Cannot switch to a different plan before the current plan expires.";
        if (dryRun) {
          log.log(`[dry-run] orders/${orderId}: would fail (${msg})`);
        } else {
          await orderDoc.ref.set(
            { status: "failed", error: msg },
            { merge: true }
          );
          await notifyOrderFailed({
            notifyFailure,
            auth,
            uid,
            orderData,
            clientName: resolvedClientName,
            planId,
            amount: resolvedAmount,
            errorMessage: msg,
            log,
          });
        }
        failed += 1;
        continue;
      }

      const quotaBytes = gb * BYTES_PER_GB;
      const isEarlySamePlanRenewal =
        currentPaidUntil !== null &&
        currentPaidUntil > now &&
        currentPlanId === planId;

      if (
        isEarlySamePlanRenewal &&
        typeof clientData?.devices === "number" &&
        devices !== clientData.devices
      ) {
        const msg =
          "Cannot change number of connections before the current plan expires.";
        if (dryRun) {
          log.log(`[dry-run] orders/${orderId}: would fail (${msg})`);
        } else {
          await orderDoc.ref.set(
            { status: "failed", error: msg },
            { merge: true }
          );
          await notifyOrderFailed({
            notifyFailure,
            auth,
            uid,
            orderData,
            clientName: resolvedClientName,
            planId,
            amount: resolvedAmount,
            errorMessage: msg,
            log,
          });
        }
        failed += 1;
        continue;
      }

      const effectiveDevices =
        isEarlySamePlanRenewal && typeof clientData?.devices === "number"
          ? clientData.devices
          : devices;

      let targetXuiName = existingXuiName;
      if (!targetXuiName) {
        const email = await resolveUserEmail(auth, uid, orderData);
        const candidate = buildNewXuiName({
          email,
          uid,
          orderId,
          targetClientId,
        });
        const dupSnap = await db
          .collection("clients")
          .where("xuiName", "==", candidate)
          .get();
        const usedByOtherClient = dupSnap.docs.some(
          (d) => d.id !== clientDocId
        );
        targetXuiName = usedByOtherClient
          ? `${candidate}-${orderId.slice(0, 4)}`
          : candidate;
      }

      let isEarlyUsedUp = false;
      if (isEarlySamePlanRenewal && quotaBytes > 0) {
        const liveTraffic = await xui.getClientTraffic(targetXuiName);
        if (liveTraffic) {
          const liveUsed =
            (typeof liveTraffic.up === "number" ? liveTraffic.up : 0) +
            (typeof liveTraffic.down === "number" ? liveTraffic.down : 0);
          isEarlyUsedUp = liveUsed >= quotaBytes;
        }
      }

      const unusedFullLaterPeriods = isEarlyUsedUp
        ? Math.max(0, Math.ceil((currentPaidUntil - now) / MONTH_MS) - 1)
        : 0;

      const newPaidUntil = isEarlySamePlanRenewal
        ? isEarlyUsedUp
          ? now + (unusedFullLaterPeriods + months) * MONTH_MS
          : currentPaidUntil + months * MONTH_MS
        : now + months * MONTH_MS;

      const shouldResetTraffic = !isEarlySamePlanRenewal || isEarlyUsedUp;
      const periodStart =
        isEarlySamePlanRenewal && !isEarlyUsedUp
          ? typeof clientData?.periodStart === "number"
            ? clientData.periodStart
            : now
          : now;
      const lastResetPeriod =
        isEarlySamePlanRenewal && !isEarlyUsedUp
          ? Math.floor((now - periodStart) / MONTH_MS)
          : 0;

      const orderInboundId =
        Number.isInteger(orderData.inboundId) && orderData.inboundId > 0
          ? orderData.inboundId
          : null;
      const clientInboundId =
        Number.isInteger(clientData?.inboundId) && clientData.inboundId > 0
          ? clientData.inboundId
          : null;
      const effectiveInboundId = clientInboundId ?? orderInboundId ?? inboundId;

      if (dryRun) {
        log.log(
          `[dry-run] orders/${orderId}:`,
          JSON.stringify({
            action: existingXuiName ? "renew_or_apply" : "create_or_update",
            xuiName: targetXuiName,
            inboundId: effectiveInboundId,
            planId,
            months,
            devices: effectiveDevices,
            amount,
            quotaBytes,
            paidUntil: newPaidUntil,
            resetTraffic: shouldResetTraffic,
          })
        );
        processed += 1;
        continue;
      }

      // Claim order as processing in a transaction to prevent duplicate runs
      const claimed = await db.runTransaction(async (tx) => {
        const fresh = await tx.get(orderDoc.ref);
        if (!fresh.exists || fresh.data()?.status !== "approved") {
          return false;
        }
        tx.set(orderDoc.ref, { status: "processing" }, { merge: true });
        return true;
      });

      if (!claimed) {
        continue;
      }

      const existingRemote = await xui.getClient(targetXuiName);
      const createdNewRemote = !existingRemote;

      if (createdNewRemote) {
        const inbound = await xui.getInbound(effectiveInboundId);
        const template = extractTemplateSettings(inbound);
        await xui.addClient(
          {
            ...template,
            email: targetXuiName,
            totalGB: quotaBytes,
            expiryTime: newPaidUntil,
            limitIp: effectiveDevices,
            limitHwid: effectiveDevices,
            tgId: 0,
            enable: true,
          },
          [effectiveInboundId]
        );
      } else {
        await xui.updateClient(targetXuiName, {
          ...existingRemote,
          email: targetXuiName,
          totalGB: quotaBytes,
          expiryTime: newPaidUntil,
          limitIp: effectiveDevices,
          limitHwid: effectiveDevices,
          enable: true,
        });
        if (shouldResetTraffic) {
          await xui.resetClientTraffic(targetXuiName);
        }
      }

      let v2rayUrl =
        !createdNewRemote &&
        typeof clientData?.v2rayUrl === "string" &&
        clientData.v2rayUrl
          ? clientData.v2rayUrl
          : null;
      if (createdNewRemote || !v2rayUrl) {
        const links = await xui.getClientLinks(targetXuiName);
        v2rayUrl = links[0] ?? null;
      }

      const displayName = await resolveDisplayName(auth, uid, clientData?.name);
      const clientUpdate = {
        uid,
        xuiName: targetXuiName,
        inboundId: effectiveInboundId,
        planId,
        devices: effectiveDevices,
        paidUntil: newPaidUntil,
        limit: quotaBytes,
        expiry: newPaidUntil,
        periodStart,
        lastResetPeriod,
        serverMissing: false,
        manualOverride: false,
        pendingPanelSync: false,
        ...(v2rayUrl ? { v2rayUrl } : {}),
        ...(displayName ? { name: displayName } : {}),
        ...(shouldResetTraffic ? { upload: 0, download: 0 } : {}),
        updatedAt: serverTimestampOrNow(serverTimestamp),
      };

      await clientRef.set(clientUpdate, { merge: true });

      const ts = serverTimestampOrNow(serverTimestamp);
      await db.collection("orderHistory").add({
        ...orderData,
        orderId,
        clientId: clientDocId,
        uid,
        amount,
        ...(isPersonalOrder ? { isPersonal: true } : {}),
        status: "completed",
        completedAt: ts,
      });

      await orderDoc.ref.set(
        {
          amount,
          ...(isPersonalOrder ? { isPersonal: true } : {}),
          clientId: clientDocId,
          status: "completed",
          completedAt: ts,
        },
        { merge: true }
      );

      log.log(`Provisioned orders/${orderId} -> clients/${clientDocId} (${targetXuiName}, ${planId}, ${months}m)`);
      processed += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      log.error(`Failed orders/${orderId}: ${message}`);
      if (!dryRun) {
        await orderDoc.ref
          .set({ status: "failed", error: message }, { merge: true })
          .catch(() => {});
        await notifyOrderFailed({
          notifyFailure,
          auth,
          uid,
          orderData,
          clientName: resolvedClientName,
          planId,
          amount: resolvedAmount,
          errorMessage: message,
          log,
        });
      }
    }
  }

  return { processed, failed };
}

export async function processPeriodicResets({
  db,
  xui,
  dryRun = false,
  now = Date.now(),
  serverTimestamp = () => FieldValue.serverTimestamp(),
  log = console,
}) {
  const clientsSnap = await db.collection("clients").get();
  let resetCount = 0;
  let failed = 0;

  for (const clientDoc of clientsSnap.docs) {
    const data = clientDoc.data();
    const xuiName = data?.xuiName;
    const paidUntil = data?.paidUntil;
    const periodStart = data?.periodStart;

    // Only reset clients created or renewed through an order (have paidUntil & periodStart)
    // and not locked by manualOverride
    if (
      data?.manualOverride === true ||
      typeof xuiName !== "string" ||
      !xuiName.trim() ||
      typeof paidUntil !== "number" ||
      typeof periodStart !== "number" ||
      paidUntil <= now
    ) {
      continue;
    }

    const currentPeriod = Math.floor((now - periodStart) / MONTH_MS);
    const lastResetPeriod =
      typeof data?.lastResetPeriod === "number" ? data.lastResetPeriod : 0;

    if (currentPeriod <= lastResetPeriod) {
      continue;
    }

    try {
      if (dryRun) {
        log.log(
          `[dry-run] resetTraffic clients/${clientDoc.id} (${xuiName}) period=${currentPeriod}`
        );
      } else {
        await xui.resetClientTraffic(xuiName.trim());
        await clientDoc.ref.set(
          {
            lastResetPeriod: currentPeriod,
            upload: 0,
            download: 0,
            updatedAt: serverTimestampOrNow(serverTimestamp),
          },
          { merge: true }
        );
        log.log(
          `Reset 30-day traffic for clients/${clientDoc.id} (${xuiName}) period=${currentPeriod}`
        );
      }
      resetCount += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      log.error(`Failed 30-day reset for clients/${clientDoc.id}: ${message}`);
    }
  }

  return { resetCount, failed };
}

export async function processAdminClientEdits({
  db,
  xui,
  dryRun = false,
  serverTimestamp = () => FieldValue.serverTimestamp(),
  log = console,
}) {
  const editsSnap = await db
    .collection("clientEdits")
    .where("status", "==", "pending")
    .get();

  let applied = 0;
  let failed = 0;

  for (const editDoc of editsSnap.docs) {
    const editData = editDoc.data();
    const clientId =
      typeof editData?.clientId === "string" && editData.clientId.trim()
        ? editData.clientId.trim()
        : editDoc.id;

    try {
      const clientRef = db.collection("clients").doc(clientId);
      const clientSnap = await clientRef.get();
      if (!clientSnap.exists) {
        throw new Error(`Client "${clientId}" not found`);
      }
      const clientData = clientSnap.data();
      const xuiName = clientData?.xuiName;
      if (typeof xuiName !== "string" || !xuiName.trim()) {
        throw new Error(`Client "${clientId}" has no xuiName`);
      }

      const planId =
        typeof editData.planId === "string" && editData.planId.trim()
          ? editData.planId.trim()
          : clientData.planId || "p150";
      const devices =
        editData.devices === 3 ? 3 : editData.devices === 2 ? 2 : 1;
      const limit =
        typeof editData.limit === "number" && editData.limit >= 0
          ? editData.limit
          : 0;
      const expiry =
        typeof editData.expiry === "number" && editData.expiry >= 0
          ? editData.expiry
          : 0;
      const manualOverride = Boolean(editData.manualOverride);

      if (dryRun) {
        log.log(
          `[dry-run] clientEdits/${clientId} (${xuiName}):`,
          JSON.stringify({ planId, devices, limit, expiry, manualOverride })
        );
        applied += 1;
        continue;
      }

      const existingRemote = await xui.getClient(xuiName.trim());
      if (!existingRemote) {
        throw new Error(`3X-UI client "${xuiName}" not found`);
      }

      await xui.updateClient(xuiName.trim(), {
        ...existingRemote,
        email: xuiName.trim(),
        totalGB: limit,
        expiryTime: expiry,
        limitIp: devices,
        limitHwid: devices,
        enable: true,
      });

      const ts = serverTimestampOrNow(serverTimestamp);
      await clientRef.set(
        {
          planId,
          devices,
          limit,
          expiry,
          paidUntil: expiry,
          manualOverride,
          pendingPanelSync: false,
          serverMissing: false,
          updatedAt: ts,
        },
        { merge: true }
      );

      await editDoc.ref.set(
        { status: "applied", appliedAt: ts },
        { merge: true }
      );

      log.log(`Applied clientEdits/${clientId} (${xuiName})`);
      applied += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      log.error(`Failed clientEdits/${clientId}: ${message}`);
      if (!dryRun) {
        await editDoc.ref
          .set({ status: "failed", error: message }, { merge: true })
          .catch(() => {});
      }
    }
  }

  return { applied, failed };
}

export async function processClientDeletions({
  db,
  xui,
  dryRun = false,
  serverTimestamp = () => FieldValue.serverTimestamp(),
  log = console,
}) {
  const snap = await db
    .collection("clientDeletions")
    .where("status", "==", "pending")
    .get();

  let deleted = 0;
  let failed = 0;

  for (const delDoc of snap.docs) {
    const clientId = delDoc.id;
    const delData = delDoc.data() || {};
    try {
      const clientRef = db.collection("clients").doc(clientId);
      const clientSnap = await clientRef.get();
      const clientData = clientSnap.exists ? clientSnap.data() : null;
      const xuiName =
        (typeof clientData?.xuiName === "string" && clientData.xuiName.trim()) ||
        (typeof delData.xuiName === "string" && delData.xuiName.trim()) ||
        "";
      const inboundId =
        typeof clientData?.inboundId === "number" ? clientData.inboundId : null;

      if (dryRun) {
        log.log(`[dry-run] clientDeletions/${clientId}: delete ${xuiName || clientId}`);
        deleted += 1;
        continue;
      }

      if (xuiName && typeof xui.deleteClient === "function") {
        if (typeof xui.getClient === "function") {
          const remote = await xui.getClient(xuiName);
          if (remote) {
            await xui.deleteClient(xuiName, inboundId, remote?.id, {
              confirmedExists: true,
            });
          }
        } else {
          await xui.deleteClient(xuiName, inboundId, undefined, {
            confirmedExists: false,
          });
        }
      }

      if (clientSnap.exists) {
        await clientRef.delete();
      }
      await delDoc.ref.set(
        {
          status: "completed",
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      log.log(`Deleted client ${clientId} (${xuiName || "no xuiName"})`);
      deleted += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      log.error(`Failed clientDeletions/${clientId}: ${message}`);
      if (!dryRun) {
        await delDoc.ref
          .set({ status: "failed", error: message }, { merge: true })
          .catch(() => {});
      }
    }
  }

  return { deleted, failed };
}

function initFirebase(credentialsPath) {
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({ credential: cert(serviceAccount) });
  return {
    auth: getAuth(app),
    db: getFirestore(app),
  };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const baseUrl = requireEnv("XUI_BASE_URL");
  const basePath = process.env.XUI_BASE_PATH ?? "";
  const token = requireEnv("XUI_TOKEN");
  const inboundIdRaw = process.env.XUI_INBOUND_ID?.trim() || "1";
  const inboundId = Number(inboundIdRaw);
  if (!Number.isInteger(inboundId) || inboundId <= 0) {
    throw new Error(`Invalid XUI_INBOUND_ID: ${inboundIdRaw}`);
  }
  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");

  const { auth, db } = initFirebase(credentialsPath);
  const xui = createXuiClient({ baseUrl, basePath, token });
  const telegramBotToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
  const telegramChatId = process.env.TELEGRAM_CHAT_ID?.trim() || "";
  const notifyFailure =
    telegramBotToken && telegramChatId
      ? (text) => sendTelegramMessage(telegramBotToken, telegramChatId, text)
      : null;

  const orderResult = await processApprovedOrders({
    db,
    auth,
    xui,
    inboundId,
    dryRun,
    notifyFailure,
  });

  const shouldCheckResets = new Date().getUTCMinutes() % 15 === 0;
  const resetResult = shouldCheckResets
    ? await processPeriodicResets({
        db,
        xui,
        dryRun,
      })
    : { resetCount: 0, failed: 0 };

  const deleteResult = await processClientDeletions({
    db,
    xui,
    dryRun,
  });

  const editResult = await processAdminClientEdits({
    db,
    xui,
    dryRun,
  });

  const didMutate =
    orderResult.processed +
      resetResult.resetCount +
      deleteResult.deleted +
      editResult.applied >
    0;
  if (!dryRun && didMutate) {
    await db
      .collection("serverStats")
      .doc("health")
      .set({ lastProvisionAt: FieldValue.serverTimestamp() }, { merge: true })
      .catch(() => {});
  }

  console.log(
    `Done. orders=${orderResult.processed} resets=${resetResult.resetCount} deletions=${deleteResult.deleted} edits=${editResult.applied} failed=${
      orderResult.failed + resetResult.failed + deleteResult.failed + editResult.failed
    }${dryRun ? " (dry-run)" : ""}`
  );

  if (
    orderResult.failed + resetResult.failed + deleteResult.failed + editResult.failed >
    0
  ) {
    process.exitCode = 1;
  }
}

const isEntrypoint =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  main().catch((err) => {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Fatal error: ${message}`);
    process.exit(1);
  });
}
