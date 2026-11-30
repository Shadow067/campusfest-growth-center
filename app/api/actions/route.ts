import { createTask, updateTask, upsertPlan } from "@/lib/actions";
import { ok, fail, body } from "@/lib/http";
export const dynamic = "force-dynamic";
// Executes a copilot proposal after the user clicks Confirm in the chat.
export async function POST(req: Request) {
  try {
    const { kind, payload } = await body(req);
    if (kind === "task.create") return ok({ result: await createTask(payload, "copilot") });
    if (kind === "task.update") { await updateTask(payload.task_id, payload.changes ?? {}, "copilot"); return ok({ result: "updated" }); }
    if (kind === "plan.update") { await upsertPlan(payload.campaign_id, payload.changes ?? {}, "copilot"); return ok({ result: "updated" }); }
    return fail(`Unknown proposal kind ${kind}`);
  } catch (e) { return fail(e); }
}
