"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { api, useDashboard } from "@/components/useDashboard";
import { fmtDate, fmtDateTime, inr, num } from "@/components/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type R = any;
const NUMS = ["impressions", "clicks", "landing_page_sessions", "registration_starts", "marketing_spend_inr"] as const;
const LABEL: Record<string, string> = { impressions: "Impr.", clicks: "Clicks", landing_page_sessions: "Sessions", registration_starts: "Reg starts", marketing_spend_inr: "Spend ₹" };

function Marketing() {
  const { data } = useDashboard(); const { refresh, toast, version, asOf } = useApp();
  const camps = (data?.campaignList ?? []) as R[];
  const [campaign, setCampaign] = useState(""); const [rows, setRows] = useState<R[]>([]); const [total, setTotal] = useState(0);
  const [edit, setEdit] = useState<Record<string, Record<string, string>>>({});
  const [nw, setNw] = useState<Record<string, string>>({ campaign_id: "", activity_date: "", impressions: "0", clicks: "0", landing_page_sessions: "0", registration_starts: "0", marketing_spend_inr: "0", reported_reach: "0" });
  useEffect(() => { fetch(`/api/data?kind=marketing&campaign=${campaign}`, { cache: "no-store" }).then((r) => r.json()).then((j) => { setRows(j.rows ?? []); setTotal(j.total ?? 0); }); }, [campaign, version]);
  async function save(id: string) { try { await api("/api/data", "POST", { op: "marketing.update", activity_id: id, patch: edit[id] }); setEdit((e) => { const x = { ...e }; delete x[id]; return x; }); toast("Saved: analytics updated"); refresh(); } catch (e) { toast((e as Error).message, true); } }
  async function del(id: string) { if (!confirm("Delete this marketing row?")) return; try { await api("/api/data", "POST", { op: "marketing.delete", activity_id: id }); toast("Deleted"); refresh(); } catch (e) { toast((e as Error).message, true); } }
  async function add() { try { await api("/api/data", "POST", { op: "marketing.add", row: nw }); toast("Row added: analytics updated"); refresh(); } catch (e) { toast((e as Error).message, true); } }
  return (
    <div className="grid" style={{ gap: 14 }}>
      <div className="card"><h2>Add a day of campaign activity</h2>
        <div className="form">
          <label>Campaign<select value={nw.campaign_id} onChange={(e) => setNw({ ...nw, campaign_id: e.target.value })}><option value="">—</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
          <label>Date<input type="date" value={nw.activity_date} onChange={(e) => setNw({ ...nw, activity_date: e.target.value })} /></label>
          {[...NUMS, "reported_reach"].map((k) => <label key={k}>{LABEL[k] ?? "Reported reach"}<input type="number" min={k === "marketing_spend_inr" ? undefined : 0} value={nw[k]} onChange={(e) => setNw({ ...nw, [k]: e.target.value })} /></label>)}
        </div>
        <button className="btn primary" style={{ marginTop: 8 }} disabled={!nw.campaign_id || !nw.activity_date} onClick={add}>Add row</button>
        <span className="small muted" style={{ marginLeft: 8 }}>Spend is net: enter credits or refunds as negative. Rows dated after the as-of date ({fmtDate(asOf)}) won’t show in analytics until you move the date.</span>
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <div className="row" style={{ marginBottom: 8 }}><select value={campaign} onChange={(e) => setCampaign(e.target.value)}><option value="">All campaigns</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select><span className="small muted">{num(total)} rows (duplicate IDs shown once){total > 300 ? " · newest 300 shown; filter by campaign to see more" : ""}</span></div>
        <table className="t"><thead><tr><th>Date</th><th>Campaign</th>{NUMS.map((k) => <th key={k} className="n">{LABEL[k]}</th>)}<th>ID</th><th></th></tr></thead>
          <tbody>{rows.map((r) => { const e = edit[r.activity_id]; return (
            <tr key={r.activity_id}><td>{String(r.activity_date).slice(0, 10)}</td><td className="small">{r.campaign_name}</td>
              {NUMS.map((k) => <td key={k} className="n">{e ? <input type="number" min={k === "marketing_spend_inr" ? undefined : 0} style={{ width: 90 }} value={e[k]} onChange={(ev) => setEdit({ ...edit, [r.activity_id]: { ...e, [k]: ev.target.value } })} /> : k === "marketing_spend_inr" ? inr(r[k]) : num(r[k])}</td>)}
              <td className="small muted">{r.activity_id}</td>
              <td className="row" style={{ flexWrap: "nowrap" }}>{e ? <><button className="btn small primary" onClick={() => save(r.activity_id)}>Save</button><button className="btn small" onClick={() => setEdit((x) => { const y = { ...x }; delete y[r.activity_id]; return y; })}>Cancel</button></>
                : <><button className="btn small" onClick={() => setEdit({ ...edit, [r.activity_id]: Object.fromEntries(NUMS.map((k) => [k, String(r[k] ?? 0)])) })}>Edit</button><button className="btn small danger" onClick={() => del(r.activity_id)}>Delete</button></>}</td>
            </tr>); })}</tbody>
        </table>
      </div>
    </div>
  );
}

function Registrations() {
  const { refresh, toast, version, asOf } = useApp(); const [q, setQ] = useState(""); const [rows, setRows] = useState<R[]>([]);
  const [st, setSt] = useState<Record<string, { status: string; at: string }>>({});
  useEffect(() => { const h = setTimeout(() => fetch(`/api/data?kind=registrations&q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j.rows ?? [])), 250); return () => clearTimeout(h); }, [q, version]);
  async function apply(r: R) {
    const s = st[r.registration_id]; if (!s) return;
    try { await api("/api/data", "POST", { op: "registration.status", registration_id: r.registration_id, status: s.status, effective_at: new Date(s.at + "+05:30").toISOString() }); toast("Status version added"); refresh(); }
    catch (e) { toast((e as Error).message, true); }
  }
  const defAt = `${asOf ?? "2025-04-01"}T12:00`;
  return (
    <div className="card" style={{ overflowX: "auto" }}>
      <p className="small muted">Changing a status adds a new history version (the source pattern); the old versions stay, so earlier snapshots don’t change.</p>
      <input placeholder="Search name, person ID or registration ID" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 320, marginBottom: 8 }} />
      <table className="t"><thead><tr><th>Person</th><th>Registration</th><th>Campaign</th><th>Registered</th><th>Status history</th><th>Set new status</th></tr></thead>
        <tbody>{rows.map((r) => { const s = st[r.registration_id] ?? { status: r.status, at: defAt }; return (
          <tr key={r.registration_id}><td>{r.person_name}<div className="small muted">{r.person_id}</div></td><td className="small">{r.registration_id}</td><td className="small">{r.campaign_name}</td><td className="small">{fmtDate(r.registered_at)}</td>
            <td className="small">{r.history.map((h: R) => <div key={h.id}>{fmtDateTime(h.at)} → <b>{h.status}</b></div>)}</td>
            <td><div className="row"><select value={s.status} onChange={(e) => setSt({ ...st, [r.registration_id]: { ...s, status: e.target.value } })}>{["interested", "confirmed", "cancelled", "waitlisted"].map((x) => <option key={x}>{x}</option>)}</select>
              <input type="datetime-local" value={s.at} onChange={(e) => setSt({ ...st, [r.registration_id]: { ...s, at: e.target.value } })} /><button className="btn small primary" onClick={() => apply(r)}>Apply</button></div></td></tr>); })}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">No matches.</td></tr>}</tbody>
      </table>
    </div>
  );
}

function Checkins() {
  const { refresh, toast, version } = useApp(); const [q, setQ] = useState(""); const [rows, setRows] = useState<R[]>([]);
  const [f, setF] = useState({ at: "2025-04-12T11:00", result: "admitted", verification: "verified" });
  useEffect(() => { const h = setTimeout(() => fetch(`/api/data?kind=people&q=${encodeURIComponent(q)}`, { cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j.rows ?? [])), 250); return () => clearTimeout(h); }, [q, version]);
  async function add(p: R) { try { await api("/api/data", "POST", { op: "checkin.add", person_id: p.person_id, occurred_at: new Date(f.at + "+05:30").toISOString(), result: f.result, verification: f.verification }); toast("Check-in recorded"); refresh(); } catch (e) { toast((e as Error).message, true); } }
  return (
    <div className="card" style={{ overflowX: "auto" }}>
      <p className="small muted">Only admitted + verified check-ins of external people count as attendance. A person counts once however many check-ins they have.</p>
      <div className="row" style={{ marginBottom: 8 }}>
        <input placeholder="Search name or person ID" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 260 }} />
        <span className="small muted">New check-in:</span><input type="datetime-local" value={f.at} onChange={(e) => setF({ ...f, at: e.target.value })} />
        <select value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}><option>admitted</option><option>denied</option><option>pending</option></select>
        <select value={f.verification} onChange={(e) => setF({ ...f, verification: e.target.value })}><option>verified</option><option>unverified</option></select>
      </div>
      <table className="t"><thead><tr><th>Person</th><th>Type</th><th>First touch</th><th>Registration</th><th>Check-ins</th><th></th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.person_id}><td>{p.person_name}<div className="small muted">{p.person_id}</div></td><td>{p.person_type}</td><td className="small">{p.first_touch_source}{p.first_campaign_name ? ` · ${p.first_campaign_name}` : ""}</td><td className="small">{p.registration_id ?? "—"}</td>
            <td className="small">{p.checkins.length ? p.checkins.map((c: R, i: number) => <div key={i}>{fmtDateTime(c.at)} · {c.result}/{c.verification}</div>) : <span className="muted">none</span>}</td>
            <td><button className="btn small primary" onClick={() => add(p)}>Add check-in</button></td></tr>))}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">No matches.</td></tr>}</tbody>
      </table>
    </div>
  );
}

function Targets() {
  const { refresh, toast, version } = useApp(); const [rows, setRows] = useState<R[]>([]);
  const [f, setF] = useState({ target_version: "", effective_at: "2025-03-20T09:00", identified_external_people_goal: "3600", registration_goal: "3200", unique_external_visitors_goal: "2200", marketing_budget_inr: "300000" });
  useEffect(() => { fetch("/api/data?kind=targets", { cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j.rows ?? [])); }, [version]);
  async function add() {
    try { await api("/api/data", "POST", { op: "target.add", target: { ...f, effective_at: new Date(f.effective_at + "+05:30").toISOString(), identified_external_people_goal: Number(f.identified_external_people_goal), registration_goal: Number(f.registration_goal), unique_external_visitors_goal: Number(f.unique_external_visitors_goal), marketing_budget_inr: Number(f.marketing_budget_inr) } }); toast("Target version added"); refresh(); }
    catch (e) { toast((e as Error).message, true); }
  }
  return (
    <div className="grid" style={{ gap: 14 }}>
      <div className="card"><h2>Target versions</h2><p className="small muted">The dashboard uses the latest version effective on or before the as-of date.</p>
        <table className="t"><thead><tr><th>Version</th><th>Effective</th><th className="n">People goal</th><th className="n">Registration goal</th><th className="n">Visitor goal</th><th className="n">Budget</th></tr></thead>
          <tbody>{rows.map((t) => <tr key={t.target_version}><td>{t.target_version}</td><td>{fmtDateTime(t.effective_at)}</td><td className="n">{num(t.identified_external_people_goal)}</td><td className="n">{num(t.registration_goal)}</td><td className="n">{num(t.unique_external_visitors_goal)}</td><td className="n">{inr(t.marketing_budget_inr)}</td></tr>)}</tbody></table>
      </div>
      <div className="card"><h2>Add a target version</h2>
        <div className="form">
          <label>Name<input value={f.target_version} onChange={(e) => setF({ ...f, target_version: e.target.value })} placeholder="e.g. Stretch plan" /></label>
          <label>Effective from<input type="datetime-local" value={f.effective_at} onChange={(e) => setF({ ...f, effective_at: e.target.value })} /></label>
          <label>People goal<input type="number" value={f.identified_external_people_goal} onChange={(e) => setF({ ...f, identified_external_people_goal: e.target.value })} /></label>
          <label>Registration goal<input type="number" value={f.registration_goal} onChange={(e) => setF({ ...f, registration_goal: e.target.value })} /></label>
          <label>Visitor goal<input type="number" value={f.unique_external_visitors_goal} onChange={(e) => setF({ ...f, unique_external_visitors_goal: e.target.value })} /></label>
          <label>Budget (₹)<input type="number" value={f.marketing_budget_inr} onChange={(e) => setF({ ...f, marketing_budget_inr: e.target.value })} /></label>
        </div>
        <button className="btn primary" style={{ marginTop: 8 }} disabled={!f.target_version.trim()} onClick={add}>Add version</button>
      </div>
    </div>
  );
}

function Reset() {
  const { refresh, toast } = useApp(); const [busy, setBusy] = useState(false);
  return (
    <div className="card"><h2>Reset to the original dataset</h2>
      <p>Deletes every edit, task and plan change, and reloads the RISA dataset exactly as supplied (duplicates included) plus the default plan and starter tasks. This can’t be undone.</p>
      <button className="btn danger" disabled={busy} onClick={async () => { if (!confirm("Reset all data to the original dataset? Every change will be lost.")) return; setBusy(true); try { await api("/api/reset", "POST"); toast("Original data restored"); refresh(); } catch (e) { toast((e as Error).message, true); } finally { setBusy(false); } }}>{busy ? "Resetting… (up to a minute)" : "Reset all data"}</button>
    </div>
  );
}

export default function DataPage() {
  const [tab, setTab] = useState("marketing");
  const tabs: [string, string][] = [["marketing", "Daily marketing"], ["registrations", "Registrations"], ["checkins", "Check-ins"], ["targets", "Targets"], ["reset", "Reset"]];
  return (
    <div>
      <h1>Data</h1><div className="muted" style={{ marginBottom: 12 }}>Edit the underlying records. Every change is saved to the database, logged, and flows straight into the dashboard and the copilot.</div>
      <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === "marketing" && <Marketing />}{tab === "registrations" && <Registrations />}{tab === "checkins" && <Checkins />}{tab === "targets" && <Targets />}{tab === "reset" && <Reset />}
    </div>
  );
}
