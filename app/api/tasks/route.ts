import { getStore } from "@/lib/store";
import { createTask, deleteTask, updateTask } from "@/lib/actions";
import { ok, fail, body } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET() { try { return ok({ tasks: (await getStore().loadAll()).tasks }); } catch (e) { return fail(e, 500); } }
export async function POST(req: Request) { try { return ok({ task: await createTask(await body(req)) }); } catch (e) { return fail(e); } }
export async function PATCH(req: Request) { try { const { id, ...patch } = await body(req); await updateTask(id, patch); return ok({ ok: true }); } catch (e) { return fail(e); } }
export async function DELETE(req: Request) { try { await deleteTask(new URL(req.url).searchParams.get("id") ?? ""); return ok({ ok: true }); } catch (e) { return fail(e); } }
