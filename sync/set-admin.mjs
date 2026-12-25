import { readFileSync } from "node:fs";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const remove = args.includes("--remove");
  const email = args.find((a) => !a.startsWith("-"))?.trim() || "";
  return { email, remove };
}

async function main() {
  const { email, remove } = parseArgs(process.argv);
  if (!email) {
    console.error("Usage: node --env-file=.env set-admin.mjs <email> [--remove]");
    process.exit(1);
  }

  const credentialsPath = requireEnv("GOOGLE_APPLICATION_CREDENTIALS");
  const serviceAccount = JSON.parse(readFileSync(credentialsPath, "utf8"));
  const app =
    getApps().length > 0
      ? getApps()[0]
      : initializeApp({ credential: cert(serviceAccount) });

  const auth = getAuth(app);
  const user = await auth.getUserByEmail(email);
  const existingClaims = { ...(user.customClaims ?? {}) };

  if (remove) {
    delete existingClaims.admin;
    await auth.setCustomUserClaims(user.uid, existingClaims);
    console.log(`Removed admin claim from ${user.email} (uid=${user.uid}).`);
  } else {
    existingClaims.admin = true;
    await auth.setCustomUserClaims(user.uid, existingClaims);
    console.log(`Granted admin claim to ${user.email} (uid=${user.uid}).`);
  }
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Error: ${message}`);
  process.exit(1);
});
