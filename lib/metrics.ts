import type { Campaign, CampaignPlan, Checkin, DataSet, DailyMarketing, Interaction, Person, Registration, RegistrationHistory, Target, Task } from "./types";

// ------------------------------------------------------------------------------------------
// Metric definitions (also listed in README "Metric definitions" and in the copilot's data dictionary)
//  - Snapshot date D means the end of D in Asia/Kolkata. Nothing after that moment is counted.
//  - Exact repeated source IDs are import copies: counted once.
//  - People = distinct external person_id first seen on or before D.
//  - Registrations = distinct registrations of external people registered on or before D (gross, any status).
//    Status = latest registration_history version effective on or before D. Net registrations exclude "cancelled".
//  - Verified visitors = distinct external person_id with an admitted + verified check-in on or before D.
//  - Attribution: a visitor counts for the campaign on their registration; walk-ins without a registration
//    use their first-touch campaign, else "unattributed". This is a single-touch (source) attribution.
//  - Spend and anonymous activity (impressions, clicks, sessions, registration starts) come from daily marketing
//    rows with activity_date on or before D. These are platform counts, not unique people.
// ------------------------------------------------------------------------------------------

const IST_MS = 5.5 * 3600 * 1000;
export const ms = (s: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return Date.parse(s + "T00:00:00+05:30");
  return Date.parse(s);
};
export const endOfDayIST = (d: string) => Date.parse(d + "T23:59:59.999+05:30");
export const istDate = (s: string | number) => new Date((typeof s === "number" ? s : ms(s)) + IST_MS).toISOString().slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
export const weekStart = (d: string) => { // Monday of the IST week
  const dt = new Date(d + "T00:00:00Z"); const wd = (dt.getUTCDay() + 6) % 7; return addDays(d, -wd);
};
const div = (a: number, b: number) => (b > 0 ? a / b : null);
const r2 = (x: number | null) => (x == null ? null : Math.round(x * 100) / 100);
const r4 = (x: number | null) => (x == null ? null : Math.round(x * 10000) / 10000);

function dedupe<T>(rows: T[], key: keyof T): { rows: T[]; dupes: number } {
  const seen = new Set<unknown>(); const out: T[] = [];
  for (const r of rows) { const k = r[key]; if (seen.has(k)) continue; seen.add(k); out.push(r); }
  return { rows: out, dupes: rows.length - out.length };
}

export type RegView = Registration & { status: string; status_effective_at: string | null; is_external: boolean };
export type Snapshot = {
  asOf: string; asOfMs: number;
  event: DataSet["event"][number]; target: Target | null; targetHistory: Target[];
  campaigns: Campaign[]; plans: CampaignPlan[]; tasks: Task[];
  daily: DailyMarketing[]; people: Person[]; externalIds: Set<string>;
  interactions: Interaction[]; registrations: RegView[]; checkins: Checkin[];
  visitorIds: Set<string>; visitorCampaign: Map<string, string>;
  dupes: Record<string, number>;
};

export function defaultAsOf(d: DataSet) {
  return d.event[0]?.history_end ? istDate(d.event[0].history_end) : istDate(Date.now());
}

export function snapshot(d: DataSet, asOf?: string): Snapshot {
  const date = asOf && /^\d{4}-\d{2}-\d{2}$/.test(asOf) ? asOf : defaultAsOf(d);
  const T = endOfDayIST(date);
  const dupes: Record<string, number> = {};
  const dd = <K extends keyof DataSet>(name: K, key: string) => {
    const res = dedupe(d[name] as Record<string, unknown>[], key); dupes[name] = res.dupes; return res.rows as unknown as DataSet[K];
  };
  const people = (dd("people", "person_id") as Person[]).filter((p) => ms(p.first_seen_at) <= T);
  const allPeople = dd("people", "person_id") as Person[];
  const externalIds = new Set(allPeople.filter((p) => p.person_type === "external").map((p) => p.person_id));
  const daily = (dd("daily_marketing", "activity_id") as DailyMarketing[]).filter((r) => ms(String(r.activity_date).slice(0, 10)) <= T);
  const interactions = (dd("interactions", "interaction_id") as Interaction[]).filter((r) => ms(r.occurred_at) <= T);
  const hist = (dd("registration_history", "history_id") as RegistrationHistory[]).filter((h) => ms(h.effective_at) <= T);
  const latest = new Map<string, RegistrationHistory>();
  for (const h of hist) {
    const cur = latest.get(h.registration_id);
    if (!cur || ms(h.effective_at) > ms(cur.effective_at) || (ms(h.effective_at) === ms(cur.effective_at) && h.history_id > cur.history_id)) latest.set(h.registration_id, h);
  }
  const registrations: RegView[] = (dd("registrations", "registration_id") as Registration[])
    .filter((r) => ms(r.registered_at) <= T)
    .map((r) => {
      const h = latest.get(r.registration_id);
      return { ...r, status: h?.status ?? "interested", status_effective_at: h?.effective_at ?? null, is_external: externalIds.has(r.person_id) };
    });
  const checkins = (dd("checkins", "event_id") as Checkin[]).filter((c) => ms(c.occurred_at) <= T);
  const regById = new Map(registrations.map((r) => [r.registration_id, r]));
  const personById = new Map(allPeople.map((p) => [p.person_id, p]));
  const visitorIds = new Set<string>(); const visitorCampaign = new Map<string, string>();
  for (const c of checkins) {
    if (c.result !== "admitted" || c.verification !== "verified" || !externalIds.has(c.person_id)) continue;
    if (visitorIds.has(c.person_id)) continue;
    visitorIds.add(c.person_id);
    const reg = c.registration_id ? regById.get(c.registration_id) : undefined;
    const camp = reg?.campaign_id ?? personById.get(c.person_id)?.first_campaign_id ?? "unattributed";
    visitorCampaign.set(c.person_id, camp || "unattributed");
  }
  const targets = [...(dd("targets", "target_version") as Target[])].sort((a, b) => ms(a.effective_at) - ms(b.effective_at));
  const effective = targets.filter((t) => ms(t.effective_at) <= T);
  return {
    asOf: date, asOfMs: T, event: d.event[0], target: effective.at(-1) ?? targets[0] ?? null, targetHistory: targets,
    campaigns: dd("campaigns", "campaign_id") as Campaign[], plans: d.campaign_plans, tasks: d.tasks,
    daily, people, externalIds, interactions, registrations, checkins, visitorIds, visitorCampaign, dupes,
  };
}

// ---------------- campaign metrics ----------------
export type CampaignMetrics = {
  campaign_id: string; campaign_name: string; channel: string; owner_name: string;
  spend_inr: number; impressions: number; clicks: number; landing_page_sessions: number; registration_starts: number; reported_reach_sum: number;
  identified_people: number; registrations: number; net_registrations: number; confirmed: number; cancelled: number; waitlisted: number; interested: number;
  verified_visitors: number; visitors_from_registrations: number;
  ctr: number | null; session_rate: number | null; start_rate: number | null; people_to_registration: number | null; show_rate: number | null;
  cost_per_person: number | null; cost_per_registration: number | null; cost_per_visitor: number | null; share_of_spend: number | null; share_of_visitors: number | null;
  last14_spend: number; last14_registrations: number; prev14_registrations: number;
  plan: CampaignPlan | null; health: Health; bottleneck: { stage: string; value: number | null; overall: number | null; ratio: number | null } | null;
};
export type Health = { level: "green" | "amber" | "red" | "grey"; label: string; reason: string };

function healthOf(cpr: number | null, regs: number, plan: CampaignPlan | null): Health {
  if (!plan || (plan.scale_if_cpr_at_most == null && plan.stop_if_cpr_above == null)) return { level: "grey", label: "No rule", reason: "No thresholds set for this campaign." };
  if (regs < 20 || cpr == null) return { level: "grey", label: "Too early", reason: `Only ${regs} registrations: not enough evidence (rule needs 20+).` };
  if (plan.scale_if_cpr_at_most != null && cpr <= plan.scale_if_cpr_at_most) return { level: "green", label: "Scale", reason: `₹${cpr.toFixed(0)} per registration is at or below the scale line of ₹${plan.scale_if_cpr_at_most}.` };
  if (plan.stop_if_cpr_above != null && cpr > plan.stop_if_cpr_above) return { level: "red", label: "Stop", reason: `₹${cpr.toFixed(0)} per registration is above the stop line of ₹${plan.stop_if_cpr_above}.` };
  return { level: "amber", label: "Change", reason: `₹${cpr.toFixed(0)} per registration is between the scale (₹${plan.scale_if_cpr_at_most ?? "–"}) and stop (₹${plan.stop_if_cpr_above ?? "–"}) lines.` };
}

export function campaignMetrics(s: Snapshot): { rows: CampaignMetrics[]; totals: Omit<CampaignMetrics, "plan" | "health" | "bottleneck" | "campaign_id" | "campaign_name" | "channel" | "owner_name">; unattributed_visitors: number } {
  const ext = (r: { person_id: string }) => s.externalIds.has(r.person_id);
  const t14 = s.asOfMs - 14 * 86400000, t28 = s.asOfMs - 28 * 86400000;
  const base = (id: string | null) => {
    const d = s.daily.filter((r) => id == null || r.campaign_id === id);
    const regs = s.registrations.filter((r) => r.is_external && (id == null || r.campaign_id === id));
    const ppl = s.people.filter((p) => p.person_type === "external" && (id == null || p.first_campaign_id === id));
    const regIds = new Set(regs.map((r) => r.registration_id));
    const vis = [...s.visitorCampaign.entries()].filter(([, c]) => id == null || c === id).length;
    const visFromRegs = new Set(s.checkins.filter((c) => c.result === "admitted" && c.verification === "verified" && ext(c) && c.registration_id && regIds.has(c.registration_id)).map((c) => c.person_id)).size;
    const sum = (k: keyof DailyMarketing) => d.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const spend = sum("marketing_spend_inr");
    const st = (x: string) => regs.filter((r) => r.status === x).length;
    return {
      spend_inr: spend, impressions: sum("impressions"), clicks: sum("clicks"), landing_page_sessions: sum("landing_page_sessions"),
      registration_starts: sum("registration_starts"), reported_reach_sum: sum("reported_reach"),
      identified_people: ppl.length, registrations: regs.length, net_registrations: regs.length - st("cancelled"),
      confirmed: st("confirmed"), cancelled: st("cancelled"), waitlisted: st("waitlisted"), interested: st("interested"),
      verified_visitors: vis, visitors_from_registrations: visFromRegs,
      ctr: r4(div(sum("clicks"), sum("impressions"))), session_rate: r4(div(sum("landing_page_sessions"), sum("clicks"))),
      start_rate: r4(div(sum("registration_starts"), sum("landing_page_sessions"))),
      people_to_registration: r4(div(regs.length, ppl.length)), show_rate: s.visitorIds.size > 0 ? r4(div(visFromRegs, regs.length)) : null,
      cost_per_person: r2(div(spend, ppl.length)), cost_per_registration: r2(div(spend, regs.length)), cost_per_visitor: r2(div(spend, vis)),
      share_of_spend: null as number | null, share_of_visitors: null as number | null,
      last14_spend: d.filter((r) => ms(String(r.activity_date).slice(0, 10)) > t14).reduce((a, r) => a + (Number(r.marketing_spend_inr) || 0), 0),
      last14_registrations: regs.filter((r) => ms(r.registered_at) > t14).length,
      prev14_registrations: regs.filter((r) => ms(r.registered_at) > t28 && ms(r.registered_at) <= t14).length,
    };
  };
  const totals = base(null);
  const stages: [string, keyof ReturnType<typeof base>][] = [
    ["click-through (clicks ÷ impressions)", "ctr"], ["landing (sessions ÷ clicks)", "session_rate"],
    ["registration start (starts ÷ sessions)", "start_rate"], ["registration (registrations ÷ people)", "people_to_registration"], ["show-up (visitors ÷ registrations)", "show_rate"],
  ];
  const rows: CampaignMetrics[] = s.campaigns.map((c) => {
    const m = base(c.campaign_id);
    m.share_of_spend = r4(div(m.spend_inr, totals.spend_inr)); m.share_of_visitors = r4(div(m.verified_visitors, totals.verified_visitors));
    const plan = s.plans.find((p) => p.campaign_id === c.campaign_id) ?? null;
    let worst: CampaignMetrics["bottleneck"] = null;
    for (const [label, k] of stages) {
      const v = m[k] as number | null, o = totals[k] as number | null;
      if (v == null || o == null || o === 0) continue;
      const ratio = v / o;
      if (!worst || ratio < (worst.ratio ?? Infinity)) worst = { stage: label, value: v, overall: o, ratio: r4(ratio) };
    }
    if (worst && (worst.ratio ?? 1) >= 0.95) worst = null; // nothing meaningfully below average
    return { campaign_id: c.campaign_id, campaign_name: c.campaign_name, channel: c.channel, owner_name: c.owner_name, ...m, plan, health: healthOf(m.cost_per_registration, m.registrations, plan), bottleneck: worst };
  });
  const unattributed = [...s.visitorCampaign.values()].filter((c) => c === "unattributed").length;
  return { rows, totals, unattributed_visitors: unattributed };
}

// ---------------- overview ----------------
export const SHOW_RATE_ASSUMPTION = 0.69; // used only for projections before any check-ins exist; 2025 registrant show rate
export function overview(s: Snapshot) {
  const cm = campaignMetrics(s);
  const t = cm.totals; const tg = s.target;
  const eventStart = s.event ? istDate(s.event.event_starts_at) : s.asOf;
  const eventEnd = s.event ? istDate(s.event.event_ends_at) : s.asOf;
  const daysToEvent = Math.max(0, dayDiff(s.asOf, eventStart));
  const regRate14 = t.last14_registrations / 14; const spendRate14 = t.last14_spend / 14;
  const phase = s.asOf < eventStart ? "pre-event" : s.asOf <= eventEnd ? "during event" : "post-event";
  const projectedRegs = phase === "pre-event" ? Math.round(t.registrations + regRate14 * daysToEvent) : t.registrations;
  const showBasis = t.registrations > 0 && t.visitors_from_registrations > 0 && phase !== "pre-event" ? (t.show_rate ?? SHOW_RATE_ASSUMPTION) : SHOW_RATE_ASSUMPTION;
  const walkins = t.verified_visitors - t.visitors_from_registrations;
  const projectedVisitors = phase === "post-event" ? t.verified_visitors : Math.round(projectedRegs * showBasis + (phase === "pre-event" ? 0 : walkins));
  const projectedSpend = phase === "pre-event" ? Math.round(t.spend_inr + spendRate14 * daysToEvent) : t.spend_inr;
  const pct = (a: number, b?: number | null) => (b ? r4(a / b) : null);
  const statusCounts = s.registrations.filter((r) => r.is_external).reduce<Record<string, number>>((a, r) => ((a[r.status] = (a[r.status] ?? 0) + 1), a), {});
  return {
    as_of: s.asOf, phase, event: s.event, days_to_event: daysToEvent,
    target: tg,
    actuals: {
      identified_people: t.identified_people, registrations: t.registrations, net_registrations: t.net_registrations,
      verified_visitors: t.verified_visitors, visitors_from_registrations: t.visitors_from_registrations, walk_in_or_unregistered_visitors: walkins,
      spend_inr: t.spend_inr, impressions: t.impressions, clicks: t.clicks, landing_page_sessions: t.landing_page_sessions, registration_starts: t.registration_starts,
      registration_status: statusCounts, show_rate: t.show_rate, cost_per_visitor: t.cost_per_visitor, cost_per_registration: t.cost_per_registration,
    },
    vs_target: {
      identified_people: pct(t.identified_people, tg?.identified_external_people_goal), registrations: pct(t.registrations, tg?.registration_goal),
      verified_visitors: pct(t.verified_visitors, tg?.unique_external_visitors_goal), spend_vs_budget: pct(t.spend_inr, tg?.marketing_budget_inr),
    },
    projection: {
      method: phase === "pre-event"
        ? `Registrations: current + last-14-day rate (${regRate14.toFixed(1)}/day) × ${daysToEvent} days to the event. Visitors: projected registrations × show rate ${(showBasis * 100).toFixed(0)}% (assumption from 2025 data; no check-ins yet). Spend: current + last-14-day rate × days left.`
        : phase === "during event" ? "Event in progress: registrations are final; visitors so far plus registrations not yet checked in × observed show rate." : "Event finished: projections equal actuals.",
      registrations: projectedRegs, verified_visitors: projectedVisitors, spend_inr: projectedSpend,
      registrations_vs_goal: pct(projectedRegs, tg?.registration_goal), visitors_vs_goal: pct(projectedVisitors, tg?.unique_external_visitors_goal), spend_vs_budget: pct(projectedSpend, tg?.marketing_budget_inr),
    },
    data_quality: { duplicate_rows_removed: s.dupes, unattributed_visitors: cm.unattributed_visitors },
  };
}

// ---------------- weekly trend ----------------
export type TrendMetric = "registrations" | "spend_inr" | "verified_visitors" | "identified_people" | "registration_starts" | "clicks" | "impressions" | "landing_page_sessions" | "cancellations";
export function weeklyTrend(s: Snapshot, metric: TrendMetric, campaignId?: string | null) {
  const buckets = new Map<string, number>();
  const add = (iso: string, v: number) => { const w = weekStart(istDate(iso)); buckets.set(w, (buckets.get(w) ?? 0) + v); };
  const inCamp = (c: string | null | undefined) => !campaignId || c === campaignId;
  if (["spend_inr", "registration_starts", "clicks", "impressions", "landing_page_sessions"].includes(metric)) {
    const k = metric === "spend_inr" ? "marketing_spend_inr" : metric;
    for (const r of s.daily) if (inCamp(r.campaign_id)) add(String(r.activity_date).slice(0, 10), Number((r as Record<string, unknown>)[k]) || 0);
  } else if (metric === "registrations") {
    for (const r of s.registrations) if (r.is_external && inCamp(r.campaign_id)) add(r.registered_at, 1);
  } else if (metric === "identified_people") {
    for (const p of s.people) if (p.person_type === "external" && inCamp(p.first_campaign_id)) add(p.first_seen_at, 1);
  } else if (metric === "cancellations") {
    for (const r of s.registrations) if (r.is_external && r.status === "cancelled" && r.status_effective_at && inCamp(r.campaign_id)) add(r.status_effective_at, 1);
  } else if (metric === "verified_visitors") {
    const first = new Map<string, string>();
    for (const c of s.checkins) if (c.result === "admitted" && c.verification === "verified" && s.externalIds.has(c.person_id)) {
      const prev = first.get(c.person_id); if (!prev || ms(c.occurred_at) < ms(prev)) first.set(c.person_id, c.occurred_at);
    }
    for (const [pid, at] of first) if (inCamp(s.visitorCampaign.get(pid))) add(at, 1);
  }
  const weeks = [...buckets.keys()].sort();
  let cum = 0;
  return weeks.map((w) => { cum += buckets.get(w)!; return { week_start: w, value: buckets.get(w)!, cumulative: cum }; });
}

// Target pace: straight line from the first registration week to event start, reaching the current goal.
export function registrationPace(s: Snapshot) {
  const trend = weeklyTrend(s, "registrations");
  const goal = s.target?.registration_goal ?? 0;
  const start = s.event ? weekStart(istDate(s.event.history_start)) : trend[0]?.week_start;
  const end = s.event ? istDate(s.event.event_starts_at) : s.asOf;
  const totalDays = Math.max(1, dayDiff(start, end));
  const weeks: { week_start: string; actual_cumulative: number | null; target_cumulative: number }[] = [];
  const map = new Map(trend.map((t) => [t.week_start, t.cumulative]));
  let last = 0;
  for (let w = start; w <= weekStart(end); w = addDays(w, 7)) {
    const weekEnd = addDays(w, 6);
    if (map.has(w)) last = map.get(w)!;
    weeks.push({ week_start: w, actual_cumulative: w <= s.asOf ? last : null, target_cumulative: Math.round(goal * Math.min(1, Math.max(0, dayDiff(start, weekEnd < end ? weekEnd : end) / totalDays))) });
  }
  return weeks;
}

// ---------------- alerts ----------------
export function alerts(s: Snapshot) {
  const cm = campaignMetrics(s); const ov = overview(s);
  const out: { level: "red" | "amber"; campaign_id: string | null; title: string; evidence: string }[] = [];
  for (const r of cm.rows) {
    if (r.health.level === "red" || r.health.level === "amber") out.push({ level: r.health.level, campaign_id: r.campaign_id, title: `${r.campaign_name}: ${r.health.label}`, evidence: r.health.reason });
    if (r.show_rate != null && r.registrations >= 30 && cm.totals.show_rate && r.show_rate < cm.totals.show_rate * 0.8 && s.checkins.length > 0)
      out.push({ level: "amber", campaign_id: r.campaign_id, title: `${r.campaign_name}: low show rate`, evidence: `${(r.show_rate * 100).toFixed(0)}% of registrants came vs ${(cm.totals.show_rate * 100).toFixed(0)}% overall.` });
    if (r.prev14_registrations >= 10 && r.last14_registrations < r.prev14_registrations * 0.7 && ov.phase === "pre-event")
      out.push({ level: "amber", campaign_id: r.campaign_id, title: `${r.campaign_name}: registrations slowing`, evidence: `${r.last14_registrations} in the last 14 days vs ${r.prev14_registrations} in the 14 before.` });
  }
  const p = ov.projection;
  if (ov.phase === "pre-event" && p.registrations_vs_goal != null && p.registrations_vs_goal < 0.95)
    out.unshift({ level: p.registrations_vs_goal < 0.85 ? "red" : "amber", campaign_id: null, title: "Registrations projected below goal", evidence: `Projected ${p.registrations} vs goal ${s.target?.registration_goal} (${Math.round(p.registrations_vs_goal * 100)}%).` });
  if (p.spend_vs_budget != null && p.spend_vs_budget > 1)
    out.unshift({ level: "red", campaign_id: null, title: "Spend projected over budget", evidence: `Projected ₹${p.spend_inr.toLocaleString("en-IN")} vs budget ₹${s.target?.marketing_budget_inr.toLocaleString("en-IN")}.` });
  return out;
}
