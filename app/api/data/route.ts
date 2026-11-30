import { getStore } from "@/lib/store";
import { addCheckin, addDailyMarketing, addTargetVersion, deleteDailyMarketing, setRegistrationStatus, updateDailyMarketing } from "@/lib/actions";
import { ms } from "@/lib/metrics";
import { ok, fail, body } from "@/lib/http";
export const dynamic = "force-dynamic";

function uniq<T>(rows: T[], k: keyof T) { const s = new Set(); return rows.filter((r) => (s.has(r[k]) ? false : (s.add(r[k]), true))); }

export async function GET(req: Request) {
  try {
    const p = new URL(req.url).searchParams; const kind = p.get("kind"); const d = await getStore().loadAll();
    if (kind === "marketing") {
      const c = p.get("campaign"), from = p.get("from"), to = p.get("to");
      const rows = uniq(d.daily_marketing, "activity_id").filter((r) => (!c || r.campaign_id === c) && (!from || String(r.activity_date) >= from) && (!to || String(r.activity_date).slice(0, 10) <= to))
        .sort((a, b) => String(b.activity_date).localeCompare(String(a.activity_date)));
      return ok({ total: rows.length, rows: rows.slice(0, 300) });
    }
    if (kind === "registrations") {
      const q = (p.get("q") ?? "").toLowerCase().trim();
      const hist = uniq(d.registration_history, "history_id");
      const regs = uniq(d.registrations, "registration_id").filter((r) => !q || [r.person_name, r.person_id, r.registration_id].some((v) => String(v).toLowerCase().includes(q))).slice(0, 40);
      return ok({ rows: regs.map((r) => {
        const h = hist.filter((x) => x.registration_id === r.registration_id).sort((a, b) => ms(a.effective_at) - ms(b.effective_at));
        return { ...r, status: h.at(-1)?.status ?? "interested", history: h.map((x) => ({ at: x.effective_at, status: x.status, id: x.history_id })) };
      }) });
    }
    if (kind === "people") {
      const q = (p.get("q") ?? "").toLowerCase().trim();
      const regByPerson = new Map(uniq(d.registrations, "registration_id").map((r) => [r.person_id, r]));
      const chk = uniq(d.checkins, "event_id");
      const rows = uniq(d.people, "person_id").filter((x) => !q || [x.person_name, x.person_id].some((v) => String(v).toLowerCase().includes(q))).slice(0, 40)
        .map((x) => ({ ...x, registration_id: regByPerson.get(x.person_id)?.registration_id ?? null, checkins: chk.filter((c) => c.person_id === x.person_id).map((c) => ({ at: c.occurred_at, result: c.result, verification: c.verification })) }));
      return ok({ rows });
    }
    if (kind === "targets") return ok({ rows: uniq(d.targets, "target_version").sort((a, b) => ms(a.effective_at) - ms(b.effective_at)) });
    return fail("kind must be marketing, registrations, people or targets");
  } catch (e) { return fail(e, 500); }
}

export async function POST(req: Request) {
  try {
    const b = await body(req); const d = await getStore().loadAll();
    switch (b.op) {
      case "marketing.add": {
        const c = d.campaigns.find((x) => x.campaign_id === b.row?.campaign_id); if (!c) throw new Error("Pick a campaign.");
        return ok({ row: await addDailyMarketing(b.row, c) });
      }
      case "marketing.update": await updateDailyMarketing(b.activity_id, b.patch ?? {}); return ok({ ok: true });
      case "marketing.delete": await deleteDailyMarketing(b.activity_id); return ok({ ok: true });
      case "registration.status": {
        const r = d.registrations.find((x) => x.registration_id === b.registration_id); if (!r) throw new Error(`No registration ${b.registration_id}`);
        await setRegistrationStatus(r, b.status, b.effective_at); return ok({ ok: true });
      }
      case "checkin.add": {
        const person = d.people.find((x) => x.person_id === b.person_id); if (!person) throw new Error(`No person ${b.person_id}`);
        const reg = d.registrations.find((x) => x.person_id === person.person_id);
        await addCheckin({ person_id: person.person_id, person_name: person.person_name, registration_id: reg?.registration_id ?? null, campaign_id: reg?.campaign_id ?? person.first_campaign_id, campaign_name: reg?.campaign_name ?? person.first_campaign_name, owner_name: reg?.owner_name ?? person.owner_name, owner_id: reg?.owner_id ?? person.owner_id }, b.occurred_at, b.result ?? "admitted", b.verification ?? "verified");
        return ok({ ok: true });
      }
      case "target.add": await addTargetVersion(b.target); return ok({ ok: true });
      default: return fail(`Unknown op ${b.op}`);
    }
  } catch (e) { return fail(e); }
}
