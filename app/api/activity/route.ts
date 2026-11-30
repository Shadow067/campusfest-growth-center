import { getStore } from "@/lib/store";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET() { try { const d = await getStore().loadAll(); return ok({ entries: [...d.activity_log].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 200) }); } catch (e) { return fail(e, 500); } }
