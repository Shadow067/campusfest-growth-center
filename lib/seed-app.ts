import type { CampaignPlan, Task } from "./types";

// Starting plan for the next edition, taken from the strategy deck (slides 1–3).
// These are decisions/assumptions, not source data: every field is editable in the app.
const NOW = "2026-11-30T09:00:00+05:30";
export const DEFAULT_PLANS: CampaignPlan[] = [
  { campaign_id: "C05", budget_next_inr: 69000, decision: "scale", scale_if_cpr_at_most: 55, stop_if_cpr_above: 100, notes: "Cheapest channel in 2025 (₹69 per visitor). Bet #3.", updated_at: NOW },
  { campaign_id: "C04", budget_next_inr: 79000, decision: "scale", scale_if_cpr_at_most: 69, stop_if_cpr_above: 120, notes: "Best show rate in 2025 (86%). Bet #4.", updated_at: NOW },
  { campaign_id: "C06", budget_next_inr: 27000, decision: "keep", scale_if_cpr_at_most: 81, stop_if_cpr_above: 120, notes: "Bet #5.", updated_at: NOW },
  { campaign_id: "C01", budget_next_inr: 62000, decision: "keep", scale_if_cpr_at_most: 81, stop_if_cpr_above: 120, notes: "Bet #5.", updated_at: NOW },
  { campaign_id: "C07", budget_next_inr: 28000, decision: "keep", scale_if_cpr_at_most: 81, stop_if_cpr_above: 120, notes: "Bet #5. Watch opt-outs.", updated_at: NOW },
  { campaign_id: "C02", budget_next_inr: 60000, decision: "change", scale_if_cpr_at_most: 100, stop_if_cpr_above: 170, notes: "Cut to test budget: 50% show rate in 2025. Pair with show-rate fix (bet #1).", updated_at: NOW },
  { campaign_id: "C03", budget_next_inr: 35000, decision: "change", scale_if_cpr_at_most: 100, stop_if_cpr_above: 170, notes: "Cut to test budget: ₹337 per visitor in 2025.", updated_at: NOW },
];

export const DEFAULT_TASKS: Task[] = [
  { id: "T-001", title: "Set up A/B test: free sign-up vs ₹99 food-credit pass", description: "Bet #1. Split the sign-up page for paid-social and creator traffic; track keep-rate (break-even 77%).", campaign_id: "C02", owner_name: "Arjun Verma", due_date: "2025-02-22", status: "todo", priority: "high", source: "manual", created_at: NOW, updated_at: NOW },
  { id: "T-002", title: "Launch referral reward tiers", description: "Bet #3. Unique code per referrer; weekly ₹ per registration report.", campaign_id: "C05", owner_name: "Dev Malhotra", due_date: "2025-02-15", status: "doing", priority: "high", source: "manual", created_at: NOW, updated_at: NOW },
  { id: "T-003", title: "Sign group-booking MoUs with 10 college clubs", description: "Bet #4. One group lead per college confirms attendance a week out.", campaign_id: "C04", owner_name: "Meera Iyer", due_date: "2025-03-01", status: "todo", priority: "high", source: "manual", created_at: NOW, updated_at: NOW },
  { id: "T-004", title: "Nurture sequence for interested-but-unregistered people", description: "Bet #2. Stop if opt-outs exceed 16%.", campaign_id: "C07", owner_name: "Nisha Rao", due_date: "2025-03-08", status: "todo", priority: "medium", source: "manual", created_at: NOW, updated_at: NOW },
  { id: "T-005", title: "Weekly review of scale/change/stop rules", description: "Check every campaign's health badge and log decisions.", campaign_id: null, owner_name: "Meera Iyer", due_date: "2025-03-15", status: "todo", priority: "medium", source: "manual", created_at: NOW, updated_at: NOW },
];
