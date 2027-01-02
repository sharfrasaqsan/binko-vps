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
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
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
    paymentReference: "PAY-7K3M92",
    slipPublicId: `slips/${uid}/slip-123.jpg`,
    status: "pending",
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

function validAdminCashOrderData(uid, overrides = {}) {
  return {
    uid,
    planId: "p150",
    months: 1,
    devices: 1,
    paymentMethod: "cash",
    paymentReference: "CASH-7K3M92",
    status: "approved",
    createdAt: serverTimestamp(),
    ...overrides,
  };
}

function validLeadData(overrides = {}) {
  return {
    name: "Charlie",
    contact: "@charlie",
    source: "telegram",
    status: "new",
    notes: "Interested in 150GB plan",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function validTicketData(uid, overrides = {}) {
  return {
    uid,
    customerName: "Alice",
    customerEmail: "alice@example.com",
    subject: "Cannot connect to VPN",
    category: "connection",
    priority: "normal",
    status: "open",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMessageAt: serverTimestamp(),
    lastMessageBy: "client",
    needsAdminAlert: true,
    ...overrides,
  };
}

function validMessageData(senderUid, senderRole = "client", overrides = {}) {
  return {
    senderUid,
    senderName: senderRole === "admin" ? "Support" : "Alice",
    senderRole,
    body: "Hello, I need help.",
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
        paymentReference: "PAY-7K3M92",
        slipPublicId: "slips/bob/slip-1.jpg",
        status: "pending",
        createdAt: serverTimestamp(),
      });
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  describe("pushTokens/{uid}", () => {
    it("allows owner to register and delete their own push token and denies cross-user access", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const bobDb = testEnv.authenticatedContext("bob").firestore();

      await assertSucceeds(
        setDoc(doc(aliceDb, "pushTokens", "alice"), {
          uid: "alice",
          token: "fcm_token_example_1234567890",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(bobDb, "pushTokens", "alice"), {
          uid: "alice",
          token: "fcm_token_example_1234567890",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(getDoc(doc(bobDb, "pushTokens", "alice")));
      await assertSucceeds(deleteDoc(doc(aliceDb, "pushTokens", "alice")));
    });
  });

  describe("users/{uid}", () => {
    it("allows owner to create, read, and update their own profile with valid name, phone, and updatedAt", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      await assertSucceeds(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );

      const created = await assertSucceeds(getDoc(doc(aliceDb, "users", "alice")));
      assert.equal(created.exists(), true);
      assert.equal(created.data().name, "Alice");
      assert.equal(created.data().phone, "");
      assert.ok(created.data().updatedAt instanceof Timestamp);

      await assertSucceeds(
        updateDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice Perera",
          phone: "+94 77 123 4567",
          updatedAt: serverTimestamp(),
        })
      );

      const updated = await assertSucceeds(getDoc(doc(aliceDb, "users", "alice")));
      assert.equal(updated.data().name, "Alice Perera");
      assert.equal(updated.data().phone, "+94 77 123 4567");
      assert.ok(updated.data().updatedAt instanceof Timestamp);
    });

    it("preserves admin-managed blocked and isPersonal flags on merge update and denies user tampering", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "users", "alice"), {
          name: "Alice",
          phone: "",
          blocked: true,
          isPersonal: true,
          updatedAt: serverTimestamp(),
        });
      });

      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      // Merge update of allowed fields preserves blocked & isPersonal
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "users", "alice"),
          {
            name: "Alice Updated",
            phone: "+94 77 123 4567",
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        )
      );

      const afterMerge = await assertSucceeds(
        getDoc(doc(aliceDb, "users", "alice"))
      );
      assert.equal(afterMerge.data().name, "Alice Updated");
      assert.equal(afterMerge.data().phone, "+94 77 123 4567");
      assert.equal(afterMerge.data().blocked, true);
      assert.equal(afterMerge.data().isPersonal, true);

      // Non-merge setDoc would delete blocked & isPersonal and must be denied
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice Overwrite",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );

      // User cannot modify or delete blocked / isPersonal
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          blocked: false,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          isPersonal: false,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          blocked: deleteField(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          isPersonal: deleteField(),
          updatedAt: serverTimestamp(),
        })
      );

      // User cannot set blocked or isPersonal on initial create either
      const bobDb = testEnv.authenticatedContext("bob").firestore();
      await assertFails(
        setDoc(doc(bobDb, "users", "bob"), {
          name: "Bob",
          phone: "",
          blocked: false,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(bobDb, "users", "bob"), {
          name: "Bob",
          phone: "",
          isPersonal: true,
          updatedAt: serverTimestamp(),
        })
      );
    });

    it("denies owner from reading or writing another user's profile, listing users, or deleting own profile", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "users", "bob"), {
          name: "Bob",
          phone: "+94 77 000 0000",
          updatedAt: serverTimestamp(),
        });
      });

      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      await assertFails(getDoc(doc(aliceDb, "users", "bob")));
      await assertFails(getDocs(collection(aliceDb, "users")));
      await assertFails(
        setDoc(doc(aliceDb, "users", "bob"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "bob"), {
          name: "Hacked",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(aliceDb, "users", "bob")));

      await assertSucceeds(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(aliceDb, "users", "alice")));
    });

    it("denies extra fields, missing fields, invalid name, invalid phone, and missing or non-request.time updatedAt on create and update", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      // Extra fields
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
          admin: true,
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
          role: "admin",
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
          email: "alice@example.com",
        })
      );

      // Missing required fields
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );

      // Non-request.time updatedAt
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: Timestamp.fromMillis(1000),
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: "2026-01-01T00:00:00Z",
        })
      );

      // Invalid name
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "a".repeat(121),
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );

      // Invalid phone formats and length
      for (const badPhone of ["abc", "123", "+94@77", "1".repeat(33)]) {
        await assertFails(
          setDoc(doc(aliceDb, "users", "alice"), {
            name: "Alice",
            phone: badPhone,
            updatedAt: serverTimestamp(),
          })
        );
      }

      // Seed valid profile and verify invalid updates also fail
      await assertSucceeds(
        setDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          role: "admin",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          name: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          phone: "+94@77",
          updatedAt: serverTimestamp(),
        })
      );
      // Missing updatedAt on update (stale updatedAt fails updatedAt == request.time)
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice Updated",
        })
      );
      // Non-request.time updatedAt on update
      await assertFails(
        updateDoc(doc(aliceDb, "users", "alice"), {
          name: "Alice Updated",
          updatedAt: Timestamp.fromMillis(1000),
        })
      );
    });

    it("allows admin to get and list users, and denies admin from writing another user's profile", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "users", "alice"), {
          name: "Alice",
          phone: "+94 77 123 4567",
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, "users", "bob"), {
          name: "Bob",
          phone: "",
          updatedAt: serverTimestamp(),
        });
      });

      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      const aliceSnap = await assertSucceeds(getDoc(doc(adminDb, "users", "alice")));
      assert.equal(aliceSnap.data().name, "Alice");

      const listSnap = await assertSucceeds(getDocs(collection(adminDb, "users")));
      assert.equal(listSnap.size, 2);

      await assertFails(
        setDoc(doc(adminDb, "users", "charlie"), {
          name: "Charlie",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(adminDb, "users", "alice"), {
          phone: "+94 77 999 9999",
          blocked: true,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "users", "alice"), {
          role: "admin",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(adminDb, "users", "alice")));
    });

    it("denies unauthenticated users all access to users/{uid}", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "users", "alice"), {
          name: "Alice",
          phone: "",
          updatedAt: serverTimestamp(),
        });
      });

      const unauthDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(getDoc(doc(unauthDb, "users", "alice")));
      await assertFails(getDocs(collection(unauthDb, "users")));
      await assertFails(
        setDoc(doc(unauthDb, "users", "alice"), {
          name: "Anon",
          phone: "",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(unauthDb, "users", "alice"), {
          name: "Anon",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(unauthDb, "users", "alice")));
    });
  });

  describe("clients/{clientId}", () => {
    it("allows an authenticated user to read their own document", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const snap = await assertSucceeds(getDoc(doc(aliceDb, "clients", "alice")));
      assert.equal(snap.exists(), true);
      assert.equal(snap.data().name, "Alice");
    });

    it("allows owner to read legacy clients/{uid} and query own clients docs by uid, while denying unfiltered list and other users' clients", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "clients", "alice-sub-2"), {
          uid: "alice",
          name: "Alice #2",
          xuiName: "alice2@example.com",
          upload: 0,
          download: 0,
          limit: 1073741824,
          expiry: 0,
        });
        await setDoc(doc(db, "clients", "bob-sub-2"), {
          uid: "bob",
          name: "Bob #2",
          xuiName: "bob2@example.com",
          upload: 0,
          download: 0,
          limit: 1073741824,
          expiry: 0,
        });
      });

      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      const legacySnap = await assertSucceeds(getDoc(doc(aliceDb, "clients", "alice")));
      assert.equal(legacySnap.data().name, "Alice");

      const subSnap = await assertSucceeds(getDoc(doc(aliceDb, "clients", "alice-sub-2")));
      assert.equal(subSnap.data().uid, "alice");

      const ownList = await assertSucceeds(
        getDocs(query(collection(aliceDb, "clients"), where("uid", "==", "alice")))
      );
      assert.equal(ownList.size, 1);
      assert.equal(ownList.docs[0].id, "alice-sub-2");

      await assertFails(getDocs(collection(aliceDb, "clients")));
      await assertFails(
        getDocs(query(collection(aliceDb, "clients"), where("uid", "==", "bob")))
      );
      await assertFails(getDoc(doc(aliceDb, "clients", "bob")));
      await assertFails(getDoc(doc(aliceDb, "clients", "bob-sub-2")));
    });

    it("denies an authenticated user from reading another user's document", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      await assertFails(getDoc(doc(aliceDb, "clients", "bob")));
    });

    it("denies an authenticated user from listing the clients collection", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      await assertFails(getDocs(collection(aliceDb, "clients")));
    });

    it("allows admin to get and list clients, but denies admin writes", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      const aliceDoc = await assertSucceeds(getDoc(doc(adminDb, "clients", "alice")));
      assert.equal(aliceDoc.data().name, "Alice");

      const listSnap = await assertSucceeds(getDocs(collection(adminDb, "clients")));
      assert.equal(listSnap.size, 2);

      await assertFails(
        setDoc(doc(adminDb, "clients", "alice"), { name: "Modified" })
      );
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { upload: 0 })
      );
      await assertFails(deleteDoc(doc(adminDb, "clients", "alice")));
    });

    it("allows admin to update only phone on clients/{uid} and denies updating other fields or normal user updates", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const bobDb = testEnv.authenticatedContext("bob").firestore();

      await assertSucceeds(
        updateDoc(doc(adminDb, "clients", "alice"), { phone: "+959123456789" })
      );
      const updated = await assertSucceeds(getDoc(doc(adminDb, "clients", "alice")));
      assert.equal(updated.data().phone, "+959123456789");

      await assertSucceeds(
        updateDoc(doc(adminDb, "clients", "alice"), { phone: "" })
      );

      // Admin can update subscription fields (planId, devices, limit, expiry, paidUntil, manualOverride)
      await assertSucceeds(
        updateDoc(doc(adminDb, "clients", "alice"), {
          planId: "p500",
          devices: 2,
          limit: 0,
          expiry: 999999999,
          paidUntil: 999999999,
          manualOverride: true,
        })
      );

      // Admin cannot update protected fields like upload, xuiName, or uid
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { upload: 0 })
      );
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { xuiName: "hacked" })
      );
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { devices: 4 })
      );
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { limit: -1 })
      );

      // Admin can queue clientEdits/{clientId} with pending status, non-admin cannot
      await assertSucceeds(
        setDoc(doc(adminDb, "clientEdits", "alice"), {
          clientId: "alice",
          planId: "unlimited",
          devices: 2,
          limit: 0,
          expiry: 0,
          manualOverride: true,
          status: "pending",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "clientEdits", "alice"), {
          clientId: "alice",
          planId: "unlimited",
          devices: 1,
          limit: 0,
          expiry: 0,
          manualOverride: false,
          status: "pending",
          updatedAt: serverTimestamp(),
        })
      );

      // Owner cannot queue deletion for an active (unexpired) client, admin can
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "clients", "alice_active"), {
          uid: "alice",
          xuiName: "alice-active",
          expiry: Date.now() + 86_400_000,
          paidUntil: Date.now() + 86_400_000,
        });
      });
      await assertFails(
        setDoc(doc(aliceDb, "clientDeletions", "alice_active"), {
          clientId: "alice_active",
          uid: "alice",
          xuiName: "alice-active",
          requestedBy: "user",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(adminDb, "clientDeletions", "alice_active"), {
          clientId: "alice_active",
          uid: "alice",
          xuiName: "alice-active",
          requestedBy: "admin",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );

      // Owner can queue deletion when client is expired
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "clients", "alice_exp"), {
          uid: "alice",
          xuiName: "alice-exp",
          expiry: 1000,
          paidUntil: 1000,
        });
      });
      await assertSucceeds(
        setDoc(doc(aliceDb, "clientDeletions", "alice_exp"), {
          clientId: "alice_exp",
          uid: "alice",
          xuiName: "alice-exp",
          requestedBy: "user",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );

      // Cannot overwrite pending deletion
      await assertFails(
        setDoc(doc(adminDb, "clientDeletions", "alice_active"), {
          clientId: "alice_active",
          uid: "alice",
          xuiName: "alice-active",
          requestedBy: "admin",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(aliceDb, "clientDeletions", "alice_exp"), {
          clientId: "alice_exp",
          uid: "alice",
          xuiName: "alice-exp",
          requestedBy: "user",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );

      // Cannot overwrite completed deletion
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "clientDeletions", "alice_done"), {
          clientId: "alice_done",
          uid: "alice",
          xuiName: "alice-done",
          requestedBy: "admin",
          status: "completed",
          createdAt: serverTimestamp(),
        });
      });
      await assertFails(
        setDoc(doc(adminDb, "clientDeletions", "alice_done"), {
          clientId: "alice_done",
          uid: "alice",
          xuiName: "alice-done",
          requestedBy: "admin",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );

      // Admin and expired-client owner CAN retry when status == "failed"
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "clientDeletions", "alice_active"), {
          clientId: "alice_active",
          uid: "alice",
          xuiName: "alice-active",
          requestedBy: "admin",
          status: "failed",
          error: "Timeout",
          createdAt: serverTimestamp(),
        });
        await setDoc(doc(context.firestore(), "clientDeletions", "alice_exp"), {
          clientId: "alice_exp",
          uid: "alice",
          xuiName: "alice-exp",
          requestedBy: "user",
          status: "failed",
          error: "Timeout",
          createdAt: serverTimestamp(),
        });
      });
      await assertSucceeds(
        setDoc(doc(adminDb, "clientDeletions", "alice_active"), {
          clientId: "alice_active",
          uid: "alice",
          xuiName: "alice-active",
          requestedBy: "admin",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(aliceDb, "clientDeletions", "alice_exp"), {
          clientId: "alice_exp",
          uid: "alice",
          xuiName: "alice-exp",
          requestedBy: "user",
          status: "pending",
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(adminDb, "clientEdits", "alice"), {
          clientId: "bob",
          planId: "unlimited",
          devices: 1,
          limit: 0,
          expiry: 0,
          manualOverride: false,
          status: "pending",
          updatedAt: serverTimestamp(),
        })
      );

      // Admin cannot set invalid phone type or > 32 chars
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { phone: 959123456789 })
      );
      await assertFails(
        updateDoc(doc(adminDb, "clients", "alice"), { phone: "1".repeat(33) })
      );

      // Normal users (owner or non-owner) cannot update clients/{uid}
      await assertFails(
        updateDoc(doc(aliceDb, "clients", "alice"), { phone: "+959123456789" })
      );
      await assertFails(
        updateDoc(doc(bobDb, "clients", "alice"), { phone: "+959123456789" })
      );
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

    it("allows admin to update gb, prices, extraDevicePrice, and updatedAt on plans, while denying create/delete, non-admin, invalid gb, negative prices, or unknown fields", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();
      const aliceDb = testEnv.authenticatedContext("alice").firestore();

      // Admin can update gb, prices, extraDevicePrice, and updatedAt
      await assertSucceeds(
        updateDoc(doc(adminDb, "plans", "p150"), {
          gb: 200,
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      const updated = await assertSucceeds(getDoc(doc(adminDb, "plans", "p150")));
      assert.equal(updated.data().gb, 200);
      assert.deepEqual(updated.data().prices, { 1: 300, 2: 550, 3: 750 });
      assert.equal(updated.data().extraDevicePrice, 100);
      assert.ok(updated.data().updatedAt instanceof Timestamp);

      // Admin can also set gb to 0 (Unlimited)
      await assertSucceeds(
        updateDoc(doc(adminDb, "plans", "p150"), {
          gb: 0,
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      const unlimited = await assertSucceeds(getDoc(doc(adminDb, "plans", "p150")));
      assert.equal(unlimited.data().gb, 0);

      // Admin cannot create or delete plans
      await assertFails(
        setDoc(doc(adminDb, "plans", "p300"), {
          gb: 300,
          prices: { 1: 400, 2: 700, 3: 950 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(adminDb, "plans", "p150")));

      // Non-admin cannot update plans even with valid payload
      await assertFails(
        updateDoc(doc(aliceDb, "plans", "p150"), {
          gb: 200,
          prices: { 1: 1, 2: 2, 3: 3 },
          extraDevicePrice: 0,
          updatedAt: serverTimestamp(),
        })
      );

      // Invalid gb (negative or non-int) denied
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          gb: -1,
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          gb: "200",
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          gb: 150.5,
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );

      // Negative price or negative extraDevicePrice denied
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          prices: { 1: -1, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: -10,
          updatedAt: serverTimestamp(),
        })
      );

      // Missing month key or extra month key in prices denied
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          prices: { 1: 300, 2: 550 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          prices: { 1: 300, 2: 550, 3: 750, 6: 1200 },
          extraDevicePrice: 100,
          updatedAt: serverTimestamp(),
        })
      );

      // Changing other or unknown fields denied
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          gb: 200,
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          unknownField: "not-allowed",
          updatedAt: serverTimestamp(),
        })
      );

      // Missing or forged updatedAt denied
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "plans", "p150"), {
          prices: { 1: 300, 2: 550, 3: 750 },
          extraDevicePrice: 100,
          updatedAt: Timestamp.fromMillis(1000),
        })
      );
    });
  });

  describe("inbounds/{inboundId}", () => {
    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "inbounds", "1"), {
          id: 1,
          name: "Singapore 1",
          enable: true,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, "inbounds", "2"), {
          id: 2,
          name: "Singapore 2 (Disabled)",
          enable: false,
          updatedAt: serverTimestamp(),
        });
      });
    });

    it("allows authenticated users to read inbounds", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const docSnap = await assertSucceeds(getDoc(doc(aliceDb, "inbounds", "1")));
      assert.equal(docSnap.exists(), true);
      assert.equal(docSnap.data().enable, true);

      const listSnap = await assertSucceeds(getDocs(collection(aliceDb, "inbounds")));
      assert.equal(listSnap.size, 2);
    });

    it("denies unauthenticated users from reading or writing inbounds", async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(unauthDb, "inbounds", "1")));
      await assertFails(getDocs(collection(unauthDb, "inbounds")));
      await assertFails(
        setDoc(doc(unauthDb, "inbounds", "3"), {
          id: 3,
          name: "Unauthorized",
          enable: true,
          updatedAt: serverTimestamp(),
        })
      );
    });

    it("denies non-admin client create, update, and delete, and denies admin create and delete on inbounds", async () => {
      const aliceDb = testEnv.authenticatedContext("alice").firestore();
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      await assertFails(
        updateDoc(doc(aliceDb, "inbounds", "1"), {
          displayName: "Hacked",
          enable: false,
          updatedAt: serverTimestamp(),
        })
      );

      for (const db of [aliceDb, adminDb]) {
        await assertFails(
          setDoc(doc(db, "inbounds", "3"), {
            id: 3,
            name: "Injected",
            enable: true,
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(deleteDoc(doc(db, "inbounds", "1")));
      }
    });

    it("allows admin to update displayName, enable, and updatedAt on inbounds, while denying changing id/port or invalid fields", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      await assertSucceeds(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          displayName: "SG Premium",
          enable: false,
          updatedAt: serverTimestamp(),
        })
      );
      const updated = await assertSucceeds(getDoc(doc(adminDb, "inbounds", "1")));
      assert.equal(updated.data().displayName, "SG Premium");
      assert.equal(updated.data().enable, false);
      assert.ok(updated.data().updatedAt instanceof Timestamp);

      // Admin can also update only displayName + updatedAt
      await assertSucceeds(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          displayName: "SG Node 1",
          updatedAt: serverTimestamp(),
        })
      );

      // Changing id or port is denied
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          id: 99,
          displayName: "SG Node 1",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          port: 443,
          displayName: "SG Node 1",
          updatedAt: serverTimestamp(),
        })
      );

      // Invalid displayName (> 120 chars or non-string), non-bool enable, or missing/forged updatedAt denied
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          displayName: "a".repeat(121),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          displayName: 123,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          enable: "false",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          enable: true,
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "inbounds", "1"), {
          enable: true,
          updatedAt: Timestamp.fromMillis(1000),
        })
      );
    });
  });

  describe("orders/{orderId}", () => {
    it("allows a verified user to create multiple pending orders and read/query their own orders", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertSucceeds(
        setDoc(doc(aliceDb, "orders", "order-1"), validOrderData("alice"))
      );
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "order-2"),
          validOrderData("alice", { months: 2, devices: 2, paymentReference: "PAY-9X2M11" })
        )
      );

      const snap1 = await assertSucceeds(getDoc(doc(aliceDb, "orders", "order-1")));
      assert.equal(snap1.data().status, "pending");
      const snap2 = await assertSucceeds(getDoc(doc(aliceDb, "orders", "order-2")));
      assert.equal(snap2.data().status, "pending");

      const ownOrders = await assertSucceeds(
        getDocs(query(collection(aliceDb, "orders"), where("uid", "==", "alice")))
      );
      assert.equal(ownOrders.size, 2);
    });

    it("allows verified owner to create a renewal order with valid targetClientId and denies unowned or missing targetClientId", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "clients", "alice-sub-2"), {
          uid: "alice",
          name: "Alice #2",
          xuiName: "alice2@example.com",
          upload: 0,
          download: 0,
          limit: 1073741824,
          expiry: 0,
        });
        await setDoc(doc(db, "clients", "bob-sub-2"), {
          uid: "bob",
          name: "Bob #2",
          xuiName: "bob2@example.com",
          upload: 0,
          download: 0,
          limit: 1073741824,
          expiry: 0,
        });
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      // Legacy clients/{uid} owned by Alice
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "order-renew-legacy"),
          validOrderData("alice", { targetClientId: "alice" })
        )
      );

      // Multi-subscription clients/{clientId} with uid == "alice"
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "order-renew-sub"),
          validOrderData("alice", { targetClientId: "alice-sub-2" })
        )
      );

      // Belongs to another user (legacy or multi-sub)
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-renew-bob"),
          validOrderData("alice", { targetClientId: "bob" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-renew-bob-sub"),
          validOrderData("alice", { targetClientId: "bob-sub-2" })
        )
      );

      // Nonexistent or invalid targetClientId
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-renew-missing"),
          validOrderData("alice", { targetClientId: "nonexistent-client" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-renew-slash"),
          validOrderData("alice", { targetClientId: "alice/sub" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-renew-empty"),
          validOrderData("alice", { targetClientId: "" })
        )
      );
    });

    it("allows verified owner to create an order with an enabled inboundId and denies disabled, missing, or non-int inboundId", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "inbounds", "1"), {
          id: 1,
          name: "Singapore 1",
          enable: true,
          updatedAt: serverTimestamp(),
        });
        await setDoc(doc(db, "inbounds", "2"), {
          id: 2,
          name: "Singapore 2",
          enable: false,
          updatedAt: serverTimestamp(),
        });
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      // Enabled inbound succeeds
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "order-inbound-ok"),
          validOrderData("alice", { inboundId: 1 })
        )
      );

      // Enabled inbound + valid targetClientId succeeds
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "order-inbound-renew-ok"),
          validOrderData("alice", { targetClientId: "alice", inboundId: 1 })
        )
      );

      // Disabled inbound fails
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-inbound-disabled"),
          validOrderData("alice", { inboundId: 2 })
        )
      );

      // Non-existent inbound fails
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-inbound-missing"),
          validOrderData("alice", { inboundId: 99 })
        )
      );

      // Non-int (string) inboundId fails
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-inbound-string"),
          validOrderData("alice", { inboundId: "1" })
        )
      );

      // Zero or negative inboundId fails
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-inbound-zero"),
          validOrderData("alice", { inboundId: 0 })
        )
      );

      // Renewals on disabled inboundId: 2 succeed ONLY when targetClientId is already on inboundId: 2
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "clients", "alice_ib2"), {
          uid: "alice",
          inboundId: 2,
          xuiName: "alice-ib2",
        });
        await setDoc(doc(db, "clients", "alice_ib1"), {
          uid: "alice",
          inboundId: 1,
          xuiName: "alice-ib1",
        });
      });

      const adminDb = testEnv
        .authenticatedContext("admin-user", { admin: true })
        .firestore();

      // Verified user renewing existing client on disabled inboundId 2 -> SUCCEEDS
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "orders", "order-renew-disabled-ok"),
          validOrderData("alice", { targetClientId: "alice_ib2", inboundId: 2 })
        )
      );

      // Admin cash renewal for existing client on disabled inboundId 2 -> SUCCEEDS
      await assertSucceeds(
        setDoc(doc(adminDb, "orders", "cash-renew-disabled-ok"), {
          uid: "alice",
          planId: "p150",
          months: 1,
          devices: 2,
          paymentMethod: "cash",
          paymentReference: "CASH-1234",
          status: "approved",
          targetClientId: "alice_ib2",
          inboundId: 2,
          createdAt: serverTimestamp(),
        })
      );

      // Admin new cash order (no targetClientId) on disabled inboundId 2 -> FAILS
      await assertFails(
        setDoc(doc(adminDb, "orders", "cash-new-disabled-fail"), {
          uid: "alice",
          planId: "p150",
          months: 1,
          devices: 2,
          paymentMethod: "cash",
          paymentReference: "CASH-5678",
          status: "approved",
          inboundId: 2,
          createdAt: serverTimestamp(),
        })
      );

      // Verified user renewing client on inboundId 1 while passing disabled inboundId 2 -> FAILS
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "order-renew-mismatch-disabled"),
          validOrderData("alice", { targetClientId: "alice_ib1", inboundId: 2 })
        )
      );
    });

    it("denies an unverified user from creating an order", async () => {
      const unverifiedDb = testEnv
        .authenticatedContext("alice", { email_verified: false })
        .firestore();

      await assertFails(
        setDoc(doc(unverifiedDb, "orders", "alice"), validOrderData("alice"))
      );
    });

    it("denies reading or querying another user's order, unfiltered listing, or spoofing uid", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertFails(getDoc(doc(aliceDb, "orders", "bob")));
      await assertFails(getDocs(collection(aliceDb, "orders")));
      await assertFails(
        getDocs(query(collection(aliceDb, "orders"), where("uid", "==", "bob")))
      );
      await assertFails(
        setDoc(doc(aliceDb, "orders", "order-spoof"), validOrderData("bob"))
      );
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
          validOrderData("alice", { devices: 4 })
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

      // Missing or invalid paymentReference
      const withoutPaymentRef = validOrderData("alice");
      delete withoutPaymentRef.paymentReference;
      await assertFails(
        setDoc(doc(aliceDb, "orders", "alice"), withoutPaymentRef)
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { paymentReference: "" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { paymentReference: "pay-7k3m92" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { paymentReference: "PAY_7K3M92!" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { paymentReference: "PAY" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "alice"),
          validOrderData("alice", { paymentReference: "A".repeat(33) })
        )
      );
    });

    it("denies normal users from updating their own orders regardless of status", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      for (const status of ["pending", "rejected", "completed"]) {
        await testEnv.withSecurityRulesDisabled(async (context) => {
          await setDoc(
            doc(context.firestore(), "orders", `order-${status}`),
            validOrderData("alice", { status })
          );
        });
        await assertFails(
          setDoc(
            doc(aliceDb, "orders", `order-${status}`),
            validOrderData("alice", { months: 2 })
          )
        );
        await assertFails(
          updateDoc(doc(aliceDb, "orders", `order-${status}`), { months: 2 })
        );
      }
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

    it("prevents normal users from approving an order via updateDoc", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "orders", "alice"),
          validOrderData("alice", { status: "pending" })
        );
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertFails(
        updateDoc(doc(aliceDb, "orders", "alice"), { status: "approved" })
      );
    });
  });

  describe("admin access (admin == true claim)", () => {
    it("allows admin to read and list orders and orderHistory, and denies normal users", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "orderHistory", "hist-1"), {
          uid: "bob",
          planId: "p150",
          months: 1,
          devices: 1,
          amount: 250,
          status: "completed",
        });
      });

      const normalDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();
      await assertFails(getDocs(collection(normalDb, "orders")));
      await assertFails(getDoc(doc(normalDb, "orderHistory", "hist-1")));
      await assertFails(getDocs(collection(normalDb, "orderHistory")));

      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();
      const ordersSnap = await assertSucceeds(getDocs(collection(adminDb, "orders")));
      assert.equal(ordersSnap.size, 1);
      const histDoc = await assertSucceeds(
        getDoc(doc(adminDb, "orderHistory", "hist-1"))
      );
      assert.equal(histDoc.exists(), true);
      const histList = await assertSucceeds(
        getDocs(collection(adminDb, "orderHistory"))
      );
      assert.equal(histList.size, 1);
      await assertFails(
        setDoc(doc(adminDb, "orderHistory", "hist-2"), { status: "completed" })
      );
    });

    it("allows admin to delete orders and orderHistory docs, and denies regular users (including owner)", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(
          doc(db, "orders", "alice-order"),
          validOrderData("alice", { status: "pending" })
        );
        await setDoc(doc(db, "orderHistory", "hist-alice"), {
          uid: "alice",
          planId: "p150",
          months: 1,
          devices: 1,
          amount: 250,
          status: "completed",
        });
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();
      const bobDb = testEnv
        .authenticatedContext("bob", { email_verified: true })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      // Owner and other regular users cannot delete orders or orderHistory
      await assertFails(deleteDoc(doc(aliceDb, "orders", "alice-order")));
      await assertFails(deleteDoc(doc(bobDb, "orders", "alice-order")));
      await assertFails(deleteDoc(doc(aliceDb, "orderHistory", "hist-alice")));
      await assertFails(deleteDoc(doc(bobDb, "orderHistory", "hist-alice")));

      // Admin cannot create or update orderHistory, only delete
      await assertFails(
        updateDoc(doc(adminDb, "orderHistory", "hist-alice"), { amount: 0 })
      );

      // Admin CAN delete both orders and orderHistory
      await assertSucceeds(deleteDoc(doc(adminDb, "orders", "alice-order")));
      await assertSucceeds(deleteDoc(doc(adminDb, "orderHistory", "hist-alice")));

      const deletedOrder = await assertSucceeds(
        getDoc(doc(adminDb, "orders", "alice-order"))
      );
      const deletedHist = await assertSucceeds(
        getDoc(doc(adminDb, "orderHistory", "hist-alice"))
      );
      assert.equal(deletedOrder.exists(), false);
      assert.equal(deletedHist.exists(), false);
    });

    it("allows admin to change only status from pending to approved or rejected", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      // Cannot change other fields along with status
      await assertFails(
        updateDoc(doc(adminDb, "orders", "bob"), {
          status: "approved",
          amount: 1,
        })
      );

      // Can approve pending order
      await assertSucceeds(
        updateDoc(doc(adminDb, "orders", "bob"), { status: "approved" })
      );

      // Cannot change status once no longer pending
      await assertFails(
        updateDoc(doc(adminDb, "orders", "bob"), { status: "rejected" })
      );

      // Seed another pending order and reject it
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "orders", "alice"),
          validOrderData("alice", { status: "pending" })
        );
      });
      await assertSucceeds(
        updateDoc(doc(adminDb, "orders", "alice"), { status: "rejected" })
      );
    });

    it("allows admin to create an approved cash order (with optional inboundId / targetClientId) and denies invalid cash orders or non-admin cash orders", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(doc(db, "inbounds", "1"), {
          id: 1,
          name: "Singapore 1",
          enable: true,
          updatedAt: serverTimestamp(),
        });
      });

      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      // Admin can create an approved cash order without slipPublicId
      await assertSucceeds(
        setDoc(
          doc(adminDb, "orders", "cash-order-1"),
          validAdminCashOrderData("alice")
        )
      );

      // Admin can create an approved cash order with optional inboundId and targetClientId
      await assertSucceeds(
        setDoc(
          doc(adminDb, "orders", "cash-order-2"),
          validAdminCashOrderData("alice", {
            inboundId: 1,
            targetClientId: "alice",
          })
        )
      );

      // Non-admin cannot create a cash order without slipPublicId
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "cash-order-nonadmin-1"),
          validAdminCashOrderData("alice", { status: "pending" })
        )
      );

      // Non-admin cannot create a cash order with status: 'approved'
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "cash-order-nonadmin-2"),
          validAdminCashOrderData("alice")
        )
      );

      // Non-admin cannot create a cash order even if slipPublicId is added
      await assertFails(
        setDoc(
          doc(aliceDb, "orders", "cash-order-nonadmin-3"),
          validAdminCashOrderData("alice", {
            slipPublicId: "slips/alice/slip-123.jpg",
          })
        )
      );

      // Admin cannot create a cash order with status: 'completed'
      await assertFails(
        setDoc(
          doc(adminDb, "orders", "cash-order-bad-status"),
          validAdminCashOrderData("alice", { status: "completed" })
        )
      );

      // Admin cannot create a cash order with paymentMethod: 'bank'
      await assertFails(
        setDoc(
          doc(adminDb, "orders", "cash-order-bad-method"),
          validAdminCashOrderData("alice", { paymentMethod: "bank" })
        )
      );
    });
  });

  describe("orderHistory/{historyId} user read access", () => {
    it("allows a user to read and query only their own orderHistory, not another user's or unfiltered list", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const adminDb = context.firestore();
        await setDoc(doc(adminDb, "orderHistory", "hist-alice"), {
          uid: "alice",
          planId: "p150",
          months: 1,
          devices: 1,
          amount: 250,
          status: "completed",
        });
        await setDoc(doc(adminDb, "orderHistory", "hist-bob"), {
          uid: "bob",
          planId: "p500",
          months: 2,
          devices: 2,
          amount: 1150,
          status: "completed",
        });
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      const ownDoc = await assertSucceeds(
        getDoc(doc(aliceDb, "orderHistory", "hist-alice"))
      );
      assert.equal(ownDoc.data().uid, "alice");

      const ownList = await assertSucceeds(
        getDocs(
          query(collection(aliceDb, "orderHistory"), where("uid", "==", "alice"))
        )
      );
      assert.equal(ownList.size, 1);

      await assertFails(getDoc(doc(aliceDb, "orderHistory", "hist-bob")));
      await assertFails(
        getDocs(
          query(collection(aliceDb, "orderHistory"), where("uid", "==", "bob"))
        )
      );
      await assertFails(getDocs(collection(aliceDb, "orderHistory")));
      await assertFails(
        setDoc(doc(aliceDb, "orderHistory", "hist-alice"), {
          uid: "alice",
          amount: 0,
        })
      );

      const unauthDb = testEnv.unauthenticatedContext().firestore();
      await assertFails(getDoc(doc(unauthDb, "orderHistory", "hist-alice")));
      await assertFails(
        getDocs(
          query(
            collection(unauthDb, "orderHistory"),
            where("uid", "==", "alice")
          )
        )
      );
    });
  });

  describe("leads/{leadId}", () => {
    it("allows admin to create, read, list, update, and delete valid leads", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      await assertSucceeds(setDoc(doc(adminDb, "leads", "lead-1"), validLeadData()));
      const snap = await assertSucceeds(getDoc(doc(adminDb, "leads", "lead-1")));
      assert.equal(snap.data().name, "Charlie");

      const listSnap = await assertSucceeds(getDocs(collection(adminDb, "leads")));
      assert.equal(listSnap.size, 1);

      await assertSucceeds(
        updateDoc(doc(adminDb, "leads", "lead-1"), {
          status: "contacted",
          notes: "Sent trial info",
          updatedAt: serverTimestamp(),
        })
      );

      await assertSucceeds(deleteDoc(doc(adminDb, "leads", "lead-1")));
    });

    it("denies normal users and unauthenticated users from reading or writing leads", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "leads", "lead-1"), validLeadData());
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      for (const db of [aliceDb, unauthDb]) {
        await assertFails(getDoc(doc(db, "leads", "lead-1")));
        await assertFails(getDocs(collection(db, "leads")));
        await assertFails(setDoc(doc(db, "leads", "lead-2"), validLeadData()));
        await assertFails(
          updateDoc(doc(db, "leads", "lead-1"), {
            status: "converted",
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(deleteDoc(doc(db, "leads", "lead-1")));
      }
    });

    it("denies invalid lead fields, statuses, lengths, and timestamp tampering", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      await assertFails(
        setDoc(doc(adminDb, "leads", "bad-1"), validLeadData({ extra: "nope" }))
      );
      await assertFails(
        setDoc(doc(adminDb, "leads", "bad-2"), validLeadData({ name: "" }))
      );
      await assertFails(
        setDoc(
          doc(adminDb, "leads", "bad-3"),
          validLeadData({ name: "a".repeat(121) })
        )
      );
      await assertFails(
        setDoc(doc(adminDb, "leads", "bad-4"), validLeadData({ contact: "" }))
      );
      await assertFails(
        setDoc(
          doc(adminDb, "leads", "bad-5"),
          validLeadData({ contact: "a".repeat(161) })
        )
      );
      await assertFails(
        setDoc(
          doc(adminDb, "leads", "bad-6"),
          validLeadData({ source: "a".repeat(121) })
        )
      );
      await assertFails(
        setDoc(
          doc(adminDb, "leads", "bad-7"),
          validLeadData({ status: "invalid_status" })
        )
      );
      await assertFails(
        setDoc(
          doc(adminDb, "leads", "bad-8"),
          validLeadData({ notes: "a".repeat(2001) })
        )
      );
      await assertFails(
        setDoc(
          doc(adminDb, "leads", "bad-9"),
          validLeadData({ createdAt: Timestamp.fromMillis(1000) })
        )
      );

      await assertSucceeds(setDoc(doc(adminDb, "leads", "lead-ok"), validLeadData()));
      await assertFails(
        updateDoc(doc(adminDb, "leads", "lead-ok"), {
          createdAt: Timestamp.fromMillis(1000),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "leads", "lead-ok"), {
          status: "bad_status",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "leads", "lead-ok"), {
          status: "trial",
          updatedAt: Timestamp.fromMillis(1000),
        })
      );
    });
  });

  describe("tickets/{ticketId} and messages/{messageId}", () => {
    it("allows owner with verified email and matching customerEmail to create, read, query, and update their own ticket", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", {
          email_verified: true,
          email: "alice@example.com",
        })
        .firestore();

      await assertSucceeds(
        setDoc(doc(aliceDb, "tickets", "t-1"), validTicketData("alice"))
      );
      const snap = await assertSucceeds(getDoc(doc(aliceDb, "tickets", "t-1")));
      assert.equal(snap.data().status, "open");

      const listSnap = await assertSucceeds(
        getDocs(query(collection(aliceDb, "tickets"), where("uid", "==", "alice")))
      );
      assert.equal(listSnap.size, 1);

      await assertSucceeds(
        updateDoc(doc(aliceDb, "tickets", "t-1"), {
          status: "closed",
          updatedAt: serverTimestamp(),
        })
      );

      await assertSucceeds(
        updateDoc(doc(aliceDb, "tickets", "t-1"), {
          status: "open",
          updatedAt: serverTimestamp(),
        })
      );

      // Client reply sets needsAdminAlert: true along with lastMessageAt/lastMessageBy
      await assertSucceeds(
        updateDoc(doc(aliceDb, "tickets", "t-1"), {
          status: "open",
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "client",
          needsAdminAlert: true,
        })
      );

      // Atomic writeBatch creation of ticket + first message succeeds
      const batch = writeBatch(aliceDb);
      batch.set(doc(aliceDb, "tickets", "t-batch"), validTicketData("alice"));
      batch.set(
        doc(aliceDb, "tickets", "t-batch", "messages", "m-1"),
        validMessageData("alice", "client")
      );
      await assertSucceeds(batch.commit());

      // Client cannot set needsAdminAlert: false on create or update
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "t-bad-alert"),
          validTicketData("alice", { needsAdminAlert: false })
        )
      );
      await assertFails(
        updateDoc(doc(aliceDb, "tickets", "t-1"), {
          needsAdminAlert: false,
          updatedAt: serverTimestamp(),
        })
      );
    });

    it("enforces cross-user isolation and denies unauthenticated ticket access", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "tickets", "t-alice"),
          validTicketData("alice")
        );
      });

      const bobDb = testEnv
        .authenticatedContext("bob", {
          email_verified: true,
          email: "bob@example.com",
        })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(getDoc(doc(bobDb, "tickets", "t-alice")));
      await assertFails(getDocs(collection(bobDb, "tickets")));
      await assertFails(
        setDoc(doc(bobDb, "tickets", "t-spoof"), validTicketData("alice"))
      );
      await assertFails(
        updateDoc(doc(bobDb, "tickets", "t-alice"), {
          status: "closed",
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "client",
        })
      );
      await assertFails(deleteDoc(doc(bobDb, "tickets", "t-alice")));

      await assertFails(getDoc(doc(unauthDb, "tickets", "t-alice")));
      await assertFails(
        setDoc(doc(unauthDb, "tickets", "t-anon"), validTicketData("anon"))
      );
    });

    it("denies ticket creation when email_verified is false or customerEmail does not match token email", async () => {
      const unverifiedAliceDb = testEnv
        .authenticatedContext("alice", {
          email_verified: false,
          email: "alice@example.com",
        })
        .firestore();

      await assertFails(
        setDoc(
          doc(unverifiedAliceDb, "tickets", "t-unverified"),
          validTicketData("alice", { customerEmail: "alice@example.com" })
        )
      );

      const verifiedAliceDb = testEnv
        .authenticatedContext("alice", {
          email_verified: true,
          email: "alice@example.com",
        })
        .firestore();

      await assertFails(
        setDoc(
          doc(verifiedAliceDb, "tickets", "t-spoof-email"),
          validTicketData("alice", { customerEmail: "victim@example.com" })
        )
      );

      const noEmailTokenDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();

      await assertFails(
        setDoc(
          doc(noEmailTokenDb, "tickets", "t-no-token-email"),
          validTicketData("alice", { customerEmail: "alice@example.com" })
        )
      );

      await assertSucceeds(
        setDoc(
          doc(verifiedAliceDb, "tickets", "t-verified-ok"),
          validTicketData("alice", { customerEmail: "alice@example.com" })
        )
      );
    });

    it("denies invalid ticket creates and unauthorized owner updates", async () => {
      const aliceDb = testEnv
        .authenticatedContext("alice", {
          email_verified: true,
          email: "alice@example.com",
        })
        .firestore();

      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-status"),
          validTicketData("alice", { status: "closed" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-msgby"),
          validTicketData("alice", { lastMessageBy: "admin" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-cat"),
          validTicketData("alice", { category: "sales" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-prio"),
          validTicketData("alice", { priority: "urgent" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-subj"),
          validTicketData("alice", { subject: "" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-extra"),
          validTicketData("alice", { extra: 1 })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "bad-time"),
          validTicketData("alice", { createdAt: Timestamp.fromMillis(1000) })
        )
      );

      await assertSucceeds(
        setDoc(doc(aliceDb, "tickets", "t-alice"), validTicketData("alice"))
      );

      // Owner cannot set status to in_progress or resolved, cannot change priority or subject
      await assertFails(
        updateDoc(doc(aliceDb, "tickets", "t-alice"), {
          status: "in_progress",
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "client",
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "tickets", "t-alice"), {
          status: "open",
          priority: "high",
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "client",
        })
      );
      await assertFails(
        updateDoc(doc(aliceDb, "tickets", "t-alice"), {
          status: "open",
          updatedAt: serverTimestamp(),
          lastMessageAt: serverTimestamp(),
          lastMessageBy: "admin",
        })
      );
      await assertFails(deleteDoc(doc(aliceDb, "tickets", "t-alice")));
    });

    it("allows admin to list, read, and update allowed ticket fields, but denies delete or immutable edits", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "tickets", "t-alice"),
          validTicketData("alice")
        );
      });

      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      const listSnap = await assertSucceeds(getDocs(collection(adminDb, "tickets")));
      assert.equal(listSnap.size, 1);

      await assertSucceeds(
        updateDoc(doc(adminDb, "tickets", "t-alice"), {
          status: "in_progress",
          priority: "high",
          updatedAt: serverTimestamp(),
          lastMessageAt: Timestamp.fromMillis(1700000000000),
          lastMessageBy: "admin",
        })
      );

      await assertFails(
        updateDoc(doc(adminDb, "tickets", "t-alice"), {
          status: "resolved",
          subject: "Tampered",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(adminDb, "tickets", "t-alice"), {
          status: "invalid",
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(adminDb, "tickets", "t-alice")));
    });

    it("allows owner and admin to read and create ticket messages with matching roles, and blocks cross-user/tampering", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(
          doc(context.firestore(), "tickets", "t-alice"),
          validTicketData("alice")
        );
      });

      const aliceDb = testEnv
        .authenticatedContext("alice", {
          email_verified: true,
          email: "alice@example.com",
        })
        .firestore();
      const unverifiedAliceDb = testEnv
        .authenticatedContext("alice", {
          email_verified: false,
          email: "alice@example.com",
        })
        .firestore();
      const bobDb = testEnv
        .authenticatedContext("bob", {
          email_verified: true,
          email: "bob@example.com",
        })
        .firestore();
      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();

      // Owner creates client message
      await assertSucceeds(
        setDoc(
          doc(aliceDb, "tickets", "t-alice", "messages", "m-1"),
          validMessageData("alice", "client")
        )
      );
      // Unverified owner cannot create client message
      await assertFails(
        setDoc(
          doc(unverifiedAliceDb, "tickets", "t-alice", "messages", "m-unverified"),
          validMessageData("alice", "client")
        )
      );
      // Owner cannot spoof admin role or another senderUid
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "t-alice", "messages", "m-bad-role"),
          validMessageData("alice", "admin")
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "t-alice", "messages", "m-bad-uid"),
          validMessageData("bob", "client")
        )
      );

      // Admin creates admin message
      await assertSucceeds(
        setDoc(
          doc(adminDb, "tickets", "t-alice", "messages", "m-2"),
          validMessageData("admin-uid", "admin")
        )
      );
      // Admin cannot spoof client role
      await assertFails(
        setDoc(
          doc(adminDb, "tickets", "t-alice", "messages", "m-bad-admin-role"),
          validMessageData("admin-uid", "client")
        )
      );

      // Owner and admin can read messages
      const aliceMsgs = await assertSucceeds(
        getDocs(collection(aliceDb, "tickets", "t-alice", "messages"))
      );
      assert.equal(aliceMsgs.size, 2);
      const adminMsgs = await assertSucceeds(
        getDocs(collection(adminDb, "tickets", "t-alice", "messages"))
      );
      assert.equal(adminMsgs.size, 2);

      // Cross-user cannot read or create messages
      await assertFails(
        getDoc(doc(bobDb, "tickets", "t-alice", "messages", "m-1"))
      );
      await assertFails(
        getDocs(collection(bobDb, "tickets", "t-alice", "messages"))
      );
      await assertFails(
        setDoc(
          doc(bobDb, "tickets", "t-alice", "messages", "m-3"),
          validMessageData("bob", "client")
        )
      );

      // Invalid message body / extra fields / update / delete denied
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "t-alice", "messages", "m-empty"),
          validMessageData("alice", "client", { body: "" })
        )
      );
      await assertFails(
        setDoc(
          doc(aliceDb, "tickets", "t-alice", "messages", "m-long"),
          validMessageData("alice", "client", { body: "a".repeat(2001) })
        )
      );
      await assertFails(
        updateDoc(doc(aliceDb, "tickets", "t-alice", "messages", "m-1"), {
          body: "Edited",
        })
      );
      await assertFails(
        deleteDoc(doc(adminDb, "tickets", "t-alice", "messages", "m-1"))
      );
    });
  });

  describe("serverStats/{monthId}", () => {
    it("allows admin to read serverStats, denies admin writes, and denies normal and unauthenticated users", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), "serverStats", "2026-12"), {
          monthId: "2026-12",
          totalRevenue: 15000,
          activeClients: 42,
        });
      });

      const adminDb = testEnv
        .authenticatedContext("admin-uid", { email_verified: true, admin: true })
        .firestore();
      const aliceDb = testEnv
        .authenticatedContext("alice", { email_verified: true })
        .firestore();
      const unauthDb = testEnv.unauthenticatedContext().firestore();

      // Admin can read (get & list)
      const statDoc = await assertSucceeds(
        getDoc(doc(adminDb, "serverStats", "2026-12"))
      );
      assert.equal(statDoc.exists(), true);
      assert.equal(statDoc.data().totalRevenue, 15000);

      const statList = await assertSucceeds(
        getDocs(collection(adminDb, "serverStats"))
      );
      assert.equal(statList.size, 1);

      // Admin cannot write
      await assertFails(
        setDoc(doc(adminDb, "serverStats", "2027-01"), { totalRevenue: 0 })
      );
      await assertFails(
        updateDoc(doc(adminDb, "serverStats", "2026-12"), { totalRevenue: 99999 })
      );
      await assertFails(deleteDoc(doc(adminDb, "serverStats", "2026-12")));

      // Normal user and unauthenticated user cannot read or write
      for (const db of [aliceDb, unauthDb]) {
        await assertFails(getDoc(doc(db, "serverStats", "2026-12")));
        await assertFails(getDocs(collection(db, "serverStats")));
        await assertFails(
          setDoc(doc(db, "serverStats", "2027-01"), { totalRevenue: 0 })
        );
        await assertFails(
          updateDoc(doc(db, "serverStats", "2026-12"), { totalRevenue: 1 })
        );
        await assertFails(deleteDoc(doc(db, "serverStats", "2026-12")));
      }
    });
  });
});
