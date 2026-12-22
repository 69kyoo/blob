// Creates the secret shared by the Next.js server and the auth-gateway function.
// The secret goes to .env.local; only its hash goes to the database.
import { randomBytes, createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const file = ".env.local";
const env = existsSync(file) ? readFileSync(file, "utf8") : "";
let secret = env.match(/^BLOB_GATEWAY_SECRET=(\S+)$/m)?.[1];
if (!secret) {
  secret = randomBytes(32).toString("base64url");
  writeFileSync(file, env.replace(/^BLOB_GATEWAY_SECRET=.*\n?/m, "").replace(/\n*$/, "\n") + `BLOB_GATEWAY_SECRET=${secret}\n`);
}
const hash = createHash("sha256").update(secret).digest("hex");
console.log("Saved in .env.local. Run this once in the Supabase SQL editor:\n");
console.log(`insert into private.gateway_secret (secret_hash) values ('\\x${hash}') on conflict (id) do update set secret_hash = excluded.secret_hash;`);
