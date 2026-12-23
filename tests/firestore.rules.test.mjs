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
  setDoc,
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

describe("Firestore security rules for clients/{uid}", () => {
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
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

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
