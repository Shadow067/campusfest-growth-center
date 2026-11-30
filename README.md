# CampusFest Growth Center

This is my submission for Part 2 of the RISA Growth APM assignment (Challenge A, attendee growth).

Live app: https://campusfest-growth-center-pink.vercel.app

The idea was to build the thing a fest marketing team would actually keep open every day. You see the funnel and how far you are from the targets, figure out which campaigns are pulling their weight, decide what to scale or cut, track the follow-up work, and ask an AI analyst questions about the data without exporting anything.

I built it with Next.js (hosted on Vercel), Supabase for the database, and Gemini for the chatbot.

— Aarya, IIT (BHU) Varanasi


## What's in the app

**Overview.** The main dashboard. It shows verified visitors, registrations, identified people and spend against whichever target version was active on the selected date. There's a funnel, a chart of registrations against the pace needed to hit the goal, weekly spend, a channel efficiency table, and an alerts list. Each alert has a "Create task" button.

**Campaigns.** One row per campaign with spend, people, registrations, show rate, cost per registration and cost per visitor. Clicking a row opens the diagnosis: how each funnel stage compares with the average across all campaigns, where the campaign loses the most people, and a weekly chart. Each campaign also has a plan: next year's budget, a decision (scale / keep / change / stop), and two cost-per-registration lines. If cost per registration is at or under the scale line, the campaign shows "Scale"; above the stop line it shows "Stop"; in between, "Change". Edit the lines and the badge updates straight away.

**Tasks.** A simple task tracker: owner, due date, priority, status, and an overdue flag. Tasks made by the chatbot are tagged so you can tell them apart.

**Data.** You can edit the underlying records here: change a day's spend or clicks, change a registration's status, add a check-in, or add a new target version. Every change is saved and logged, and it flows straight into the dashboard and the chatbot. There's also a Reset button that restores the original dataset.

**Activity log.** Every change anyone made, including changes that came from a confirmed chatbot suggestion.

**Date control.** The "Data as of" picker and slider at the top replay the campaign as it looked at the end of any day between 15 Jan and 20 Apr 2025. I found this the most useful part. Drag it back to early March and you see what the team actually knew then, with projections and alerts switched on.

**AI Growth Analyst.** The chat panel on the right, explained further down.


## How I calculated things

All the numbers come from one file (`lib/metrics.ts`), and the dashboard and the chatbot both use it, so they can't disagree.

I followed the dataset's read-me rules:

- A selected date means the end of that day in IST. Anything later is ignored.
- Repeated source IDs are import retries and count once. The original data has 2 duplicate marketing rows, 4 duplicate status-history rows and 20 duplicate check-ins. I store them as given and remove them when calculating, so Reset brings back the raw data exactly.
- Only external people count. Internal, staff and test records are left out everywhere.
- A registration's status is its latest history version on or before the selected date. "Registrations" is the gross count; "net" leaves out cancellations.
- Someone counts as a visitor only with a check-in that is both admitted and verified. Denied, pending and unverified scans don't count, and a person who was scanned twice still counts once.
- Attribution is single-touch: a visitor belongs to the campaign they registered through. Walk-ins without a registration use their first-touch campaign, or count as unattributed. In 2025 there were 125 unattributed walk-ins.
- Spend is net, as the dataset defines it: debits minus credits on the posting date. Four rows are negative (−₹6,500 in total, two of them ledger adjustments posted after the event), so ₹2,80,500 gross becomes ₹2,74,000 net.
- Impressions, clicks, sessions, registration starts and reported reach are platform event counts, not people. I never add up reported reach and call it unique reach.
- Show rate = visitors who came through a registration ÷ registrations.
- Before the event, the projection is a straight line: current registrations plus the last 14 days' daily rate times the days left. For visitors, I multiply by a 69% show rate, which is 2025's actual rate, used as an assumption until check-ins exist. It's a rough estimate, not a forecast model.

I checked the results against a separate pandas script on the same dataset, and every campaign matched. For example, Paid Social is ₹93,000 spend → 960 people → 680 registrations → 340 visitors, or ₹274 per visitor. The total is 2,050 visitors.

**Facts vs my assumptions:**
- Everything in the source tables (campaigns, spend, people, interactions, registrations, status history, check-ins, targets) comes from the RISA dataset.
- The campaign plans (budgets, decisions, scale/stop lines) are my decisions from the strategy deck, and they're editable. The lines come from 2025's actual cost per registration: ₹55 to scale referrals, ₹69 for partnerships, ₹81 for the rest.
- The five starter tasks come from the bets in my deck, so the tracker isn't empty on first load.
- The 69% show rate in projections is an assumption based on 2025.


## The chatbot

The main thing I wanted to avoid was a chatbot that just sounds confident. So it never gets a pasted summary of the data. It has to call tools, and every tool runs against the live database at the date you've selected. Change a number on the Data page and the next answer reflects it.

The tools:

- **Dashboard tools** (`get_overview`, `get_campaign_metrics`, `get_weekly_trend`, `get_registration_pace`, `get_alerts`) return the same numbers the dashboard shows.
- **`query_data`** is a small read-only query engine over all the tables. It can filter, group by fields or by day, week or month, and count, sum or average. This is what lets it handle questions I didn't plan for.
- **`calculate`** is an exact calculator. The model is told to use it for every number it derives, because language models are bad at arithmetic.
- **`get_data_dictionary`** lists the definitions and, more importantly, what the data doesn't have: age, colleges, revenue, venue capacity, reasons for cancelling, unique reach. That's how it knows to say "the data can't answer this" instead of guessing.
- **`list_tasks`** and **`get_activity_log`** cover open tasks and what changed and when, so it can explain why a number moved.
- **`propose_task`**, **`propose_task_update`** and **`propose_plan_change`** create a suggestion card in the chat, and nothing is saved until you click Confirm. Confirmed changes go through exactly the same code as a manual edit and are logged as "copilot (confirmed)".

Every answer has an "Evidence" section showing the tool calls, so you can check where each number came from. Follow-up questions work, and the chatbot is told about the suggestions you confirmed or dismissed.

**Timing:** Vercel's free plan stops a request after about 60 seconds, and Gemini sometimes returns "high demand" errors. So each answer has a 50-second budget. A busy model is retried briefly, then the app switches to a fallback model. If time runs short, the chatbot answers from what it has already gathered, and if it can't finish at all, it shows that evidence and asks you to try again. During busy periods, an answer can take 20–40 seconds.


## A demo to try

1. On Overview at 20 Apr: 2,050 visitors, 93.2% of the 2,200 goal. The alerts flag Paid Social and Creator Partners: only 50% of their registrants came, against 68.8% overall.
2. Ask the chatbot: "Which campaigns should we scale, change or stop, and why?"
3. Follow up: "Draft a task to move ₹20k from Creators to Referrals, owned by Dev, due 5 March." Click Confirm, and the task shows up on the Tasks page.
4. On Data → Daily marketing, raise one Paid Social day's spend by ₹50,000. Paid Social's cost per visitor jumps from ₹274 to about ₹421 and it turns "Stop". Then ask the chatbot why Paid Social's cost changed.
5. Ask something the data can't answer, like "What was the average age of attendees?"
6. Drag the date back to 10 March. Registrations were projected at 2,338 against a 2,800 goal, and spend at 133% of budget.
7. Data → Reset puts everything back for the next person.


## Setting it up yourself

You need free accounts on GitHub, Supabase, Vercel and Google AI Studio.

1. **Supabase:** create a project, open the SQL Editor, paste all of `supabase/schema.sql`, and run it. The file ends with some `grant` lines. You need them on newer Supabase projects, otherwise you get "permission denied for table". (That one cost me some time.) Then copy the Project URL and the secret key (`sb_secret_…`, or "service_role" on older projects) from Project Settings → API Keys.
2. **Google AI Studio:** create an API key. The free tier is enough.
3. **GitHub:** put this folder in a repo.
4. **Vercel:** import the repo and add these environment variables:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (I use `gemini-3.7-flash`)
   - `GEMINI_FALLBACK_MODEL` (I use `gemini-3.6-flash`)
   - optionally `GEMINI_THINKING`: `low` by default; `medium` is smarter but slower.

   Deploy, and remember to redeploy after changing any variable.
5. Open the site and click "Load original dataset". It loads about 28,000 rows in under a minute.

To run it locally: `npm install` then `npm run dev`. Without Supabase keys it falls back to a local JSON file, so everything except the chatbot works offline.

Tests:
- `node --experimental-strip-types scripts/test-metrics.ts` checks the numbers.
- `NODE_OPTIONS=--conditions=react-server npx tsx scripts/test-tools.ts` runs every chatbot tool, including the error cases.
- `scripts/test-loop.mts` runs the chat loop with a scripted fake model.


## Known limitations

- **There's no login.** Anyone with the link can edit, which I kept on purpose for the review; Reset fixes any mess. A real version would put Supabase Auth in front of the write routes.
- **The app loads the whole dataset on every request** and calculates in memory. That's fine at 28k rows and keeps a single engine, but it wouldn't scale to a much bigger event; I'd move to SQL views.
- **The health rule is too simple.** It only looks at cost per registration, and that's unfair to slow-burn channels early in the campaign. Replay to 10 March and College Partnerships shows "Stop" at ₹137 per registration, yet it finished as one of the cheapest at ₹81 per visitor, because group bookings come in late. A better version would compare each channel with its own 2025 curve at the same point in time. This was the most interesting thing I learned building it.
- **The projection is a straight line** and misses the late surge you can see in 2025.
- **Attribution is single-touch**, following the dataset. People do touch several campaigns, but I didn't model multi-touch credit.
- **Gemini model names change.** `gemini-2.5-flash` was closed to new users while I was deploying, which is why the model is a setting.


## Tools used

Next.js 16, React 19, Recharts, supabase-js, Google's @google/genai SDK and TypeScript. Hosting is Supabase (free tier), Vercel (Hobby) and Google AI Studio (free tier).
