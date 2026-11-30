"use client";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { api, useDashboard } from "@/components/useDashboard";
import { fmtDate } from "@/components/format";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type T = any;
const EMPTY = { title: "", description: "", campaign_id: "", owner_name: "", due_date: "", priority: "medium", status: "todo" };

export default function Tasks() {
  const { data } = useDashboard(); const { refresh, toast, asOf, askCopilot } = useApp();
  const [f, setF] = useState(EMPTY); const [filter, setFilter] = useState({ status: "", campaign: "", owner: "" });
  if (!data?.tasks) return <div className="muted">Loading…</div>;
  const camps = data.campaignList as T[];
  const owners = [...new Set([...camps.map((c) => c.owner_name), ...data.tasks.map((t: T) => t.owner_name).filter(Boolean)])] as string[];
  const name = (id: string | null) => camps.find((c) => c.campaign_id === id)?.campaign_name ?? "—";
  const tasks = (data.tasks as T[]).filter((t) => (!filter.status || t.status === filter.status) && (!filter.campaign || t.campaign_id === filter.campaign) && (!filter.owner || t.owner_name === filter.owner))
    .sort((a, b) => (a.status === "done" ? 1 : 0) - (b.status === "done" ? 1 : 0) || String(a.due_date ?? "9").localeCompare(String(b.due_date ?? "9")));
  const overdue = (t: T) => t.status !== "done" && t.due_date && asOf && t.due_date < asOf;

  async function create() {
    try { await api("/api/tasks", "POST", { ...f, campaign_id: f.campaign_id || null, owner_name: f.owner_name || null, due_date: f.due_date || null }); setF(EMPTY); toast("Task created"); refresh(); }
    catch (e) { toast((e as Error).message, true); }
  }
  async function patch(id: string, p: Record<string, unknown>) { try { await api("/api/tasks", "PATCH", { id, ...p }); refresh(); } catch (e) { toast((e as Error).message, true); } }
  async function del(id: string) { if (!confirm("Delete this task?")) return; try { await api(`/api/tasks?id=${encodeURIComponent(id)}`, "DELETE"); toast("Deleted"); refresh(); } catch (e) { toast((e as Error).message, true); } }

  const counts = { todo: 0, doing: 0, done: 0 } as Record<string, number>; data.tasks.forEach((t: T) => counts[t.status]++);
  return (
    <div className="grid" style={{ gap: 16 }}>
      <div className="row"><div style={{ flex: 1 }}><h1>Tasks</h1><div className="muted">{counts.todo} to do · {counts.doing} in progress · {counts.done} done. Overdue is judged against the as-of date ({fmtDate(asOf)}).</div></div>
        <button className="btn" onClick={() => askCopilot("Review our open tasks against current performance. Which matter most, what's missing, and what should be reprioritised?")}>Ask copilot to review tasks</button></div>
      <div className="card"><h2>New task</h2>
        <div className="form">
          <label style={{ gridColumn: "span 2" }}>Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="What needs doing?" /></label>
          <label>Campaign<select value={f.campaign_id} onChange={(e) => setF({ ...f, campaign_id: e.target.value, owner_name: f.owner_name || camps.find((c) => c.campaign_id === e.target.value)?.owner_name || "" })}><option value="">—</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select></label>
          <label>Owner<input list="towners" value={f.owner_name} onChange={(e) => setF({ ...f, owner_name: e.target.value })} /></label>
          <label>Due<input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></label>
          <label>Priority<select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option>high</option><option>medium</option><option>low</option></select></label>
        </div>
        <datalist id="towners">{owners.map((o) => <option key={o} value={o} />)}</datalist>
        <label className="small muted" style={{ display: "block", marginTop: 8 }}>Description<textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <button className="btn primary" style={{ marginTop: 8 }} disabled={!f.title.trim()} onClick={create}>Add task</button>
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <select value={filter.status} onChange={(e) => setFilter({ ...filter, status: e.target.value })}><option value="">All statuses</option><option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option></select>
          <select value={filter.campaign} onChange={(e) => setFilter({ ...filter, campaign: e.target.value })}><option value="">All campaigns</option>{camps.map((c) => <option key={c.campaign_id} value={c.campaign_id}>{c.campaign_name}</option>)}</select>
          <select value={filter.owner} onChange={(e) => setFilter({ ...filter, owner: e.target.value })}><option value="">All owners</option>{owners.map((o) => <option key={o}>{o}</option>)}</select>
        </div>
        <table className="t"><thead><tr><th>Task</th><th>Campaign</th><th>Owner</th><th>Due</th><th>Priority</th><th>Status</th><th>Source</th><th></th></tr></thead>
          <tbody>{tasks.map((t) => (
            <tr key={t.id}>
              <td><b>{t.title}</b>{t.description && <div className="small muted">{t.description}</div>}</td>
              <td className="small">{name(t.campaign_id)}</td>
              <td><input list="towners" defaultValue={t.owner_name ?? ""} style={{ width: 130 }} onBlur={(e) => e.target.value !== (t.owner_name ?? "") && patch(t.id, { owner_name: e.target.value || null })} /></td>
              <td><input type="date" defaultValue={t.due_date ?? ""} onChange={(e) => patch(t.id, { due_date: e.target.value || null })} />{overdue(t) && <div><span className="pill red">Overdue</span></div>}</td>
              <td><select value={t.priority} onChange={(e) => patch(t.id, { priority: e.target.value })}><option>high</option><option>medium</option><option>low</option></select></td>
              <td><select value={t.status} onChange={(e) => patch(t.id, { status: e.target.value })}><option value="todo">to do</option><option value="doing">in progress</option><option value="done">done</option></select></td>
              <td><span className={`pill ${t.source === "copilot" ? "blue" : ""}`}>{t.source}</span></td>
              <td><button className="btn small danger" onClick={() => del(t.id)}>Delete</button></td>
            </tr>))}
            {tasks.length === 0 && <tr><td colSpan={8} className="muted">No tasks match.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
