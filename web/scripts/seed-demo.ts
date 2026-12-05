import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { invoke, operator, options, project, requireDemo, run } from "./operator";

const demoIds = Array.from({ length: 8 }, (_, index) =>
  `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`);
type SeedResponse = {
  profile?: { userId: string } | null;
  evidence?: { id: string }[];
  membership?: { status: string } | null;
  token?: string;
  link?: string;
  inviteId?: string;
};
type FixtureCall = (method: string, path: string[], body?: Record<string, unknown>) => Promise<SeedResponse>;

run(async () => {
  requireDemo();
  const { apply } = options();
  const result = await invoke("sc_operator_demo", { p_phase: "inspect" });
  if (!apply) {
    console.log(JSON.stringify({ project: project().ref, ...result, applied: false }, null, 2));
    return;
  }
  const admin = operator();
  await invoke("sc_operator_demo", { p_phase: "circle" });
  for (const [index, id] of demoIds.entries()) {
    const email = `creator${index + 1}@example.test`;
    const existing = await admin.auth.admin.getUserById(id);
    if (existing.data.user?.email === email) continue;
    if (existing.data.user || (existing.error && existing.error.status !== 404)) {
      throw new Error("Fixture identity lookup failed. Inspect this project's synthetic Auth roster.");
    }
    const { error, data } = await admin.auth.admin.createUser({ id, email, email_confirm: true });
    if (error || data.user?.id !== id) throw new Error("Could not create the fixed synthetic Auth identity.");
  }
  // Use the ordinary authenticated profile RPC. Admin-generated sign-in links
  // for these example.test identities are never delivered or logged.
  const publishable = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!publishable) throw new Error("Set EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  const clients: SupabaseClient[] = [];
  const calls: FixtureCall[] = [];
  for (const [index] of demoIds.entries()) {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "magiclink", email: `creator${index + 1}@example.test`,
    });
    if (error) throw new Error("Could not start the isolated fixture session.");
    const client = createClient(project().origin, publishable, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { error: signInError } = await client.auth.verifyOtp({ token_hash: data.properties.hashed_token, type: "magiclink" });
    if (signInError) throw new Error("Synthetic identity verification failed.");
    async function rpc(method: string, path: string[], body: Record<string, unknown> = {}) {
      const { data: envelope, error: failure } = await client.rpc("sc_api", {
        p_method: method, p_path: path, p_body: body, p_request_id: method === "GET" ? null : crypto.randomUUID(),
      });
      if (failure || envelope?.error) {
        const code = failure?.code || envelope?.error?.code;
        const label = failure?.message?.match(/^[a-z_]+$/)?.[0];
        throw new Error(`Fixture ${method} ${path.join("/")} failed (${code || "unknown"}${label ? ", " + label : ""}).`);
      }
      return envelope?.data ?? envelope;
    }
    clients.push(client);
    calls.push(rpc);
    const me = await rpc("GET", ["me"]);
    if (!me.profile) await rpc("PUT", ["me", "profile"], {
      expectedVersion: 0, displayName: `Test creator ${index + 1}`, bio: "Synthetic test data. I make short developer demos.",
      city: "Toronto", timezone: "America/Toronto", links: [], nicheTags: ["technology"], formatTags: ["short_demo"],
      stage: "building", strengthTags: ["editing"], needTags: ["storytelling"], cardShare: true,
      aiConsent: false, pairEvidenceConsent: true, followerCount: null, followerReportedAt: null, travelNote: null,
    });
    if (!me.evidence?.length) await rpc("POST", ["me", "evidence"], {
      kind: "caption", text: "I explain developer tools with short demonstrations.", sourceUrl: null,
      pairShare: true, circleShare: false,
    });
  }
  const seeded = await invoke("sc_operator_demo", { p_phase: "provision" });
  const sponsor = calls[7];
  for (const index of [0, 1]) {
    const recipient = calls[index];
    const me = await recipient("GET", ["me"]);
    if (me.membership?.status === "admitted") continue;
    const issued = await sponsor("POST", ["invites"], { circleId: seeded.circleId,
      recipientEmail: `creator${index + 1}@example.test`, knows: true, attributionConsent: true });
    if (!issued.token && !issued.link && !issued.inviteId) throw new Error("The fixture invitation was not issued.");
    const invitation = issued.token || issued.link ? issued : await sponsor("POST", ["invites", issued.inviteId!, "reissue"], { expectedStatus: "issued" });
    const token = invitation.token || invitation.link?.split("/").at(-1);
    if (!token) throw new Error("Fixture sponsor could not obtain the one-time invite link.");
    await recipient("POST", ["invites", "redeem"], { token, knows: true, attributionConsent: true });
  }
  for (const client of clients) await client.auth.signOut({ scope: "local" });
  console.log(JSON.stringify({ project: project().ref, ...seeded }, null, 2));
});
