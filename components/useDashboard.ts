"use client";
import { createContext, useContext, useEffect, useState, createElement } from "react";
import { useApp } from "./AppContext";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Dash = any;
type DashState = { data: Dash | null; error: string | null; loading: boolean };
const DC = createContext<DashState>({ data: null, error: null, loading: true });

// One fetch of /api/dashboard per as-of date or data change, shared by every page and the shell.
export function DashProvider({ children }: { children: React.ReactNode }) {
  const { asOf, version, setAsOf } = useApp();
  const [st, setSt] = useState<DashState>({ data: null, error: null, loading: true });
  useEffect(() => {
    let live = true; setSt((s) => ({ ...s, loading: true }));
    fetch(`/api/dashboard${asOf ? `?asOf=${asOf}` : ""}`, { cache: "no-store" })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error || r.statusText); return j; })
      .then((j) => { if (!live) return; setSt({ data: j, error: null, loading: false }); if (!asOf && j.asOf) setAsOf(j.asOf); })
      .catch((e) => live && setSt((s) => ({ ...s, error: String(e.message || e), loading: false })));
    return () => { live = false; };
  }, [asOf, version, setAsOf]);
  return createElement(DC.Provider, { value: st }, children);
}
export const useDashboard = () => useContext(DC);

export async function api(path: string, method: string, payload?: unknown) {
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: payload ? JSON.stringify(payload) : undefined });
  const text = await r.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let j: any = {};
  try { j = text ? JSON.parse(text) : {}; } catch { /* non-JSON (e.g. a platform timeout page) */ }
  if (!r.ok) {
    const hint = r.status === 504 ? "The server timed out (the AI model took too long). Try again, or a shorter question." : `Request failed (HTTP ${r.status}).`;
    throw new Error(String(j.error || hint) + (j.error ? "" : text && !text.trim().startsWith("<") ? ` ${text.slice(0, 200)}` : ""));
  }
  return j;
}
