import { getStore } from "@/lib/store";
import { alerts, campaignMetrics, defaultAsOf, overview, registrationPace, snapshot, weeklyTrend } from "@/lib/metrics";
import { ok, fail } from "@/lib/http";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  try {
    const store = getStore(); const data = await store.loadAll();
    if (!data.event?.length) return ok({ setupNeeded: true, store: store.kind });
    const asOf = new URL(req.url).searchParams.get("asOf") || defaultAsOf(data);
    const s = snapshot(data, asOf);
    const cm = campaignMetrics(s);
    return ok({
      store: store.kind, asOf: s.asOf, defaultAsOf: defaultAsOf(data),
      range: { start: data.event[0].history_start, end: data.event[0].history_end },
      overview: overview(s), campaigns: cm.rows, totals: cm.totals, pace: registrationPace(s), alerts: alerts(s),
      trends: { registrations: weeklyTrend(s, "registrations"), spend: weeklyTrend(s, "spend_inr"), visitors: weeklyTrend(s, "verified_visitors") },
      campaignTrends: Object.fromEntries(s.campaigns.map((c) => [c.campaign_id, { registrations: weeklyTrend(s, "registrations", c.campaign_id), spend: weeklyTrend(s, "spend_inr", c.campaign_id) }])),
      campaignList: s.campaigns, tasks: data.tasks, targets: s.targetHistory,
    });
  } catch (e) { return fail(e, 500); }
}
