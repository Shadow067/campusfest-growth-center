import fs from "node:fs";
import { runCopilot } from "../lib/copilot";
import { DEFAULT_PLANS, DEFAULT_TASKS } from "../lib/seed-app";
const d = { ...JSON.parse(fs.readFileSync("data/original.json", "utf8")), tasks: DEFAULT_TASKS, campaign_plans: DEFAULT_PLANS, activity_log: [] };
let step = 0; const seen: unknown[] = [];
const fake = async (contents: any[], config: any) => {
  seen.push(JSON.parse(JSON.stringify(contents.at(-1))));
  if (step === 0) console.log("system prompt starts:", String(config.systemInstruction).slice(0, 120).replace(/\n/g, " "), "| tools:", config.tools[0].functionDeclarations.length);
  step++;
  if (step === 1) return { functionCalls: [{ id: "a1", name: "get_campaign_metrics", args: { campaign_id: "C02" } }, { id: "a2", name: "calculate", args: { expression: "93000/340" } }], candidates: [{ content: { role: "model", parts: [{ functionCall: { id: "a1", name: "get_campaign_metrics", args: { campaign_id: "C02" } } }, { functionCall: { id: "a2", name: "calculate", args: { expression: "93000/340" } } }] } }] };
  if (step === 2) return { functionCalls: [{ id: "b1", name: "propose_plan_change", args: { campaign_id: "C02", budget_next_inr: 60000, rationale: "₹274 per visitor" } }, { id: "b2", name: "query_data", args: { table: "people", filters: [{ field: "age", op: "gt", value: 1 }] } }] };
  return { text: "Paid Social costs ₹274 per visitor. I've prepared a plan change; confirm below." };
};
async function main() {
const out = await runCopilot([{ role: "user", content: "Should we cut paid social?" }], d, "2025-04-20", fake);
console.log("final:", out.text); console.log("trace:", out.trace.map((t) => `${t.ok ? "ok" : "ERR"} ${t.tool}`).join(", ")); console.log("proposals:", out.proposals.map((p) => p.summary));
const fr = (seen[1] as any).parts.map((p: any) => ({ name: p.functionResponse.name, id: p.functionResponse.id, keys: Object.keys(p.functionResponse.response) }));
console.log("function responses sent back:", JSON.stringify(fr));
console.log("error surfaced to model:", JSON.stringify((seen[2] as any).parts[1].functionResponse.response).slice(0, 120));
}
main();
