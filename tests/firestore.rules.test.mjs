import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from "firebase/firestore";

const PROJECT_ID = "binko-rules-test";

function getEmulatorHostAndPort() {
  const envHost = process.env.FIRESTORE_EMULATOR_HOST;
  if (envHost) {
    const [host, portStr] = envHost.split(":");
    return { host, port: Number(portStr) };
  }
  return { host: "127.0.0.1", port: 8080 };
}

function validOrderData(uid, overrides = {}) {
  return {
    uid,
    planId: "p150",
    months: 1,
    devices: 1,
    slipPublicId: `slips/${uid}/slip-123.jpg`,
    status: "pending",
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

describe("Firestore security rules", () => {
  let testEnv;

  before(async () => {
    const { host, port } = getEmulatorHostAndPort();
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8"),
        host,
        port,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (context) => {
      const adminDb = context.firestore();
      await setDoc(doc(adminDb, "clients", "alice"), {
        name: "Alice",
        xuiName: "alice@example.com",
        upload: 1024,
        download: 2048,
        limit: 1073741824,
        expiry: 0,
      });
      await setDoc(doc(adminDb, "clients", "bob"), {
        name: "Bob",
        xuiName: "bob@example.com",
        upload: 512,
        download: 1024,
        limit: 1073741824,
        expiry: 0,
      });
      await setDoc(doc(adminDb, "plans", "p150"), {
        gb: 150,
        prices: { 1: 250, 2: 450, 3: 600 },
      });
      await setDoc(doc(adminDb, "orders", "bob"), {
        uid: "bob",
        planId: "p150",
        months: 1,
        devices: 1,
        slipPublicId: "slips/bob/slip-1.jpg",
        status: "pending",
        createdAt: serverTimestamp(),
      });
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  describe("clients/{uid}", () => {
    it("allows an authenticated user to read their own document", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const snap = await assertSucceeds(getDoc(doc(aliceDb, "clients", "alice")));
      assert.equal(snap.exists(), true);
      assert.equal(snap.data().name, "Alice");
    });

    it("denies an authenticated user from reading another user's document", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      await assertFails(getDoc(doc(aliceDb, "clients", "bob")));
    });

    it("denies an authenticated user from listing the clients collection", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      await assertFails(getDocs(collection(aliceDb, "clients")));
    });

    it("denies an authenticated user from creating, updating, or deleting documents", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      await assertFails(
        setDoc(doc(aliceDb, "clients", "alice"), { name: "Hacked" })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "clients", "alice"), { limit: 0 })
      );
      await assertFails(deleteDoc(doc(aliceDb, "clients", "alice")));
      await assertFails(
        setDoc(doc(aliceDb, "clients", "new-user"), { name: "New" })
      );
    });

    it("denies signed-out users from reading, listing, or writing", async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(getDoc(doc(unauthDb, "clients", "alice")));
      await assertFails(getDocs(collection(unauthDb, "clients")));
      await assertFails(
        setDoc(doc(unauthDb, "clients", "alice"), { name: "Anon" })
      );
      await assertFails(
        updateDoc(doc(unauthDb, "clients", "alice"), { limit: 0 })
      );
      await assertFails(deleteDoc(doc(unauthDb, "clients", "alice")));
    });
  });

  describe("plans/{planId}", () => {
    it("allows signed-in users to read plans", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const docSnap = await assertSucceeds(getDoc(doc(aliceDb, "plans", "p150")));
      assert.equal(docSnap.data().gb, 150);
      const listSnap = await assertSucceeds(getDocs(collection(aliceDb, "plans")));
      assert.equal(listSnap.size, 1);
    });

    it("denies signed-in users from writing plans", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      await assertFails(
        setDoc(doc(aliceDb, "plans", "p150"), { gb: 999, prices: { 1: 1 } })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "plans", "p150"), { gb: 999 })
      );
      await assertFails(deleteDoc(doc(aliceDb, "plans", "p150")));
    });

    it("denies signed-out users from reading or writing plans", async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(unauthDb, "plans", "p150")));
      await assertFails(getDocs(collection(unauthDb, "plans")));
      await assertFails(
        setDoc(doc(unauthDb, "plans", "free"), { gb: 100, prices: { 1: 0 } })
      );
    });
  });

  describe("orders/{uid}", () => {
    it("allows a verified user to create and read their own valid pending order", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertSucceeds(
        setDoc(doc(aliceDb, "orders", "alice"), validOrderData("alice"))
      );
      const snap = await assertSucceeds(getDoc(doc(aliceDb, "orders", "alice")));
      assert.equal(snap.data().status, "pending");
    });

    it("denies an unverified user from creating an order", async () => {
      const unverifiedDb = testEnv
        .authenticatedContext("alice", { email_verified: false })
        .firestore();

      await assertFails(
        setDoc(doc(unverifiedDb, "orders", "alice"), validOrderData("alice"))
      );
    });

    it("denies reading another user's order or listing orders", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertFails(getDoc(doc(aliceDb, "orders", "bob")));
      await assertFails(getDocs(collection(aliceDb, "orders")));
    });

    it("denies approving an order or setting amount or xuiName", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { status: "approved" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { amount: 1 })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { xuiName: "hacked" })
        )
      );
    });

    it("denies invalid months, invalid devices, missing plan, forged createdAt, or invalid slipPublicId", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { months: 4 })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { devices: 0 })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { devices: 3 })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { devices: "2" })
        )
      );
      const withoutDevices = validOrderData("alice");
      delete withoutDevices.devices;
      await assertFails(
        setDoc(doc(aliceDb, "orders", "alice"), withoutDevices)
      );
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { devices: 2 })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { planId: "nonexistent" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { createdAt: Timestamp.fromMillis(1000) })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { slipPublicId: "slips/bob/evil.jpg" })
        )
      );
    });

    it("allows updating own order only when old status is completed or rejected", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      // Seed pending order -> update must fail
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "orders", "alice"),
          validOrderData("alice", { status: "pending" })
        );
      });
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { months: 2 })
        )
      );

      // Seed rejected order -> valid update must succeed, but approving or adding amount must fail
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "orders", "alice"),
          validOrderData("alice", { status: "rejected" })
        );
      });
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { status: "approved" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { amount: 0 })
        )
      );
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { months: 2 })
        )
      );

      // Seed completed order -> valid update must succeed
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "orders", "alice"),
          validOrderData("alice", { status: "completed" })
        );
      });
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { months: 3 })
        )
      );
    });

    it("denies deleting orders and denies signed-out users", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(deleteDoc(doc(aliceDb, "orders", "alice")));
      await assertFails(getDoc(doc(unauthDb, "orders", "bob")));
      await assertFails(getDocs(collection(unauthDb, "orders")));
      await assertFails(
        setDoc(doc(unauthDb, "orders", "alice"), validOrderData("alice"))
      );
    });
  });
});
