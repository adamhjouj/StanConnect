import { identifier, invoke, options, project, run } from "./operator";

run(async () => {
  const args = options();
  const circle = identifier(args.circle, "--circle");
  const founders = (args.founders || "").split(",").map(value => identifier(value.trim(), "--founders"));
  if (new Set(founders).size !== 3 || founders.length !== 3) {
    throw new Error("Supply three distinct verified Auth UUIDs, separated by commas.");
  }
  const result = await invoke("sc_operator_bootstrap", {
    p_circle: circle, p_founders: founders, p_apply: args.apply,
  });
  console.log(JSON.stringify({ project: project().ref, ...result }, null, 2));
});
