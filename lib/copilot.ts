import "server-only";
import { FunctionCallingConfigMode, GoogleGenAI, ThinkingLevel, type Content, type FunctionCall } from "@google/genai";
import { alerts, campaignMetrics, overview, registrationPace, snapshot, weeklyTrend, type TrendMetric } from "./metrics";
import { calculate, QUERY_TABLES, runQuery, type QueryInput } from "./query";
import type { DataSet } from "./types";

export const DATA_DICTIONARY = {
  about: "CampusFest 2025 (fictional, 12–13 April 2025). Records cover 15 Jan–20 Apr 2025. All money is INR. Source data comes from the RISA attendee dataset; users may have edited it in this app.",
  snapshot_rule: "Every number is as of the end of the selected date in Asia/Kolkata. Duplicate source IDs (import retries) are counted once.",
  metric_definitions: {
    identified_people: "Distinct external person_id first seen on or before the date. Campaign = their fixed first-touch campaign.",
    registrations: "Distinct registrations of external people (gross, any status). net_registrations excludes cancelled. Status = latest status version on or before the date.",
    verified_visitors: "Distinct external people with an admitted AND verified check-in. This is actual attendance. Denied, pending or unverified check-ins do not count. Staff/internal/test people never count.",
    attribution: "Single-touch: a visitor belongs to the campaign on their registration; walk-ins with no registration use their first-touch campaign or are 'unattributed'.",
    show_rate: "Verified visitors who came through a registration ÷ registrations (gross).",
    cost_per_registration: "Campaign spend ÷ registrations. cost_per_visitor = spend ÷ verified visitors.",
    spend: "marketing_spend_inr is net posted spend per campaign per day: debits less credits on the posting date, so some rows are negative (refunds/reversals), including rows posted after the event. Totals are net.",
    anonymous_activity: "impressions, clicks, landing_page_sessions, registration_starts and reported_reach are platform event counts from daily marketing rows. They are NOT unique people; summing reported_reach overstates reach.",
    health: "Per campaign: Scale if cost per registration ≤ the plan's scale line, Stop if > its stop line, Change in between; needs 20+ registrations. Lines live in campaign_plans (editable, they are decisions, not facts).",
    projection: "Before the event: registrations = current + last-14-day daily rate × days to event; visitors = that × show rate (69% assumption from 2025 when no check-ins exist). This is a straight-line estimate, not a forecast model.",
  },
  tables: {
    people: "person_id, person_name, person_type (external|internal|staff|test), first_seen_at, first_touch_source (campaign|walk_in|internal_registration|event_access), first_campaign_id/name, owner_name, + is_external, is_verified_visitor",
    interactions: "interaction_id, person_id, campaign_id/name, occurred_at, event_type (page_visit, brochure_download, registration_start, event_question_submitted, nurture_email_sent, nurture_email_opened, nurture_email_clicked, opted_out), detail",
    registrations: "registration_id, person_id, campaign_id/name, owner_name, registered_at, + status (current), status_effective_at, is_external",
    registration_history: "history_id, registration_id, effective_at, status — every status version",
    checkins: "event_id, person_id, registration_id, campaign_id/name, occurred_at, result (admitted|denied|pending), verification (verified|unverified), source (scanner|manual), + is_verified_admission, is_external",
    daily_marketing: "activity_id, campaign_id/name, owner_name, activity_date, impressions, clicks, reported_reach, landing_page_sessions, registration_starts, marketing_spend_inr, platform",
    campaigns: "campaign_id, campaign_name, channel, target_audience, objective, owner_name, planned_start_at, planned_end_at",
    campaign_metrics: "one computed row per campaign: spend_inr, identified_people, registrations, net_registrations, confirmed, cancelled, waitlisted, verified_visitors, ctr, show_rate, cost_per_registration, cost_per_visitor, share_of_spend, share_of_visitors, last14_registrations, health, bottleneck_stage, plan_decision, plan_budget_next_inr",
    targets: "target_version, effective_at, identified_external_people_goal, registration_goal, unique_external_visitors_goal, marketing_budget_inr",
    tasks: "id, title, description, campaign_id, owner_name, due_date, status (todo|doing|done), priority, source (manual|copilot)",
    campaign_plans: "campaign_id, budget_next_inr, decision (scale|keep|change|stop|undecided), scale_if_cpr_at_most, stop_if_cpr_above, notes",
  },
  not_in_the_data: [
    "Demographics (age, gender, year of study), colleges or institutions people belong to, cities or locations.",
    "Ticket prices, revenue, sponsorship, or the cost of the venue, artists or operations.",
    "Venue capacity or crowd limits (the waitlist status exists, but no capacity figure).",
    "Why people cancelled, didn't come, or opted out; satisfaction or feedback.",
    "Unique reach across campaigns, or multi-touch journeys beyond the recorded first-touch / registration source.",
    "Per-person ad cost: spend is only known per campaign per day.",
    "Anything about a 2026 edition: the plan values are team assumptions stored in campaign_plans, not outcomes.",
  ],
};

const asOfProp = { as_of: { type: "string", description: "Snapshot date YYYY-MM-DD (end of day IST). Omit to use the date the user has selected in the app." } };
export const TOOL_DECLARATIONS = [
  { name: "get_overview", description: "Headline funnel vs targets, budget, registration status counts, projection and its method, data-quality notes.", parametersJsonSchema: { type: "object", properties: { ...asOfProp } } },
  { name: "get_campaign_metrics", description: "Per-campaign funnel, conversion rates, costs, health (scale/change/stop) and biggest bottleneck stage vs the all-campaign average. Omit campaign_id for all campaigns plus totals.", parametersJsonSchema: { type: "object", properties: { ...asOfProp, campaign_id: { type: "string", description: "e.g. C01. Omit for all." } } } },
  { name: "get_weekly_trend", description: "Weekly series (weeks start Monday, IST) with cumulative totals.", parametersJsonSchema: { type: "object", properties: { ...asOfProp, metric: { type: "string", enum: ["registrations", "spend_inr", "verified_visitors", "identified_people", "registration_starts", "clicks", "impressions", "landing_page_sessions", "cancellations"] }, campaign_id: { type: "string" } }, required: ["metric"] } },
  { name: "get_registration_pace", description: "Cumulative registrations per week vs a straight-line pace to the current registration goal.", parametersJsonSchema: { type: "object", properties: { ...asOfProp } } },
  { name: "get_alerts", description: "Current red/amber flags: campaign health, low show rates, slowing registrations, projected misses, overspend.", parametersJsonSchema: { type: "object", properties: { ...asOfProp } } },
  {
    name: "query_data",
    description: "Flexible read-only query over the live, de-duplicated tables for anything the other tools don't cover. Filter, group (fields or date(f)/week(f)/month(f) of a timestamp), and aggregate (count, count_distinct, sum, avg, min, max). Without aggregate/group_by it returns matching rows. Call get_data_dictionary first if unsure of fields.",
    parametersJsonSchema: {
      type: "object",
      properties: {
        ...asOfProp,
        table: { type: "string", enum: [...QUERY_TABLES] },
        filters: { type: "array", items: { type: "object", properties: { field: { type: "string" }, op: { type: "string", enum: ["eq", "ne", "gt", "gte", "lt", "lte", "in", "contains", "is_null", "not_null"] }, value: { description: "string, number, or array for 'in'" } }, required: ["field", "op"] } },
        group_by: { type: "array", items: { type: "string" } },
        aggregate: { type: "object", properties: { fn: { type: "string", enum: ["count", "count_distinct", "sum", "avg", "min", "max"] }, field: { type: "string" } }, required: ["fn"] },
        fields: { type: "array", items: { type: "string" }, description: "Columns to return when listing rows." },
        sort: { type: "object", properties: { field: { type: "string" }, direction: { type: "string", enum: ["asc", "desc"] } }, required: ["field"] },
        limit: { type: "integer", description: "Max rows/groups returned (default 25, max 200)." },
      },
      required: ["table"],
    },
  },
  { name: "calculate", description: "Evaluate arithmetic exactly. Use for every derived number you state (ratios, differences, shares, what-ifs). Supports + - * / ^ ( ) and % (as /100), min(a;b), max(a;b), round(x;digits), abs, sqrt, log, exp. Separate function arguments with ';'. Commas are read as thousand separators.", parametersJsonSchema: { type: "object", properties: { expression: { type: "string" }, label: { type: "string", description: "What the number means" } }, required: ["expression"] } },
  { name: "get_data_dictionary", description: "Tables, fields, metric definitions and — importantly — what the data does NOT contain. Use it before answering questions that may be outside the data.", parametersJsonSchema: { type: "object", properties: {} } },
  { name: "list_tasks", description: "Tasks in the management tool, optionally filtered.", parametersJsonSchema: { type: "object", properties: { status: { type: "string", enum: ["todo", "doing", "done"] }, campaign_id: { type: "string" }, owner_name: { type: "string" } } } },
  { name: "get_activity_log", description: "Recent changes made in the app (data edits, plan changes, tasks), newest first. Use to explain why numbers changed.", parametersJsonSchema: { type: "object", properties: { limit: { type: "integer" } } } },
  {
    name: "propose_task", description: "Propose a new task for the user to confirm. Nothing is saved until the user clicks Confirm in the chat. Use after a recommendation the user wants to act on.",
    parametersJsonSchema: { type: "object", properties: { title: { type: "string" }, description: { type: "string" }, campaign_id: { type: "string" }, owner_name: { type: "string", description: "Use the campaign's owner unless the user says otherwise." }, due_date: { type: "string", description: "YYYY-MM-DD" }, priority: { type: "string", enum: ["high", "medium", "low"] }, rationale: { type: "string", description: "The evidence behind it, with numbers." } }, required: ["title", "rationale"] },
  },
  {
    name: "propose_task_update", description: "Propose changing an existing task (status, owner, due date, priority). The user must confirm.",
    parametersJsonSchema: { type: "object", properties: { task_id: { type: "string" }, status: { type: "string", enum: ["todo", "doing", "done"] }, owner_name: { type: "string" }, due_date: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low"] }, rationale: { type: "string" } }, required: ["task_id", "rationale"] },
  },
  {
    name: "propose_plan_change", description: "Propose changing a campaign's plan: next-edition budget, decision (scale/keep/change/stop), or its scale/stop cost-per-registration lines. The user must confirm.",
    parametersJsonSchema: { type: "object", properties: { campaign_id: { type: "string" }, budget_next_inr: { type: "number" }, decision: { type: "string", enum: ["scale", "keep", "change", "stop", "undecided"] }, scale_if_cpr_at_most: { type: "number" }, stop_if_cpr_above: { type: "number" }, notes: { type: "string" }, rationale: { type: "string" } }, required: ["campaign_id", "rationale"] },
  },
];

export type Proposal = { id: string; kind: "task.create" | "task.update" | "plan.update"; summary: string; rationale: string; payload: Record<string, unknown> };
export type TraceItem = { tool: string; args: Record<string, unknown>; ok: boolean; preview: string };

function compact(v: unknown, max = 14000): unknown {
  const s = JSON.stringify(v);
  if (s.length <= max) return v;
  return { truncated: true, note: "Result too long; narrow the query (filters, group_by, limit).", head: s.slice(0, max) };
}

export function executeTool(name: string, args: Record<string, unknown>, data: DataSet, defaultAsOf: string, proposals: Proposal[]): unknown {
  const asOf = (typeof args.as_of === "string" && args.as_of) || defaultAsOf;
  const s = () => snapshot(data, asOf);
  const campaignIds = data.campaigns.map((c) => c.campaign_id);
  const checkCampaign = (c: unknown) => { if (c && !campaignIds.includes(String(c))) throw new Error(`Unknown campaign_id ${c}. Valid: ${campaignIds.join(", ")}`); };
  switch (name) {
    case "get_overview": return overview(s());
    case "get_campaign_metrics": {
      checkCampaign(args.campaign_id);
      const cm = campaignMetrics(s());
      const rows = args.campaign_id ? cm.rows.filter((r) => r.campaign_id === args.campaign_id) : cm.rows;
      return { as_of: asOf, campaigns: rows, ...(args.campaign_id ? {} : { totals: cm.totals, unattributed_visitors: cm.unattributed_visitors }) };
    }
    case "get_weekly_trend": checkCampaign(args.campaign_id); return { as_of: asOf, metric: args.metric, campaign_id: args.campaign_id ?? "all", weeks: weeklyTrend(s(), args.metric as TrendMetric, (args.campaign_id as string) ?? null) };
    case "get_registration_pace": { const snap = s(); return { as_of: asOf, goal: snap.target?.registration_goal, target_version: snap.target?.target_version, weeks: registrationPace(snap) }; }
    case "get_alerts": return { as_of: asOf, alerts: alerts(s()) };
    case "query_data": return { as_of: asOf, ...runQuery(s(), args as unknown as QueryInput, data.registration_history as unknown as Record<string, unknown>[]) };
    case "calculate": return { expression: args.expression, label: args.label ?? null, result: calculate(String(args.expression)) };
    case "get_data_dictionary": return DATA_DICTIONARY;
    case "list_tasks": {
      const t = data.tasks.filter((x) => (!args.status || x.status === args.status) && (!args.campaign_id || x.campaign_id === args.campaign_id) && (!args.owner_name || (x.owner_name ?? "").toLowerCase().includes(String(args.owner_name).toLowerCase())));
      return { count: t.length, tasks: t };
    }
    case "get_activity_log": return { entries: [...data.activity_log].sort((a, b) => b.at.localeCompare(a.at)).slice(0, Math.min(Number(args.limit) || 20, 50)) };
    case "propose_task": {
      checkCampaign(args.campaign_id);
      if (args.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(String(args.due_date))) throw new Error("due_date must be YYYY-MM-DD");
      const camp = data.campaigns.find((c) => c.campaign_id === args.campaign_id);
      const payload = { title: args.title, description: args.description ?? null, campaign_id: args.campaign_id ?? null, owner_name: args.owner_name ?? camp?.owner_name ?? null, due_date: args.due_date ?? null, priority: args.priority ?? "medium" };
      const p: Proposal = { id: `P${proposals.length + 1}`, kind: "task.create", summary: `New task: ${payload.title}${payload.owner_name ? ` · ${payload.owner_name}` : ""}${payload.due_date ? ` · due ${payload.due_date}` : ""}`, rationale: String(args.rationale ?? ""), payload };
      proposals.push(p); return { status: "awaiting_user_confirmation", proposal_id: p.id, note: "Not saved. The user sees a Confirm button." };
    }
    case "propose_task_update": {
      const t = data.tasks.find((x) => x.id === args.task_id); if (!t) throw new Error(`No task ${args.task_id}. Call list_tasks for ids.`);
      const { task_id, rationale, ...changes } = args; const clean = Object.fromEntries(Object.entries(changes).filter(([k, v]) => v != null && k !== "as_of"));
      const p: Proposal = { id: `P${proposals.length + 1}`, kind: "task.update", summary: `Update task "${t.title}": ${Object.entries(clean).map(([k, v]) => `${k} → ${v}`).join(", ")}`, rationale: String(rationale ?? ""), payload: { task_id, changes: clean } };
      proposals.push(p); return { status: "awaiting_user_confirmation", proposal_id: p.id };
    }
    case "propose_plan_change": {
      checkCampaign(args.campaign_id); if (!args.campaign_id) throw new Error("campaign_id is required");
      const { campaign_id, rationale, ...changes } = args; const clean = Object.fromEntries(Object.entries(changes).filter(([k, v]) => v != null && k !== "as_of"));
      const name = data.campaigns.find((c) => c.campaign_id === campaign_id)?.campaign_name;
      const p: Proposal = { id: `P${proposals.length + 1}`, kind: "plan.update", summary: `Change plan for ${name}: ${Object.entries(clean).map(([k, v]) => `${k} → ${v}`).join(", ")}`, rationale: String(rationale ?? ""), payload: { campaign_id, changes: clean } };
      proposals.push(p); return { status: "awaiting_user_confirmation", proposal_id: p.id };
    }
    default: throw new Error(`Unknown tool ${name}`);
  }
}

function systemPrompt(data: DataSet, asOf: string) {
  const ev = data.event[0];
  const camps = data.campaigns.map((c) => `${c.campaign_id} ${c.campaign_name} (owner ${c.owner_name})`).join("; ");
  return `You are the Growth Analyst & Copilot inside the CampusFest Growth Center, used by the festival's marketing team.

CONTEXT
- Event: ${ev?.event_name ?? "CampusFest"}, ${ev?.event_starts_at} to ${ev?.event_ends_at} (IST). Data covers ${ev?.history_start} to ${ev?.history_end}.
- The user is looking at the dashboard as of ${asOf} (end of day IST). Use that date unless they ask about another.
- Campaigns: ${camps}.
- The data is live: users can edit it at any time. Never rely on numbers from memory or from earlier in this chat if they might have changed — call a tool.

HOW TO ANSWER
1. Ground every number in a tool result from THIS turn. Never invent or estimate a figure the tools didn't return. For any number you derive (ratio, difference, share, what-if), use the calculate tool.
2. Be concise: lead with the answer, then the key evidence (numbers, with the metric name), then a recommendation if useful. Use short bullet lists or a compact table only when comparing several items.
3. Separate evidence from assumption. Label anything that is not directly in the data as "Assumption:" or "Inference:". Attribution is single-touch; correlation is not proof of cause.
4. If the data cannot answer (see get_data_dictionary.not_in_the_data, or a query returns nothing), say so plainly, explain what is missing, and offer the closest answer the data does support. Do not guess. If evidence is thin (small counts, <20 registrations, one week), say the evidence is insufficient.
5. Recommendations should name what to scale, change or stop, why (numbers), and the expected effect stated as an estimate with its assumption.
6. To act, use propose_task / propose_task_update / propose_plan_change. These only create a proposal the user confirms in the UI — say "I've prepared it; confirm below to save it." Never claim something was saved. Propose actions only when the user asks for one or agrees to your suggestion, unless one is clearly the natural next step.
7. Money is INR (₹, Indian grouping e.g. ₹1,23,456). Percentages to one decimal place at most.
8. Be efficient: you have about 40 seconds. get_campaign_metrics (all campaigns) answers most performance questions in one call. Request independent tools together in the same step. Aim for 1–3 steps, then answer.
9. You can't change source data (spend, registrations, check-ins) yourself; the user edits those on the Data page.`;
}

type GenResult = { functionCalls?: FunctionCall[]; text?: string; candidates?: { content?: Content }[] };
type Generate = (contents: Content[], config: Record<string, unknown>) => Promise<GenResult>;

const THINKING: Record<string, ThinkingLevel> = { minimal: ThinkingLevel.MINIMAL, low: ThinkingLevel.LOW, medium: ThinkingLevel.MEDIUM, high: ThinkingLevel.HIGH };

export async function runCopilot(messages: { role: "user" | "assistant"; content: string }[], data: DataSet, asOf: string, generate?: Generate) {
  // Vercel's free plan stops a request after ~60 s, so the whole answer must fit in a time budget.
  const budgetMs = Number(process.env.COPILOT_BUDGET_MS) || 50000;
  const deadline = Date.now() + budgetMs;
  const left = () => deadline - Date.now();
  // Models to try in order: the configured one, an optional fallback, then Google's "latest Flash" alias.
  const models = [...new Set([process.env.GEMINI_MODEL, process.env.GEMINI_FALLBACK_MODEL, "gemini-flash-latest"].filter(Boolean) as string[])];
  let model = models[0];
  let preferred = 0; // once a model answers, stick with it for the rest of this request
  if (!generate) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) throw Object.assign(new Error("The copilot isn't configured: set GEMINI_API_KEY on the server."), { code: "no_key" });
    const ai = new GoogleGenAI({ apiKey });
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    // Retries temporary overloads (503/429/500) briefly, then moves to the next model; skips models that don't exist (404).
    generate = async (contents, config) => {
      let last: unknown;
      for (let mi = preferred; mi < models.length; mi++) {
        const m = models[mi];
        for (let attempt = 0; attempt < 2; attempt++) {
          if (left() < 4000) throw Object.assign(new Error("time budget used up"), { code: "budget" });
          const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), Math.min(left() - 1500, 30000));
          try {
            const r = (await ai.models.generateContent({ model: m, contents, config: { ...config, abortSignal: ctrl.signal } })) as unknown as GenResult;
            model = m; preferred = mi; return r;
          } catch (e) {
            last = e; const msg = String((e as Error)?.message ?? e);
            if (ctrl.signal.aborted) break; // this model is too slow right now: try the next one
            if (/\b404\b|NOT_FOUND|no longer available|not supported/i.test(msg)) break;
            if (!/\b(503|429|500)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|INTERNAL/i.test(msg)) throw e;
            await sleep(600 * (attempt + 1));
          } finally { clearTimeout(timer); }
        }
      }
      throw last ?? new Error("No model available");
    };
  }
  const contents: Content[] = messages.slice(-16).map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const level = THINKING[(process.env.GEMINI_THINKING || "low").toLowerCase()] ?? ThinkingLevel.LOW;
  const config: Record<string, unknown> = { systemInstruction: systemPrompt(data, asOf), tools: [{ functionDeclarations: TOOL_DECLARATIONS }], temperature: 0.2, thinkingConfig: { thinkingLevel: level } };
  const trace: TraceItem[] = []; const proposals: Proposal[] = [];
  const evidence = () => trace.filter((t) => t.ok).map((t) => `- ${t.tool}: ${t.preview.slice(0, 160)}`).join("\n");
  try {
    for (let step = 0; step < 6; step++) {
      // Running low on time with evidence in hand: ask for the final answer without more tool calls.
      const wrapUp = step > 0 && left() < 18000;
      const cfg = wrapUp ? { ...config, toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } } : config;
      if (wrapUp) contents.push({ role: "user", parts: [{ text: "Time is nearly up: answer now from the tool results above. Say briefly if anything is left unchecked." }] });
      const res = await generate(contents, cfg);
      const calls: FunctionCall[] = wrapUp ? [] : res.functionCalls ?? [];
      if (!calls.length) return { text: res.text ?? "(no answer)", trace, proposals, model };
      contents.push(res.candidates?.[0]?.content ?? { role: "model", parts: calls.map((c) => ({ functionCall: c })) });
      const parts = calls.map((c) => {
        const args = (c.args ?? {}) as Record<string, unknown>;
        let response: Record<string, unknown>;
        try { const out = compact(executeTool(c.name!, args, data, asOf, proposals)); response = { result: out }; trace.push({ tool: c.name!, args, ok: true, preview: JSON.stringify(out).slice(0, 300) }); }
        catch (e) { const msg = (e as Error).message; response = { error: msg }; trace.push({ tool: c.name!, args, ok: false, preview: msg }); }
        return { functionResponse: { name: c.name, id: c.id, response } };
      });
      contents.push({ role: "user", parts });
    }
    const res = await generate(contents, { ...config, toolConfig: { functionCallingConfig: { mode: FunctionCallingConfigMode.NONE } } });
    return { text: res.text ?? "(no answer)", trace, proposals, model };
  } catch (e) {
    // Out of time or the model is unavailable: return what was gathered instead of failing outright.
    if (trace.length || proposals.length) {
      return { text: `The AI model was too slow or busy to finish the write-up, so here is the evidence it gathered (open "Evidence" for details). Please ask again in a moment.\n${evidence()}`, trace, proposals, model };
    }
    throw e;
  }
}
