"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

type Ctx = {
  asOf: string | null; setAsOf: (d: string) => void; version: number; refresh: () => void;
  toast: (msg: string, err?: boolean) => void; askCopilot: (q: string) => void; pendingQuestion: string | null; clearPending: () => void;
  chatOpen: boolean; setChatOpen: (b: boolean) => void;
};
const C = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(C); if (!c) throw new Error("no ctx"); return c; };

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [asOf, setAsOfState] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [toastMsg, setToast] = useState<{ m: string; e: boolean } | null>(null);
  const [pendingQuestion, setPending] = useState<string | null>(null);
  const [chatOpen, setChatOpenState] = useState(true);
  useEffect(() => {
    try { const a = localStorage.getItem("gc.asOf"); if (a) setAsOfState(a); const c = localStorage.getItem("gc.chat"); if (c === "0") setChatOpenState(false); } catch {}
  }, []);
  const setAsOf = useCallback((d: string) => { setAsOfState(d); try { localStorage.setItem("gc.asOf", d); } catch {} }, []);
  const setChatOpen = useCallback((b: boolean) => { setChatOpenState(b); try { localStorage.setItem("gc.chat", b ? "1" : "0"); } catch {} }, []);
  const toast = useCallback((m: string, e = false) => { setToast({ m, e }); setTimeout(() => setToast(null), 3200); }, []);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);
  const askCopilot = useCallback((q: string) => { setChatOpen(true); setPending(q); }, [setChatOpen]);
  return (
    <C.Provider value={{ asOf, setAsOf, version, refresh, toast, askCopilot, pendingQuestion, clearPending: () => setPending(null), chatOpen, setChatOpen }}>
      {children}
      {toastMsg && <div className={`toast ${toastMsg.e ? "err" : ""}`}>{toastMsg.m}</div>}
    </C.Provider>
  );
}
