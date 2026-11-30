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
    const msg = /429|quota|rate/i.test(err.message) ? "The AI model is rate-limited right now. Wait a minute and try again." : err.message;
    return fail(msg, 502);
  }
}
