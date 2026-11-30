import { getStore } from "@/lib/store";
import { runCopilot } from "@/lib/copilot";
import { defaultAsOf } from "@/lib/metrics";
import { ok, fail, body } from "@/lib/http";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function POST(req: Request) {
  try {
    const b = await body(req);
    const messages = Array.isArray(b.messages) ? b.messages.filter((m: { role: string; content: unknown }) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim()) : [];
    if (!messages.length || messages.at(-1).role !== "user") return fail("Send at least one user message.");
    const data = await getStore().loadAll();
    const asOf = typeof b.asOf === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.asOf) ? b.asOf : defaultAsOf(data);
    return ok(await runCopilot(messages, data, asOf));
  } catch (e) {
    const err = e as Error & { code?: string; status?: number };
    if (err.code === "no_key") return fail(err, 503);
    if (err.code === "budget" || /aborted|AbortError/i.test(String(err.message))) return fail("The AI model is responding too slowly right now (Google is under heavy load). Please try again in a minute.", 504);
    const raw = String(err.message ?? err);
    const msg = /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(raw)
      ? `The AI model refused for quota/rate reasons. Wait a minute and retry; if it persists, check the model name (GEMINI_MODEL) and your AI Studio quota. Details: ${raw.slice(0, 300)}`
      : /\b404\b|NOT_FOUND|not found|is not supported/i.test(raw)
      ? `The model "${process.env.GEMINI_MODEL || "gemini-flash-latest"}" isn't available to this API key. Set GEMINI_MODEL in Vercel to a model listed in AI Studio (e.g. gemini-2.5-flash) and redeploy. Details: ${raw.slice(0, 200)}`
      : raw.slice(0, 400);
    return fail(msg, 502);
  }
}
