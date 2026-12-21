# HealNari — Database Changes (`docs/DATABASE_CHANGES.md`)

## Pending Migration to Apply in Supabase
- **`supabase/migrations/0091_structured_rx_and_lifestyle_plans.sql`** (backward-compatible, non-destructive):
  - Extends `public.prescriptions` with nullable structured columns: `generic_name`, `brand_name`, `category`, `start_date`, `end_date`, `line_status`, `warning_signs`, `follow_up_date`, `follow_up_reason`.
  - Creates **`public.clinical_assessments`** (structured complaints, symptoms, exam, multi-diagnosis JSONB).
  - Creates **`public.prescription_investigations`** (lab/diagnostic/imaging orders linked by `prescription_group_id`).
  - Creates **`public.lifestyle_plans`** (independent nutrition, activity, sleep, stress JSONB plans + lifecycle status).
  - Creates **`public.wellness_goals`** & **`public.wellness_goal_logs`** (`UNIQUE (goal_id, log_date)`).
  - Enables **Row-Level Security (RLS)** on all 5 new tables with patient/doctor ownership policies.

## Rollback Strategy
- All new tables are additive and unused by legacy records; rolling back requires only reverting frontend/backend callers — zero data loss to existing `prescriptions` or `appointments`.

## Existing Tables Fixed in Queries
- `newsletter_subscribers` (replaced invalid `leads_newsletter` reference in `analytics.service.ts`).
- `doctor_reviews` aggregated for real public doctor ratings instead of hardcoded `4.9 / 128`.
- `leave_requests` filtered by `.is('staff_id', null)` for doctor scheduling.
