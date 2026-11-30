"use client";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./AppContext";
import { api } from "./useDashboard";

type Proposal = { id: string; kind: string; summary: string; rationale: string; payload: Record<string, unknown>; state?: "pending" | "done" | "dismissed" };
type Trace = { tool: string; args: Record<string, unknown>; ok: boolean; preview: string };
type Msg = { role: "user" | "assistant" | "note" | "error"; content: string; trace?: Trace[]; proposals?: Proposal[]; asOf?: string };

const SUGGESTIONS = [
  "Which campaigns should we scale, change or stop, and why?",
  "Where is the biggest bottleneck in the funnel?",
  "Are we on track for the registration goal?",
  "Compare Paid Social and Student Referrals on cost per visitor.",
  "What was the average age of attendees?",
];

// Minimal, safe markdown: escape everything first, then add a few tags.
function md(src: string) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/(^|\W)\*(\S.*?)\*(?=\W|$)/g, "$1<i>$2</i>");
  const lines = src.split("\n"); const out: string[] = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const rows: string[] = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r: string) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      out.push("<table>" + body.map((r, k) => "<tr>" + cells(r).map((c) => (k === 0 ? `<th>${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join("") + "</tr>").join("") + "</table>");
      continue;
    }
    if (/^\s*([-*•]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+\.)\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*([-*•]|\d+\.)\s+/, ""));
      out.push(`<${ordered ? "ol" : "ul"}>` + items.map((x) => `<li>${inline(x)}</li>`).join("") + `</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (/^#{1,4}\s/.test(l)) { out.push(`<p><b>${inline(l.replace(/^#+\s/, ""))}</b></p>`); i++; continue; }
    if (l.trim()) out.push(`<p>${inline(l)}</p>`);
    i++;
  }
  return out.join("");
}

export default function Chat() {
  const { asOf, setChatOpen, refresh, toast, pendingQuestion, clearPending } = useApp();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState(""); const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { try { const s = localStorage.getItem("gc.chat.msgs"); if (s) setMsgs(JSON.parse(s)); } catch {} }, []);
  useEffect(() => { try { localStorage.setItem("gc.chat.msgs", JSON.stringify(msgs.slice(-40))); } catch {} end.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs]);

  async function send(text: string) {
    const q = text.trim(); if (!q || busy) return;
    const next = [...msgs, { role: "user" as const, content: q, asOf: asOf ?? undefined }];
    setMsgs(next); setInput(""); setBusy(true);
    // Notes about confirmed actions are passed to the model as assistant context so follow-ups know about them.
    const history = next.filter((m) => m.role === "user" || m.role === "assistant" || m.role === "note")
      .map((m) => ({ role: m.role === "user" ? "user" : "assistant", content: m.role === "note" ? `[App note] ${m.content}` : m.content }));
    try {
      const r = await api("/api/chat", "POST", { messages: history, asOf });
      setMsgs((m) => [...m, { role: "assistant", content: r.text, trace: r.trace, proposals: (r.proposals ?? []).map((p: Proposal) => ({ ...p, state: "pending" })) }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "error", content: (e as Error).message }]);
    } finally { setBusy(false); }
  }
  useEffect(() => { if (pendingQuestion) { send(pendingQuestion); clearPending(); } }, [pendingQuestion]); // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(mi: number, pi: number, confirm: boolean) {
    const p = msgs[mi].proposals![pi];
    const mark = (state: Proposal["state"]) => setMsgs((m) => m.map((x, i) => (i !== mi ? x : { ...x, proposals: x.proposals!.map((y, j) => (j === pi ? { ...y, state } : y)) })));
    if (!confirm) { mark("dismissed"); setMsgs((m) => [...m, { role: "note", content: `Dismissed: ${p.summary}` }]); return; }
    try {
      await api("/api/actions", "POST", { kind: p.kind, payload: p.payload });
      mark("done"); setMsgs((m) => [...m, { role: "note", content: `Saved: ${p.summary}` }]); refresh(); toast("Saved");
    } catch (e) { toast((e as Error).message, true); }
  }

  return (
    <aside className="chat">
      <header>
        <div style={{ flex: 1 }}><b>AI Growth Analyst</b><div className="small muted">Answers from live app data as of {asOf ?? "…"}</div></div>
        <button className="btn small" onClick={() => setMsgs([])} title="Start a new conversation">New</button>
        <button className="btn small" onClick={() => setChatOpen(false)}>Hide</button>
      </header>
      <div className="msgs">
        {msgs.length === 0 && (
          <div>
            <p className="small muted">Ask about performance, bottlenecks or what to do next. It runs real queries and calculations on the current data, says when the data can’t answer, and drafts tasks or plan changes for you to confirm.</p>
            <div className="suggest">{SUGGESTIONS.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === "assistant" ? <div dangerouslySetInnerHTML={{ __html: md(m.content) }} /> : m.content}
            {m.proposals?.map((p, j) => (
              <div key={p.id} className="proposal">
                <b>{p.summary}</b>
                {p.rationale && <div className="muted">{p.rationale}</div>}
                <div className="row" style={{ marginTop: 6 }}>
                  {p.state === "pending" ? <><button className="btn small primary" onClick={() => decide(i, j, true)}>Confirm</button><button className="btn small" onClick={() => decide(i, j, false)}>Dismiss</button></>
                    : <span className={`pill ${p.state === "done" ? "green" : ""}`}>{p.state === "done" ? "Saved" : "Dismissed"}</span>}
                </div>
              </div>
            ))}
            {m.trace && m.trace.length > 0 && (
              <details className="trace"><summary>Evidence: {m.trace.length} data call{m.trace.length > 1 ? "s" : ""}</summary>
                {m.trace.map((t, k) => <div key={k} style={{ marginTop: 4 }}><b>{t.ok ? "✓" : "✗ error"} {t.tool}</b> <code>{JSON.stringify(t.args)}</code><div><code>{t.preview}</code></div></div>)}
              </details>
            )}
          </div>
        ))}
        {busy && <div className="msg assistant muted">Analysing the data…</div>}
        <div ref={end} />
      </div>
      <form className="input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask a question about the campaign…" onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }} />
        <button className="btn primary" disabled={busy || !input.trim()}>Send</button>
      </form>
    </aside>
  );
}
