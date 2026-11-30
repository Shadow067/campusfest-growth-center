import "server-only";
import { getStore } from "./store";
import type { CampaignPlan, Task } from "./types";

// Every write in the app goes through these functions, whether a person clicked a button or confirmed a copilot proposal.
// Each one is logged to activity_log with who triggered it.

type Actor = "user" | "copilot";
const id = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();
const STATUSES = ["interested", "confirmed", "cancelled", "waitlisted"];

async function log(actor: Actor, action: string, details: Record<string, unknown>) {
  await getStore().insert("activity_log", [{ id: id("LOG"), at: now(), actor, action, details }]);
}
function need(cond: unknown, msg: string): asserts cond { if (!cond) throw new Error(msg); }
const isDate = (s: unknown) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

export async function createTask(input: Partial<Task>, actor: Actor = "user") {
  need(input.title && String(input.title).trim(), "A task needs a title.");
  if (input.due_date) need(isDate(input.due_date), "due_date must be YYYY-MM-DD.");
  const t: Task = {
    id: id("TASK"), title: String(input.title).trim(), description: input.description ?? null, campaign_id: input.campaign_id || null,
    owner_name: input.owner_name || null, due_date: input.due_date || null, status: (["todo", "doing", "done"].includes(String(input.status)) ? input.status : "todo") as Task["status"],
    priority: (["high", "medium", "low"].includes(String(input.priority)) ? input.priority : "medium") as Task["priority"],
    source: actor === "copilot" ? "copilot" : "manual", created_at: now(), updated_at: now(),
  };
  await getStore().insert("tasks", [t]); await log(actor, "task.create", { task_id: t.id, title: t.title, campaign_id: t.campaign_id });
  return t;
}
export async function updateTask(taskId: string, patch: Partial<Task>, actor: Actor = "user") {
  const allowed: (keyof Task)[] = ["title", "description", "campaign_id", "owner_name", "due_date", "status", "priority"];
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k as keyof Task)));
  if ("status" in clean) need(["todo", "doing", "done"].includes(String(clean.status)), "status must be todo, doing or done.");
  if (clean.due_date) need(isDate(clean.due_date), "due_date must be YYYY-MM-DD.");
  const n = await getStore().update("tasks", taskId, { ...clean, updated_at: now() });
  need(n > 0, `No task ${taskId}.`); await log(actor, "task.update", { task_id: taskId, changes: clean });
}
export async function deleteTask(taskId: string, actor: Actor = "user") {
  const n = await getStore().remove("tasks", taskId); need(n > 0, `No task ${taskId}.`); await log(actor, "task.delete", { task_id: taskId });
}

export async function upsertPlan(campaignId: string, patch: Partial<CampaignPlan>, actor: Actor = "user") {
  const allowed: (keyof CampaignPlan)[] = ["budget_next_inr", "decision", "scale_if_cpr_at_most", "stop_if_cpr_above", "notes"];
  const clean: Record<string, unknown> = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k as keyof CampaignPlan)));
  if ("decision" in clean) need(["scale", "keep", "change", "stop", "undecided"].includes(String(clean.decision)), "decision must be scale, keep, change, stop or undecided.");
  for (const k of ["budget_next_inr", "scale_if_cpr_at_most", "stop_if_cpr_above"]) if (k in clean && clean[k] !== null) { clean[k] = Number(clean[k]); need(Number.isFinite(clean[k]) && (clean[k] as number) >= 0, `${k} must be a non-negative number.`); }
  const store = getStore();
  const n = await store.update("campaign_plans", campaignId, { ...clean, updated_at: now() });
  if (n === 0) await store.insert("campaign_plans", [{ campaign_id: campaignId, budget_next_inr: null, decision: "undecided", scale_if_cpr_at_most: null, stop_if_cpr_above: null, notes: null, ...clean, updated_at: now() }]);
  await log(actor, "plan.update", { campaign_id: campaignId, changes: clean });
}

export async function updateCampaign(campaignId: string, patch: Record<string, unknown>, actor: Actor = "user") {
  const allowed = ["owner_name", "objective", "target_audience", "planned_start_at", "planned_end_at"];
  const clean = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
  const n = await getStore().update("campaigns", campaignId, clean); need(n > 0, `No campaign ${campaignId}.`);
  await log(actor, "campaign.update", { campaign_id: campaignId, changes: clean });
}

const DM_NUM = ["impressions", "clicks", "reported_reach", "landing_page_sessions", "registration_starts", "marketing_spend_inr"];
export async function addDailyMarketing(row: Record<string, unknown>, campaign: { campaign_id: string; campaign_name: string; owner_name: string; owner_id: string }, actor: Actor = "user") {
  need(isDate(row.activity_date), "activity_date must be YYYY-MM-DD.");
  const r: Record<string, unknown> = { activity_id: `AD-${campaign.campaign_id}-APP-${Date.now().toString(36)}`, campaign_id: campaign.campaign_id, campaign_name: campaign.campaign_name, owner_name: campaign.owner_name, owner_id: campaign.owner_id, activity_date: row.activity_date, platform: "manual entry" };
  for (const k of DM_NUM) { const v = Number(row[k] ?? 0); need(Number.isFinite(v) && (v >= 0 || k === "marketing_spend_inr"), `${k} must be a non-negative number.`); r[k] = Math.round(v); }
  await getStore().insert("daily_marketing", [r]); await log(actor, "marketing.add", { activity_id: r.activity_id, campaign_id: campaign.campaign_id, date: row.activity_date, spend: r.marketing_spend_inr });
  return r;
}
export async function updateDailyMarketing(activityId: string, patch: Record<string, unknown>, actor: Actor = "user") {
  const clean: Record<string, number> = {};
  // Spend may be negative: the source posts credits (refunds, reversals) as negative net spend on their posting date.
  for (const k of DM_NUM) if (k in patch) { const v = Number(patch[k]); need(Number.isFinite(v) && (v >= 0 || k === "marketing_spend_inr"), `${k} must be a non-negative number.`); clean[k] = Math.round(v); }
  const n = await getStore().update("daily_marketing", activityId, clean); need(n > 0, `No marketing row ${activityId}.`);
  await log(actor, "marketing.update", { activity_id: activityId, changes: clean });
}
export async function deleteDailyMarketing(activityId: string, actor: Actor = "user") {
  const n = await getStore().remove("daily_marketing", activityId); need(n > 0, `No marketing row ${activityId}.`);
  await log(actor, "marketing.delete", { activity_id: activityId });
}

export async function setRegistrationStatus(reg: { registration_id: string; person_id: string; person_name: string; campaign_id: string | null; campaign_name: string | null; owner_name: string | null; owner_id: string | null }, status: string, effectiveAt: string, actor: Actor = "user") {
  need(STATUSES.includes(status), `status must be one of ${STATUSES.join(", ")}.`);
  need(!Number.isNaN(Date.parse(effectiveAt)), "effective_at must be a date-time.");
  const row = { history_id: id("RH-APP"), registration_id: reg.registration_id, person_id: reg.person_id, person_name: reg.person_name, campaign_id: reg.campaign_id, campaign_name: reg.campaign_name, owner_name: reg.owner_name, owner_id: reg.owner_id, effective_at: effectiveAt, status };
  await getStore().insert("registration_history", [row]); await log(actor, "registration.status", { registration_id: reg.registration_id, status, effective_at: effectiveAt });
}

export async function addCheckin(p: { person_id: string; person_name: string; registration_id: string | null; campaign_id: string | null; campaign_name: string | null; owner_name: string | null; owner_id: string | null }, occurredAt: string, result: string, verification: string, actor: Actor = "user") {
  need(["admitted", "denied", "pending"].includes(result), "result must be admitted, denied or pending.");
  need(["verified", "unverified"].includes(verification), "verification must be verified or unverified.");
  const row = { event_id: id("CHK-APP"), ...p, occurred_at: occurredAt, result, verification, source: "manual" };
  await getStore().insert("checkins", [row]); await log(actor, "checkin.add", { person_id: p.person_id, result, verification, occurred_at: occurredAt });
}

export async function addTargetVersion(t: { target_version: string; effective_at: string; identified_external_people_goal: number; registration_goal: number; unique_external_visitors_goal: number; marketing_budget_inr: number }, actor: Actor = "user") {
  need(t.target_version?.trim(), "Name the target version.");
  need(!Number.isNaN(Date.parse(t.effective_at)), "effective_at must be a date-time.");
  for (const k of ["identified_external_people_goal", "registration_goal", "unique_external_visitors_goal", "marketing_budget_inr"] as const) need(Number(t[k]) >= 0, `${k} must be a non-negative number.`);
  await getStore().insert("targets", [{ ...t }]); await log(actor, "target.add", t);
}

export async function resetAll() { await getStore().reset(); await log("user", "data.reset", { note: "Restored the original RISA dataset and default plan/tasks." }); }
