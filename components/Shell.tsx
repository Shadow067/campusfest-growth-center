"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AppProvider, useApp } from "./AppContext";
import { DashProvider, useDashboard, api } from "./useDashboard";
import Chat from "./Chat";
import { fmtDate } from "./format";
import { useState } from "react";

const NAV = [["/", "Overview"], ["/campaigns", "Campaigns"], ["/tasks", "Tasks"], ["/data", "Data"], ["/activity", "Activity log"]];

function daysBetween(a: string, b: string) { return Math.round((Date.parse(b) - Date.parse(a)) / 86400000); }
function addDays(a: string, n: number) { return new Date(Date.parse(a + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10); }

function AsOf() {
  const { asOf, setAsOf } = useApp(); const { data } = useDashboard();
  if (!data?.range || !asOf) return null;
  const start = String(data.range.start).slice(0, 10), end = String(data.range.end).slice(0, 10);
  const span = daysBetween(start, end);
  return (
    <div className="asof" title="Every number on every page is as of the end of this day (IST).">
      <span className="small muted">Data as of</span>
      <input type="date" value={asOf} min={start} max={end} onChange={(e) => e.target.value && setAsOf(e.target.value)} />
      <input type="range" min={0} max={span} value={Math.max(0, Math.min(span, daysBetween(start, asOf)))} onChange={(e) => setAsOf(addDays(start, Number(e.target.value)))} aria-label="Replay the campaign by date" />
      <button className="btn small" onClick={() => setAsOf(end)}>Latest</button>
    </div>
  );
}

function Setup() {
  const { data, error } = useDashboard(); const { refresh, toast } = useApp(); const [busy, setBusy] = useState(false);
  if (error) return <div className="banner"><b>Couldn’t load data.</b> {error}</div>;
  if (!data?.setupNeeded) return null;
  return (
    <div className="banner">
      <b>The database is empty.</b> Load the original RISA attendee dataset (about 28,000 rows; takes up to a minute).
      <div style={{ marginTop: 8 }}><button className="btn accent" disabled={busy} onClick={async () => { setBusy(true); try { await api("/api/reset", "POST"); toast("Dataset loaded"); refresh(); } catch (e) { toast(String((e as Error).message), true); } finally { setBusy(false); } }}>{busy ? "Loading…" : "Load original dataset"}</button></div>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname(); const { chatOpen, setChatOpen } = useApp(); const { data, loading } = useDashboard();
  return (
    <div className={`app ${chatOpen ? "chat-open" : ""}`}>
      <aside className="side">
        <div className="brand">CampusFest Growth Center<small>Attendee growth · command center</small></div>
        <nav className="nav" style={{ marginTop: 14 }}>{NAV.map(([h, l]) => <Link key={h} href={h} className={path === h ? "on" : ""}>{l}</Link>)}</nav>
        <div className="foot">
          {data?.overview && <>Event {fmtDate(data.overview.event?.event_starts_at)}<br />Phase: {data.overview.phase}<br /></>}
          Store: {data?.store ?? "…"}{loading ? " · loading…" : ""}<br />Data: RISA CampusFest 2025 (synthetic)
        </div>
      </aside>
      <main className="main">
        <div className="topbar"><AsOf /><div className="spacer" />{!chatOpen && <button className="btn accent" onClick={() => setChatOpen(true)}>Open AI copilot</button>}</div>
        <Setup />
        {children}
      </main>
      {chatOpen && <Chat />}
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  return <AppProvider><DashProvider><Frame>{children}</Frame></DashProvider></AppProvider>;
}
