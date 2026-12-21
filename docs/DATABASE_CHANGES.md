# HealNari — Database Changes (`docs/DATABASE_CHANGES.md`)

## Pending Migration to Apply in Supabase
- **`supabase/migrations/0091_structured_rx_and_lifestyle_plans.sql`** (backward-compatible, non-destructive):
  - Extends `public.prescriptions` with nullable structured columns: `generic_name`, `brand_name`, `category`, `start_date`, `end_date`, `line_status`, `warning_signs`, `follow_up_date`, `follow_up_reason`.
  - Creates **`public.clinical_assessments`** (structured complaints, symptoms, exam, multi-diagnosis JSONB).
  - Creates **`public.prescription_investigations`** (lab/diagnostic/imaging orders linked by `prescription_group_id`).
  - Creates **`public.lifestyle_plans`** (independent nutrition, activity, sleep, stress JSONB plans + lifecycle status).
  - Creates **`public.wellness_goals`** & **`public.wellness_goal_logs`** (`UNIQUE (goal_id, log_date)`).
  - Enables **Row-Level Security (RLS)** on all 5 new tables with patient/doctor ownership policies.
- **`supabase/migrations/0092_secure_doctor_account_activation.sql`** (non-destructive): replaces the doctor welcome email template's temporary-password field with a one-time password setup link for newly provisioned accounts.

## Rollback Strategy
- `0091` is additive; rolling back requires reverting its callers and retaining clinical history. Do not drop its tables after real records exist.
- `0092` only updates an email template; rollback can restore the previous template content, but the previous template must not be used because it includes password text.

## Existing Tables Fixed in Queries
- `newsletter_subscribers` (replaced invalid `leads_newsletter` reference in `analytics.service.ts`).
- `doctor_reviews` aggregated for real public doctor ratings instead of hardcoded `4.9 / 128`.
- `leave_requests` filtered by `.is('staff_id', null)` for doctor scheduling.
