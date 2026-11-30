import fs from "node:fs";
import { executeTool, TOOL_DECLARATIONS, type Proposal } from "../lib/copilot";
import { DEFAULT_PLANS, DEFAULT_TASKS } from "../lib/seed-app";
const d = { ...JSON.parse(fs.readFileSync("data/original.json", "utf8")), tasks: DEFAULT_TASKS, campaign_plans: DEFAULT_PLANS, activity_log: [] };
const P: Proposal[] = [];
const run = (name: string, args: Record<string, unknown>) => {
  try { const r = executeTool(name, args, d, "2025-04-20", P); console.log(`\n# ${name} ${JSON.stringify(args)}\n`, JSON.stringify(r).slice(0, 600)); }
  catch (e) { console.log(`\n# ${name} ERROR:`, (e as Error).message); }
};
console.log("declarations:", TOOL_DECLARATIONS.length);
run("calculate", { expression: "93,000 / 340" });
run("calculate", { expression: "round((340+175)/2050*100; 1)" });
run("calculate", { expression: "1/0" });
run("query_data", { table: "interactions", filters: [{ field: "event_type", op: "eq", value: "brochure_download" }], group_by: ["campaign_name"], aggregate: { fn: "count" } });
run("query_data", { table: "registrations", filters: [{ field: "is_external", op: "eq", value: true }], group_by: ["week(registered_at)"], aggregate: { fn: "count" }, sort: { field: "week(registered_at)", direction: "asc" }, limit: 5 });
run("query_data", { table: "checkins", filters: [{ field: "is_verified_admission", op: "eq", value: true }, { field: "is_external", op: "eq", value: true }], group_by: ["date(occurred_at)"], aggregate: { fn: "count_distinct", field: "person_id" } });
run("query_data", { table: "people", group_by: ["person_type", "first_touch_source"], aggregate: { fn: "count" } });
run("query_data", { table: "people", filters: [{ field: "age", op: "gt", value: 20 }] });
run("query_data", { table: "campaign_metrics", fields: ["campaign_name", "cost_per_visitor", "show_rate", "health"], sort: { field: "cost_per_visitor", direction: "asc" } });
run("query_data", { table: "daily_marketing", filters: [{ field: "activity_date", op: "gte", value: "2025-03-01" }, { field: "activity_date", op: "lte", value: "2025-03-31" }], group_by: ["campaign_name"], aggregate: { fn: "sum", field: "marketing_spend_inr" } });
run("query_data", { table: "interactions", filters: [{ field: "event_type", op: "in", value: ["opted_out", "nurture_email_sent"] }], group_by: ["event_type"], aggregate: { fn: "count" } });
run("get_campaign_metrics", { campaign_id: "C99" });
run("get_weekly_trend", { metric: "verified_visitors" });
run("get_overview", { as_of: "2025-02-15" });
run("propose_task", { title: "Shift ₹20k from Creators to Referrals", campaign_id: "C05", due_date: "2025-03-05", rationale: "₹69 vs ₹337 per visitor" });
run("propose_task", { title: "bad", due_date: "next week", rationale: "x" });
run("propose_plan_change", { campaign_id: "C03", decision: "stop", rationale: "₹337 per visitor" });
run("propose_task_update", { task_id: "T-002", status: "done", rationale: "done" });
console.log("\nproposals:", P.map((p) => p.summary));
