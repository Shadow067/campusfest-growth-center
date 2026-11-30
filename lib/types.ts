// Source tables mirror the RISA CampusFest 2025 attendee dataset (column names unchanged).
export type Campaign = {
  campaign_id: string; campaign_name: string; channel: string; target_audience: string; objective: string;
  owner_name: string; owner_id: string; created_at: string; planned_start_at: string; planned_end_at: string;
};
export type DailyMarketing = {
  activity_id: string; campaign_id: string; campaign_name: string; owner_name: string; owner_id: string;
  activity_date: string; impressions: number; clicks: number; reported_reach: number; landing_page_sessions: number;
  registration_starts: number; marketing_spend_inr: number; platform: string;
};
export type Person = {
  person_id: string; person_name: string; person_type: string; first_seen_at: string; first_touch_source: string;
  first_campaign_id: string | null; first_campaign_name: string | null; owner_name: string | null; owner_id: string | null;
};
export type Interaction = {
  interaction_id: string; person_id: string; person_name: string; campaign_id: string | null; campaign_name: string | null;
  owner_name: string | null; owner_id: string | null; occurred_at: string; event_type: string; detail: string | null;
};
export type Registration = {
  registration_id: string; person_id: string; person_name: string; campaign_id: string | null; campaign_name: string | null;
  owner_name: string | null; owner_id: string | null; registered_at: string;
};
export type RegistrationHistory = {
  history_id: string; registration_id: string; person_id: string; person_name: string; campaign_id: string | null;
  campaign_name: string | null; owner_name: string | null; owner_id: string | null; effective_at: string; status: string;
};
export type Checkin = {
  event_id: string; person_id: string; person_name: string; registration_id: string | null; campaign_id: string | null;
  campaign_name: string | null; owner_name: string | null; owner_id: string | null; occurred_at: string;
  result: string; verification: string; source: string;
};
export type Target = {
  target_version: string; effective_at: string; identified_external_people_goal: number; registration_goal: number;
  unique_external_visitors_goal: number; marketing_budget_inr: number;
};
export type EventInfo = {
  event_name: string; history_start: string; history_end: string; event_starts_at: string; event_ends_at: string;
  timezone: string; currency: string; fictional: boolean;
};

// App-owned tables
export type Task = {
  id: string; title: string; description: string | null; campaign_id: string | null; owner_name: string | null;
  due_date: string | null; status: "todo" | "doing" | "done"; priority: "high" | "medium" | "low";
  source: "manual" | "copilot"; created_at: string; updated_at: string;
};
export type CampaignPlan = {
  campaign_id: string; budget_next_inr: number | null; decision: "scale" | "keep" | "change" | "stop" | "undecided";
  scale_if_cpr_at_most: number | null; stop_if_cpr_above: number | null; notes: string | null; updated_at: string;
};
export type ActivityLog = { id: string; at: string; actor: "user" | "copilot"; action: string; details: Record<string, unknown> };

export type DataSet = {
  event: EventInfo[]; targets: Target[]; campaigns: Campaign[]; daily_marketing: DailyMarketing[]; people: Person[];
  interactions: Interaction[]; registrations: Registration[]; registration_history: RegistrationHistory[]; checkins: Checkin[];
  tasks: Task[]; campaign_plans: CampaignPlan[]; activity_log: ActivityLog[];
};
export type TableName = keyof DataSet;

// Primary key of each table (source tables: the stable source ID).
export const KEYS: Record<TableName, string> = {
  event: "event_name", targets: "target_version", campaigns: "campaign_id", daily_marketing: "activity_id",
  people: "person_id", interactions: "interaction_id", registrations: "registration_id",
  registration_history: "history_id", checkins: "event_id", tasks: "id", campaign_plans: "campaign_id", activity_log: "id",
};
export const SOURCE_TABLES: TableName[] = [
  "event", "targets", "campaigns", "daily_marketing", "people", "interactions", "registrations", "registration_history", "checkins",
];
