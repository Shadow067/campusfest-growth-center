import { updateCampaign } from "@/lib/actions";
import { ok, fail, body } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function PATCH(req: Request) { try { const { campaign_id, ...patch } = await body(req); await updateCampaign(campaign_id, patch); return ok({ ok: true }); } catch (e) { return fail(e); } }
