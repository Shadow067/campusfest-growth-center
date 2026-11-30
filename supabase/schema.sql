-- CampusFest Growth Center schema. Paste into Supabase SQL editor and run once.
-- Source tables keep the dataset's columns unchanged; _row is a surrogate key so duplicate import rows can be stored as supplied.

create table if not exists event (
  _row bigserial primary key,
  event_name text,
  history_start date,
  history_end date,
  event_starts_at timestamptz,
  event_ends_at timestamptz,
  timezone text,
  currency text,
  fictional boolean
);
create table if not exists targets (
  _row bigserial primary key,
  effective_at timestamptz,
  identified_external_people_goal bigint,
  registration_goal bigint,
  unique_external_visitors_goal bigint,
  marketing_budget_inr bigint,
  target_version text
);
create table if not exists campaigns (
  _row bigserial primary key,
  campaign_name text,
  channel text,
  target_audience text,
  objective text,
  owner_name text,
  created_at timestamptz,
  planned_start_at timestamptz,
  planned_end_at timestamptz,
  campaign_id text,
  owner_id text
);
create table if not exists daily_marketing (
  _row bigserial primary key,
  campaign_name text,
  owner_name text,
  activity_date date,
  impressions bigint,
  clicks bigint,
  reported_reach bigint,
  landing_page_sessions bigint,
  registration_starts bigint,
  marketing_spend_inr bigint,
  platform text,
  activity_id text,
  campaign_id text,
  owner_id text
);
create table if not exists people (
  _row bigserial primary key,
  person_name text,
  person_type text,
  first_seen_at timestamptz,
  first_touch_source text,
  first_campaign_name text,
  owner_name text,
  person_id text,
  first_campaign_id text,
  owner_id text
);
create table if not exists interactions (
  _row bigserial primary key,
  person_name text,
  campaign_name text,
  owner_name text,
  occurred_at timestamptz,
  event_type text,
  detail text,
  interaction_id text,
  person_id text,
  campaign_id text,
  owner_id text
);
create table if not exists registrations (
  _row bigserial primary key,
  person_name text,
  campaign_name text,
  owner_name text,
  registered_at timestamptz,
  registration_id text,
  person_id text,
  campaign_id text,
  owner_id text
);
create table if not exists registration_history (
  _row bigserial primary key,
  person_name text,
  campaign_name text,
  owner_name text,
  effective_at timestamptz,
  status text,
  history_id text,
  registration_id text,
  person_id text,
  campaign_id text,
  owner_id text
);
create table if not exists checkins (
  _row bigserial primary key,
  person_name text,
  campaign_name text,
  owner_name text,
  occurred_at timestamptz,
  result text,
  verification text,
  source text,
  event_id text,
  person_id text,
  registration_id text,
  campaign_id text,
  owner_id text
);
create table if not exists tasks (
  _row bigserial primary key, id text unique not null, title text not null, description text, campaign_id text,
  owner_name text, due_date date, status text not null default 'todo', priority text not null default 'medium',
  source text not null default 'manual', created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists campaign_plans (
  _row bigserial primary key, campaign_id text unique not null, budget_next_inr bigint, decision text not null default 'undecided',
  scale_if_cpr_at_most numeric, stop_if_cpr_above numeric, notes text, updated_at timestamptz not null default now()
);
create table if not exists activity_log (
  _row bigserial primary key, id text unique not null, at timestamptz not null default now(), actor text not null,
  action text not null, details jsonb
);
create index if not exists daily_marketing_activity_id_idx on daily_marketing (activity_id);
create index if not exists people_person_id_idx on people (person_id);
create index if not exists interactions_interaction_id_idx on interactions (interaction_id);
create index if not exists registrations_registration_id_idx on registrations (registration_id);
create index if not exists registration_history_history_id_idx on registration_history (history_id);
create index if not exists checkins_event_id_idx on checkins (event_id);

-- The app talks to Supabase only from its server routes with the service-role key.
-- Row Level Security on, with no policies: the public anon key can read or write nothing.
alter table event enable row level security;
alter table targets enable row level security;
alter table campaigns enable row level security;
alter table daily_marketing enable row level security;
alter table people enable row level security;
alter table interactions enable row level security;
alter table registrations enable row level security;
alter table registration_history enable row level security;
alter table checkins enable row level security;
alter table tasks enable row level security;
alter table campaign_plans enable row level security;
alter table activity_log enable row level security;
