"use client";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppContext";
import { fmtDateTime } from "@/components/format";

type Entry = { id: string; at: string; actor: string; action: string; details: Record<string, unknown> };
export default function Activity() {
  const { version } = useApp(); const [rows, setRows] = useState<Entry[] | null>(null);
  useEffect(() => { fetch("/api/activity", { cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j.entries ?? [])); }, [version]);
  return (
    <div className="grid" style={{ gap: 16 }}>
      <div><h1>Activity log</h1><div className="muted">Every change made in the app, by a person or by a confirmed copilot proposal. The copilot reads this to explain why numbers moved.</div></div>
      <div className="card">
        {!rows ? <div className="muted">Loading…</div> : rows.length === 0 ? <div className="muted">No changes yet.</div> : (
          <table className="t"><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Details</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.id}><td className="small">{fmtDateTime(r.at)}</td><td><span className={`pill ${r.actor === "copilot" ? "blue" : ""}`}>{r.actor === "copilot" ? "copilot (confirmed)" : r.actor}</span></td><td>{r.action}</td><td className="small"><code>{JSON.stringify(r.details)}</code></td></tr>)}</tbody>
          </table>)}
      </div>
    </div>
  );
}
