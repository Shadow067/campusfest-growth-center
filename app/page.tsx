"use client";
import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "@/components/AppContext";
import { api, useDashboard } from "@/components/useDashboard";
import { fmtDate, inr, num, pct } from "@/components/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type C = any;
const COLS: [string, string, (c: C) => string, boolean][] = [
  ["campaign_name", "Campaign", (c) => c.campaign_name, false],
  ["spend_inr", "Spend", (c) => inr(c.spend_inr), true],
  ["identified_people", "People", (c) => num(c.identified_people), true],
  ["registrations", "Regs", (c) => num(c.registrations), true],
  ["people_to_registration", "People → reg", (c) => pct(c.people_to_registration), true],
  ["verified_visitors", "Visitors", (c) => num(c.verified_visitors), true],
  ["show_rate", "Show rate", (c) => pct(c.show_rate), true],
  ["cost_per_registration", "₹/reg", (c) => inr(c.cost_per_registration), true],
  ["cost_per_visitor", "₹/visitor", (c) => inr(c.cost_per_visitor), true],
  ["last14_registrations", "Regs, last 14d", (c) => `${num(c.last14_registrations)} (prev ${num(c.prev14_registrations)})`, true],
];

function PlanEditor({ c, owners }: { c: C; owners: string[] }) {
  const { refresh, toast } = useApp();
  const [f, setF] = useState({ budget_next_inr: "", decision: "undecided", scale_if_cpr_at_most: "", stop_if_cpr_above: "", notes: "" });
  const [owner, setOwner] = useState(c.owner_name);
  useEffect(() => {
    const p = c.plan ?? {};
    setF({ budget_next_inr: p.budget_next_inr ?? "", decision: p.decision ?? "undecided", scale_if_cpr_at_most: p.scale_if_cpr_at_most ?? "", stop_if_cpr_above: p.stop_if_cpr_above ?? "", notes: p.notes ?? "" });
    setOwner(c.owner_name);
  }, [c]);
  const n = (s: string | number) => (s === "" || s == null ? null : Number(s));
  async function save() {
    try {
      await api("/api/plans", "PUT", { campaign_id: c.campaign_id, budget_next_inr: n(f.budget_next_inr), decision: f.decision, scale_if_cpr_at_most: n(f.scale_if_cpr_at_most), stop_if_cpr_above: n(f.stop_if_cpr_above), notes: f.notes || null });
      if (owner !== c.owner_name) await api("/api/campaigns", "PATCH", { campaign_id: c.campaign_id, owner_name: owner });
      toast("Plan saved"); refresh();
    } catch (e) { toast((e as Error).message, true); }
  }
  return (
    <div>
      <h3>Plan and decision rules</h3>
      <div className="form">
        <label>Decision<select value={f.decision} onChange={(e) => setF({ ...f, decision: e.target.value })}>{["scale", "keep", "change", "stop", "undecided"].map((d) => <option key={d}>{d}</option>)}</select></label>
        <label>Next-edition budget (₹)<input type="number" min={0} value={f.budget_next_inr} onChange={(e) => setF({ ...f, budget_next_inr: e.target.value })} /></label>
        <label>Scale if ₹/reg ≤<input type="number" min={0} value={f.scale_if_cpr_at_most} onChange={(e) => setF({ ...f, scale_if_cpr_at_most: e.target.value })} /></label>
        <label>Stop if ₹/reg &gt;<input type="number" min={0} value={f.stop_if_cpr_above} onChange={(e) => setF({ ...f, stop_if_cpr_above: e.target.value })} /></label>
        <label>Owner<input list="owners" value={owner} onChange={(e) => setOwner(e.target.value)} /></label>
      </div>
      <datalist id="owners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
      <label className="small muted" style={{ display: "block", marginTop: 8 }}>Notes<textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></label>
      <button className="btn primary" style={{ marginTop: 8 }} onClick={save}>Save plan</button>
      <span className="small muted" style={{ marginLeft: 10 }}>Changing the lines re-scores this campaign’s health straight away.</span>
    </div>
  );
}

export default function Campaigns() {
  const { data } = useDashboard(); const { askCopilot } = useApp();
  const [sort, setSort] = useState<{ k: string; d: 1 | -1 }>({ k: "cost_per_visitor", d: 1 });
  const [sel, setSel] = useState<string | null>(null);
  if (!data?.campaigns) return <div className="muted">Loading…</div>;
  const rows = [...data.campaigns].sort((a: C, b: C) => {
    const x = a[sort.k], y = b[sort.k];
    if (typeof x === "string") return x.localeCompare(y) * sort.d;
    return ((x ?? Infinity) - (y ?? Infinity)) * sort.d;
  });
  const c = rows.find((r: C) => r.campaign_id === sel) ?? null;
  const meta = c ? data.campaignList.find((x: C) => x.campaign_id === c.campaign_id) : null;
  const t = data.totals;
  const stages = c ? [
    ["Click-through (clicks ÷ impressions)", c.ctr, t.ctr], ["Landing (sessions ÷ clicks)", c.session_rate, t.session_rate],
    ["Registration start (starts ÷ sessions)", c.start_rate, t.start_rate], ["Registration (regs ÷ identified people)", c.people_to_registration, t.people_to_registration],
    ["Show-up (visitors ÷ registrations)", c.show_rate, t.show_rate],
  ] : [];
  const owners = [...new Set(data.campaignList.map((x: C) => x.owner_name))] as string[];
  const ct = c ? data.campaignTrends[c.campaign_id] : null;
  const weekly = ct ? ct.registrations.map((r: C) => ({ week: r.week_start, registrations: r.value, spend: ct.spend.find((s: C) => s.week_start === r.week_start)?.value ?? 0 })) : [];

  return (
    <div className="grid" style={{ gap: 16 }}>
      <div><h1>Campaigns</h1><div className="muted">Click a row to diagnose it and edit its plan. Health applies the plan’s cost-per-registration lines (needs 20+ registrations).</div></div>
      <div className="card" style={{ overflowX: "auto" }}>
        <table className="t">
          <thead><tr>{COLS.map(([k, l, , n]) => <th key={k} className={`sort ${n ? "n" : ""}`} onClick={() => setSort({ k, d: sort.k === k ? (sort.d === 1 ? -1 : 1) : 1 })}>{l}{sort.k === k ? (sort.d === 1 ? " ↑" : " ↓") : ""}</th>)}<th>Health</th><th>Bottleneck vs average</th><th>Plan</th></tr></thead>
          <tbody>
            {rows.map((r: C) => (
              <tr key={r.campaign_id} className={`click ${sel === r.campaign_id ? "sel" : ""}`} onClick={() => setSel(sel === r.campaign_id ? null : r.campaign_id)}>
                {COLS.map(([k, , f, n]) => <td key={k} className={n ? "n" : ""}>{f(r)}</td>)}
                <td><span className={`pill ${r.health.level}`} title={r.health.reason}>{r.health.label}</span></td>
                <td className="small">{r.bottleneck ? `${r.bottleneck.stage.split(" (")[0]}: ${pct(r.bottleneck.value)} vs ${pct(r.bottleneck.overall)}` : <span className="muted">none below average</span>}</td>
                <td className="small">{r.plan?.decision ?? "–"}{r.plan?.budget_next_inr != null && ` · ${inr(r.plan.budget_next_inr)}`}</td>
              </tr>
            ))}
            <tr><td><b>Total</b></td><td className="n"><b>{inr(t.spend_inr)}</b></td><td className="n"><b>{num(t.identified_people)}</b></td><td className="n"><b>{num(t.registrations)}</b></td><td className="n">{pct(t.people_to_registration)}</td><td className="n"><b>{num(t.verified_visitors)}</b></td><td className="n">{pct(t.show_rate)}</td><td className="n">{inr(t.cost_per_registration)}</td><td className="n">{inr(t.cost_per_visitor)}</td><td className="n">{num(t.last14_registrations)}</td><td colSpan={3} className="small muted">Total visitors include {num(t.verified_visitors - data.campaigns.reduce((s: number, x: C) => s + x.verified_visitors, 0))} unattributed walk-ins</td></tr>
          </tbody>
        </table>
      </div>

      {c && (
        <div className="grid g2">
          <div className="card">
            <div className="row"><h2 style={{ flex: 1 }}>{c.campaign_name}</h2><button className="btn small" onClick={() => askCopilot(`Diagnose ${c.campaign_name} (${c.campaign_id}): what is driving its performance, where is it losing people, and what should we do?`)}>Ask copilot about this</button></div>
            <dl className="kv">
              <dt>Channel</dt><dd>{c.channel}</dd><dt>Owner</dt><dd>{c.owner_name}</dd>
              <dt>Audience</dt><dd>{meta?.target_audience}</dd><dt>Objective</dt><dd>{meta?.objective}</dd>
              <dt>Planned</dt><dd>{fmtDate(meta?.planned_start_at)} → {fmtDate(meta?.planned_end_at)}</dd>
              <dt>Health</dt><dd><span className={`pill ${c.health.level}`}>{c.health.label}</span> {c.health.reason}</dd>
              <dt>Status mix</dt><dd>{num(c.confirmed)} confirmed · {num(c.cancelled)} cancelled · {num(c.waitlisted)} waitlisted · {num(c.interested)} interested</dd>
            </dl>
            <h3 style={{ marginTop: 14 }}>Stage conversion vs all campaigns</h3>
            <table className="t"><thead><tr><th>Stage</th><th className="n">This campaign</th><th className="n">All campaigns</th><th className="n">Ratio</th></tr></thead>
              <tbody>{stages.map(([l, v, o]) => { const ratio = v != null && o ? v / o : null; return (
                <tr key={l as string}><td>{l}</td><td className="n">{pct(v as number)}</td><td className="n">{pct(o as number)}</td>
                  <td className="n"><span className={`pill ${ratio == null ? "" : ratio < 0.85 ? "red" : ratio < 0.97 ? "amber" : "green"}`}>{ratio == null ? "–" : `${ratio.toFixed(2)}×`}</span></td></tr>); })}</tbody>
            </table>
            <h3 style={{ marginTop: 14 }}>Weekly registrations and spend</h3>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={weekly}><CartesianGrid stroke="#eee" /><XAxis dataKey="week" tickFormatter={(d) => d.slice(5)} fontSize={11} /><YAxis yAxisId="l" fontSize={11} /><YAxis yAxisId="r" orientation="right" fontSize={11} tickFormatter={(x) => `₹${Math.round(x / 1000)}k`} /><Tooltip />
                <Bar yAxisId="l" name="Registrations" dataKey="registrations" fill="#e0782b" /><Bar yAxisId="r" name="Spend (₹)" dataKey="spend" fill="#9fb3d1" /></BarChart>
            </ResponsiveContainer>
          </div>
          <div className="card"><PlanEditor c={c} owners={owners} />
            <h3 style={{ marginTop: 16 }}>Open tasks</h3>
            {data.tasks.filter((x: C) => x.campaign_id === c.campaign_id && x.status !== "done").map((x: C) => <div key={x.id} className="small" style={{ padding: "4px 0" }}><span className="pill">{x.status}</span> {x.title} <span className="muted">· {x.owner_name ?? "unassigned"} · due {fmtDate(x.due_date)}</span></div>)}
            {!data.tasks.some((x: C) => x.campaign_id === c.campaign_id && x.status !== "done") && <div className="muted small">None.</div>}
          </div>
        </div>
      )}
    </div>
  );
}
