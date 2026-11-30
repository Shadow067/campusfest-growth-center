# CampusFest Growth Center

The command center for the attendee-growth plan (RISA Growth APM assignment, Challenge A). In one app the team can:

- **measure** the whole funnel against targets;
- **diagnose** which campaigns work and where people drop out;
- **decide** what to scale, change or stop, using explicit rules;
- **manage** tasks and plans;
- **ask an AI analyst** that works on the live data and turns its answers into tasks once someone confirms them.

Author: Aarya (IIT BHU). Stack: Next.js on Vercel, Supabase Postgres, Google Gemini (function calling).

---

## 1. What it does

| Assignment requirement | Where it lives |
|---|---|
| **Measure:** funnel, targets vs actuals, conversion, budget, projections | **Overview**: KPI cards against the target version in force, a two-part funnel, pace to goal, weekly spend and registrations, projections before the event, channel efficiency |
| **Diagnose:** what's working, bottlenecks, what's driving change | **Campaigns**: sortable metrics, each stage's conversion compared with the all-campaign average, the biggest bottleneck, last 14 days vs the 14 before, weekly chart. **Alerts** on Overview |
| **Decide:** prioritise, allocate, scale/change/stop | Every campaign has a plan: next budget, a decision, and **scale/stop lines on cost per registration**. Health (Scale / Change / Stop) is re-scored live when data or lines change |
| **Execute:** campaigns, tasks, owners, deadlines; changes update analytics | **Tasks** (create, assign, due date, priority, status, overdue flag). **Data** page to edit daily marketing, change registration status, add check-ins, add target versions. Every change is saved and logged (**Activity log**) and flows straight into every number |
| **AI copilot** | A chat panel on every page. It calls 13 tools on the live data and states when the data can't answer. It drafts tasks and plan changes, and nothing is saved until you click **Confirm** |

**Replay by date.** The "Data as of" control (date picker plus slider) recomputes everything at the end of any day between 15 Jan and 20 Apr 2025, exactly as the dataset's read-me requires: the latest status version, the target in force, and nothing later. Use it to see what the team knew mid-campaign. The copilot follows the same date.

---

## 2. Metric definitions

All numbers come from one engine (`lib/metrics.ts`) that both the dashboard and the copilot use.

- **Snapshot date D** means the end of D in Asia/Kolkata. Records after that moment are ignored.
- **De-duplication.** Exact repeated source IDs are import retries and count once. The original data has 2 duplicate daily-marketing rows, 4 status-history rows and 20 check-ins. They're stored as supplied and removed at query time, so **Reset** restores the raw data.
- **Identified people.** Distinct *external* `person_id`s first seen on or before D. Internal, staff and test people are excluded everywhere.
- **Registrations.** Distinct registrations of external people (gross). *Net* registrations exclude the latest status `cancelled`. Status is the latest history version effective on or before D.
- **Verified visitors (attendance).** Distinct external people with an `admitted` **and** `verified` check-in. Denied, pending or unverified check-ins don't count, and a person counts once however many times they're scanned.
- **Attribution.** Single-touch. A visitor belongs to their registration's campaign. Walk-ins with no registration use their first-touch campaign, or are "unattributed". In 2025, 125 visitors were unattributed walk-ins.
- **Show rate.** Visitors who came through a registration ÷ registrations.
- **Cost per registration / visitor.** Campaign spend ÷ registrations / verified visitors.
- **Spend** is net: debits less credits on the posting date, as the dataset defines it. Four rows are credits (−₹6,500 in all, two of them ledger adjustments posted after the event), so ₹2,80,500 gross is ₹2,74,000 net. Negative spend can be entered on the Data page.
- **Anonymous activity.** Impressions, clicks, sessions, registration starts and reported reach are platform event counts, not people. Summing `reported_reach` overstates reach, so the app never presents it as unique people.
- **Health.** Scale if cost per registration ≤ the plan's scale line; Stop if it's above the stop line; Change in between. It needs 20 or more registrations, otherwise it shows "Too early".
- **Projection** (before the event only). Registrations = current + last-14-day daily rate × days to the event. Visitors = projected registrations × 69%, the 2025 show rate, used as an assumption until check-ins exist. Spend uses the same straight line. This is a run-rate estimate, not a forecast model, and the app labels it as one.

Checked against an independent pandas computation of the same definitions: all seven campaigns match exactly (e.g. Paid Social ₹93,000 spend → 960 people → 680 registrations → 340 visitors, ₹274 per visitor; total 2,050 visitors).

## 3. Facts vs assumptions

| Item | Type |
|---|---|
| Everything in the source tables (campaigns, spend, people, interactions, registrations, status history, check-ins, targets) | **Sourced:** RISA CampusFest 2025 dataset (synthetic) |
| Plan per campaign: next budget, decision, scale/stop lines | **Assumption / decision:** from the strategy deck, editable in the app |
| Starter tasks | **Assumption:** five tasks from the deck's bets, so the tool isn't empty |
| 69% show rate in pre-event projections | **Assumption** based on 2025 data |
| Health thresholds | **Decision rules**, set from 2025 cost per registration: referrals ₹55, partnerships ₹69, others ₹81 to scale |

---

## 4. The AI copilot: how it stays grounded

`lib/copilot.ts` runs a Gemini function-calling loop on the server (up to 10 tool rounds per answer). The model never sees a static summary of the data. It has to call tools, and every call runs against the **current** database at the user's as-of date.

| Tool | Purpose |
|---|---|
| `get_overview`, `get_campaign_metrics`, `get_weekly_trend`, `get_registration_pace`, `get_alerts` | The same numbers the dashboard shows |
| `query_data` | A safe, read-only query engine over all tables plus a computed `campaign_metrics` table: filters, group by (fields or `date()`, `week()`, `month()` of a timestamp), and count, count_distinct, sum, avg, min or max. This is how it answers unfamiliar questions |
| `calculate` | An exact arithmetic parser; the prompt requires it for every derived number |
| `get_data_dictionary` | Definitions, plus an explicit list of what the data **does not** contain (demographics, colleges, revenue, capacity, reasons for cancelling, unique reach…) |
| `list_tasks`, `get_activity_log` | Execution state, and what changed and when |
| `propose_task`, `propose_task_update`, `propose_plan_change` | Create a **proposal card** only. The user clicks Confirm, then the same server action a person would use runs, and it's logged as "copilot (confirmed)" |

How it behaves:
- **Uncertainty.** Unknown fields return an error that lists the real fields, unknown campaigns are rejected, and fewer than 20 registrations is flagged as thin evidence. The prompt requires "Assumption:" and "Inference:" labels.
- **Follow-ups.** The conversation history is sent on every turn. Confirmed or dismissed actions are added as notes, so it knows what was saved.
- **Transparency.** Every answer has an "Evidence" section listing each tool call, its arguments and a preview of the result.

Tested without a live model (the build sandbox can't reach Google): `scripts/test-tools.ts` exercises every tool, including the error paths, and `scripts/test-loop.mts` drives the full loop with a scripted model. It checks parallel tool calls, that responses are matched by call ID, that errors reach the model, and that proposals reach the UI.

---

## 5. Demo: one complete workflow

1. **Overview** at 20 Apr: 2,050 visitors, 93.2% of the 2,200 goal. Alerts flag Paid Social and Creator Partners: 50% show rate against 68.8% overall.
2. Ask the copilot: *"Which campaigns should we scale, change or stop, and why?"* It compares cost per visitor (Referrals ₹69 vs Creators ₹337), cites the stage where each loses people, and recommends shifting budget.
3. Follow-up: *"Draft a task to move ₹20k from Creators to Referrals, owned by Dev, due 5 March."* A proposal card appears. Click **Confirm**: the task appears on **Tasks** with source "copilot", and the Activity log records it.
4. Follow-up: *"Also mark Creator Partners as stop."* That's a plan-change proposal; confirm it, and the Campaigns page shows the new decision.
5. Change the data: on **Data → Daily marketing**, raise a Paid Social day's spend by ₹50,000. Paid Social's cost per visitor jumps from ₹274 to about ₹421, and its health turns **Stop** (₹210 per registration is above the ₹170 line). Ask *"Why did Paid Social's cost change?"* and the copilot reads the activity log and the new numbers.
6. Ask something the data can't answer: *"What was the average age of attendees?"* It says age isn't recorded, lists what is, and offers the closest supported answer.
7. Drag the date back to **10 Mar** to see what the team saw then: registrations projected at 2,338 against the 2,800 goal, and spend projected at 133% of budget.
8. **Data → Reset** restores the original dataset for the next tester.

---

## 6. Deploy it

You'll need free accounts on GitHub, Supabase, Vercel and Google AI Studio. It takes about 20 minutes.

1. **Supabase.** Create a project, open **SQL Editor**, paste all of `supabase/schema.sql`, and click **Run**. Then go to **Project Settings → API** and copy the **Project URL** and the **service_role** key (on newer projects this is the **Secret key**, `sb_secret_…`). Keep the key private: the app uses it only on the server, and RLS blocks the public key.
2. **Gemini.** In Google AI Studio, click **Get API key** and create one.
3. **GitHub.** Create an empty repository and upload this folder's contents. Don't upload `node_modules`, `.next` or `.data`.
4. **Vercel.** Click **Add New → Project** and import the repo (framework: Next.js). Under **Environment Variables**, add `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `GEMINI_API_KEY`, and optionally `GEMINI_MODEL`, which defaults to `gemini-flash-latest`. Then click **Deploy**.
5. Open the deployed URL. A banner says the database is empty: click **Load original dataset**, which loads about 28,000 rows in under a minute.

**Run locally:** `npm install`, then `npm run dev`. With no Supabase keys it uses a local JSON file store (`.data/db.json`), so everything except the copilot works offline. Add `GEMINI_API_KEY` to `.env.local` to enable the copilot.

**Tests:** `node --experimental-strip-types scripts/test-metrics.ts` checks the metrics. `NODE_OPTIONS=--conditions=react-server npx tsx scripts/test-tools.ts` checks the copilot tools, and `… scripts/test-loop.mts` checks the chat loop.

---

## 7. Known limitations

- **No login.** Anyone with the link can edit, by design for the review; **Reset** restores everything. Production would put Supabase Auth in front of the write routes.
- **The whole dataset is loaded per request** (about 28k rows) and computed in memory. That's fine at this size and keeps one engine for the dashboard and the copilot, but a larger event would need SQL views.
- **Health uses one rule: cost per registration.** It reacts to spend-heavy channels quickly, but it treats slow-burn channels harshly early on. Replay to 10 Mar and College Partnerships shows "Stop" (₹137 per registration) even though it finished as one of the cheapest (₹81 per visitor), because group bookings arrive late. A next version would compare each channel with its own 2025 curve at the same point in time.
- **The projection is a straight line** from the last 14 days, and it doesn't model the late-campaign surge visible in 2025.
- **Single-touch attribution** follows the dataset's source fields. Interactions show people touching several campaigns, but multi-touch credit isn't modelled.
- The copilot's quality depends on the Gemini model. Its tools and guardrails were tested here, but its answers weren't, because the model couldn't be reached from the build environment.

## 8. Tools used

Next.js 16, React 19, Recharts 3, @supabase/supabase-js 2, @google/genai, TypeScript; Supabase (free tier), Vercel (Hobby), Google AI Studio (free tier). Built with help from Claude (Anthropic) as a coding assistant. I reviewed every metric definition, and checked the numbers against an independent pandas computation of the dataset.
