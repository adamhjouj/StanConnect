import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
for (const file of [".env.local", ".env"]) {
  if (existsSync(file)) process.loadEnvFile(file);
}

export function identifier(value: string | undefined, label: string) {
  if (!value || !uuid.test(value)) throw new Error(`Supply a UUID for ${label}.`);
  return value.toLowerCase();
}

export function options() {
  return parseArgs({
    options: {
      apply: { type: "boolean", default: false },
      circle: { type: "string" },
      founders: { type: "string" },
      user: { type: "string" },
      mode: { type: "string" },
    },
  }).values;
}

export function project() {
  const value = process.env.EXPO_PUBLIC_SUPABASE_URL;
  if (!value) throw new Error("Set EXPO_PUBLIC_SUPABASE_URL for the target project.");
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash || url.pathname !== "/" ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("Use an HTTPS project origin or a loopback development origin.");
  }
  const ref = local ? url.host : url.hostname.split(".")[0];
  return { origin: url.origin, ref, local };
}

export function requireDemo() {
  const { ref } = project();
  if (!["local", "test", "demo"].includes(process.env.APP_ENV || "") ||
      !ref || process.env.DEMO_SUPABASE_PROJECT_REF !== ref) {
    throw new Error("Set a non-production APP_ENV and DEMO_SUPABASE_PROJECT_REF matching the isolated project (host:port on loopback).");
  }
}

export function operator() {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("Set the server-only SUPABASE_SECRET_KEY.");
  return createClient(project().origin, secret, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export async function invoke(name: string, args: Record<string, unknown>) {
  const { data, error } = await operator().rpc(name, args);
  if (error) {
    // Report only operation labels emitted by the operator migration.
    const reason = /^sc_operator_[a-z_]{1,64}$/.test(error.message) ? error.message : error.code;
    throw new Error(`${name} failed (${reason || "unavailable"}). Check the target project and migrations.`);
  }
  return data;
}

export function run(work: () => Promise<void>) {
  work().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Operator request failed.");
    process.exitCode = 1;
  });
}
