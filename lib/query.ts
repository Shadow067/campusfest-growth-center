import { campaignMetrics, istDate, ms, weekStart, type Snapshot } from "./metrics";

// A small, read-only query engine the copilot uses to answer questions the fixed tools don't cover.
// It runs over the same de-duplicated, as-of-date snapshot the dashboard uses.

export const QUERY_TABLES = [
  "people", "interactions", "registrations", "registration_history", "checkins", "daily_marketing",
  "campaigns", "campaign_metrics", "targets", "tasks", "campaign_plans",
] as const;
export type QueryTable = (typeof QUERY_TABLES)[number];

type Row = Record<string, unknown>;
export type Filter = { field: string; op: "eq" | "ne" | "gt" | "gte" | "lt" | "lte" | "in" | "contains" | "is_null" | "not_null"; value?: unknown };
export type QueryInput = {
  table: QueryTable; filters?: Filter[]; group_by?: string[];
  aggregate?: { fn: "count" | "count_distinct" | "sum" | "avg" | "min" | "max"; field?: string };
  fields?: string[]; sort?: { field: string; direction?: "asc" | "desc" }; limit?: number;
};

export function tableRows(s: Snapshot, t: QueryTable, history?: Row[]): Row[] {
  switch (t) {
    case "people": return s.people.map((p) => ({ ...p, is_external: p.person_type === "external", is_verified_visitor: s.visitorIds.has(p.person_id) }));
    case "interactions": return s.interactions as unknown as Row[];
    case "registrations": return s.registrations as unknown as Row[];
    case "registration_history": return (history ?? []).filter((h) => ms(String(h.effective_at)) <= s.asOfMs);
    case "checkins": return s.checkins.map((c) => ({ ...c, is_verified_admission: c.result === "admitted" && c.verification === "verified", is_external: s.externalIds.has(c.person_id) }));
    case "daily_marketing": return s.daily as unknown as Row[];
    case "campaigns": return s.campaigns as unknown as Row[];
    case "campaign_metrics": return campaignMetrics(s).rows.map(({ plan, health, bottleneck, ...m }) => ({
      ...m, health: health.label, health_reason: health.reason, bottleneck_stage: bottleneck?.stage ?? null,
      plan_decision: plan?.decision ?? null, plan_budget_next_inr: plan?.budget_next_inr ?? null,
    }));
    case "targets": return s.targetHistory as unknown as Row[];
    case "tasks": return s.tasks as unknown as Row[];
    case "campaign_plans": return s.plans as unknown as Row[];
  }
}

const isDateLike = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);
function cmp(a: unknown, b: unknown) {
  if (isDateLike(a) && isDateLike(b)) return ms(String(a)) - ms(String(b));
  const na = Number(a), nb = Number(b);
  if (a !== null && b !== null && a !== "" && b !== "" && !Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return String(a ?? "").localeCompare(String(b ?? ""));
}
function getField(r: Row, f: string): unknown {
  const m = /^(date|week|month)\((\w+)\)$/.exec(f);
  if (!m) return r[f];
  const v = r[m[2]]; if (v == null || !isDateLike(v)) return null;
  const d = String(v).length === 10 ? String(v) : istDate(String(v));
  return m[1] === "date" ? d : m[1] === "week" ? weekStart(d) : d.slice(0, 7);
}
function matches(r: Row, f: Filter) {
  const v = getField(r, f.field);
  switch (f.op) {
    case "eq": return isDateLike(v) && isDateLike(f.value) && String(f.value).length === 10 ? String(getField(r, `date(${f.field})`) ?? v) === f.value : String(v) === String(f.value);
    case "ne": return String(v) !== String(f.value);
    case "gt": return v != null && cmp(v, f.value) > 0;
    case "gte": return v != null && cmp(v, f.value) >= 0;
    case "lt": return v != null && cmp(v, f.value) < 0;
    case "lte": return v != null && cmp(v, f.value) <= 0;
    case "in": return Array.isArray(f.value) && f.value.map(String).includes(String(v));
    case "contains": return String(v ?? "").toLowerCase().includes(String(f.value ?? "").toLowerCase());
    case "is_null": return v == null || v === "";
    case "not_null": return !(v == null || v === "");
  }
}

export function runQuery(s: Snapshot, q: QueryInput, history?: Row[]) {
  if (!QUERY_TABLES.includes(q.table)) return { error: `Unknown table ${q.table}. Tables: ${QUERY_TABLES.join(", ")}` };
  let rows = tableRows(s, q.table, history);
  const known = new Set(rows.flatMap((r) => Object.keys(r)));
  const check = (f: string) => { const base = /^(?:date|week|month)\((\w+)\)$/.exec(f)?.[1] ?? f; return known.size === 0 || known.has(base); };
  const bad = [...(q.filters ?? []).map((f) => f.field), ...(q.group_by ?? []), q.aggregate?.field, q.sort?.field, ...(q.fields ?? [])]
    .filter((f): f is string => !!f && f !== "value" && !check(f));
  if (bad.length) return { error: `Unknown field(s) on ${q.table}: ${bad.join(", ")}. Available: ${[...known].join(", ")}` };
  for (const f of q.filters ?? []) rows = rows.filter((r) => matches(r, f));
  const limit = Math.min(Math.max(q.limit ?? 25, 1), 200);
  if (!q.aggregate && !(q.group_by?.length)) {
    let out = rows;
    if (q.sort) out = [...out].sort((a, b) => cmp(getField(a, q.sort!.field), getField(b, q.sort!.field)) * (q.sort!.direction === "desc" ? -1 : 1));
    const pick = (r: Row) => (q.fields?.length ? Object.fromEntries(q.fields.map((f) => [f, getField(r, f)])) : r);
    return { table: q.table, matched_rows: rows.length, returned: Math.min(limit, out.length), rows: out.slice(0, limit).map(pick) };
  }
  const agg = q.aggregate ?? { fn: "count" as const };
  if (agg.fn !== "count" && !agg.field) return { error: `${agg.fn} needs a field.` };
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const key = JSON.stringify((q.group_by ?? []).map((g) => getField(r, g)));
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(r);
  }
  const compute = (rs: Row[]) => {
    const vals = agg.field ? rs.map((r) => getField(r, agg.field!)).filter((v) => v != null && v !== "") : [];
    const nums = vals.map(Number).filter((n) => !Number.isNaN(n));
    switch (agg.fn) {
      case "count": return rs.length;
      case "count_distinct": return new Set(vals.map(String)).size;
      case "sum": return nums.reduce((a, b) => a + b, 0);
      case "avg": return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10000) / 10000 : null;
      case "min": return nums.length ? Math.min(...nums) : null;
      case "max": return nums.length ? Math.max(...nums) : null;
    }
  };
  let out = [...groups.entries()].map(([k, rs]) => {
    const keys = JSON.parse(k) as unknown[];
    return { ...Object.fromEntries((q.group_by ?? []).map((g, i) => [g, keys[i]])), value: compute(rs), rows_in_group: rs.length };
  });
  const sf = q.sort?.field ?? "value"; const dir = q.sort?.direction ?? (sf === "value" ? "desc" : "asc");
  out.sort((a, b) => cmp((a as Row)[sf], (b as Row)[sf]) * (dir === "desc" ? -1 : 1));
  return { table: q.table, matched_rows: rows.length, aggregate: `${agg.fn}${agg.field ? `(${agg.field})` : ""}`, groups: out.length, results: out.slice(0, limit) };
}

// ---------- safe calculator ----------
export function calculate(expr: string): number {
  const src = expr.replace(/,/g, "").replace(/₹/g, "");
  let i = 0;
  const peek = () => src[i], skip = () => { while (src[i] === " ") i++; };
  const fns: Record<string, (...a: number[]) => number> = { min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt, round: (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d, log: Math.log, exp: Math.exp };
  const expression = (): number => { let v = term(); skip(); while (peek() === "+" || peek() === "-") { const op = src[i++]; const r = term(); v = op === "+" ? v + r : v - r; skip(); } return v; };
  const term = (): number => { let v = power(); skip(); while (peek() === "*" || peek() === "/") { const op = src[i++]; const r = power(); v = op === "*" ? v * r : v / r; skip(); } return v; };
  const power = (): number => { const b = unary(); skip(); if (peek() === "^") { i++; return b ** power(); } return b; };
  const unary = (): number => { skip(); if (peek() === "-") { i++; return -unary(); } if (peek() === "+") { i++; return unary(); } return primary(); };
  const primary = (): number => {
    skip();
    if (peek() === "(") { i++; const v = expression(); skip(); if (src[i++] !== ")") throw new Error("Missing )"); return postfix(v); }
    const m = /^[a-z]+/.exec(src.slice(i));
    if (m) {
      i += m[0].length; skip(); const f = fns[m[0]]; if (!f || src[i++] !== "(") throw new Error(`Unknown function ${m[0]}`);
      const args = [expression()]; skip(); while (peek() === ";" || peek() === "|") { i++; args.push(expression()); skip(); }
      if (src[i++] !== ")") throw new Error("Missing )"); return postfix(f(...args));
    }
    const n = /^\d*\.?\d+(e[+-]?\d+)?/i.exec(src.slice(i)); if (!n) throw new Error(`Unexpected '${src.slice(i, i + 8)}'`);
    i += n[0].length; return postfix(parseFloat(n[0]));
  };
  const postfix = (v: number) => { skip(); if (peek() === "%") { i++; return v / 100; } return v; };
  const v = expression(); skip(); if (i < src.length) throw new Error(`Unexpected '${src.slice(i)}'`);
  if (!Number.isFinite(v)) throw new Error("Result is not a finite number (division by zero?)");
  return v;
}
