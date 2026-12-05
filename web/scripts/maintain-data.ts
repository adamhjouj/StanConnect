import { identifier, invoke, operator, options, project, run } from "./operator";

run(async () => {
  const args = options();
  const circle = identifier(args.circle, "--circle");
  const mode = args.mode || "retention";
  if (!["retention", "delete-user"].includes(mode) || (mode === "retention" && args.user)) {
    throw new Error("Choose --mode retention, or --mode delete-user --user <uuid>.");
  }
  const user = mode === "delete-user" ? identifier(args.user, "--user") : null;
  const result = await invoke("sc_operator_maintain", { p_circle: circle, p_user: user, p_apply: args.apply });
  if (args.apply && user) {
    // Supabase soft deletion revokes the login while preserving the pseudonymous
    // UUID referenced by the pilot's temporary no-repeat and safety history.
    const { error } = await operator().auth.admin.deleteUser(user, true);
    if (error && error.status !== 404) {
      throw new Error("Application data redacted. Supabase Auth soft deletion is still pending. Retry the same command.");
    }
  }
  console.log(JSON.stringify({ project: project().ref, ...result, softDeleteAuth: Boolean(user) }, null, 2));
});
