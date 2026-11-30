import { resetAll } from "@/lib/actions";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST() { try { await resetAll(); return ok({ ok: true }); } catch (e) { return fail(e, 500); } }
