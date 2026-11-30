import "server-only";
import { NextResponse } from "next/server";
export const ok = (data: unknown) => NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
export const fail = (e: unknown, status = 400) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });
export async function body(req: Request) { try { return await req.json(); } catch { return {}; } }
