# HealNari — Business Logic (`docs/BUSINESS_LOGIC.md`)

## 1. Marketplace Commission & Payout Rules
- **Initial Model:** Zero onboarding fee, zero mandatory SaaS fee for marketplace doctors.
- **Default Commission:** Resolved on the backend via `CommissionCalculator.resolveCommissionRate()` (per-doctor `profiles.commission_rate` overrides global rate; `null`/`undefined`/`''` falls back to `GLOBAL_COMMISSION_RATE`, never `0%`).
- **Example (₹1,000 consultation at 10%):** Gross GMV = `₹1,000`, Platform Commission = `₹100`, Doctor Share = `₹900` (before applicable taxes/TDS/adjustments).
- **Available Balance:** Excludes offline manual cash charges (`.not('cf_order_id', 'is', null)`), rejected/failed/cancelled payouts.
- **Payout Idempotency:** Repeated requests within the idempotency window return the existing payout instead of creating duplicates or failing balance checks.

## 2. Appointment & Slot Rules
- Approved staff leave (`leave_requests.staff_id IS NOT NULL`) does **not** block doctor bookings or slot generation (`.is('staff_id', null)`).
- Doctor schedule slot counts respect each day's configured `slotDurationMinutes` (no hardcoded 30-min assumption).
- Only the backend marks appointments confirmed/paid after verified payment events (client-side status promotion calls removed).
- Only doctors with `kyc_verified = true` and `status = 'Active'` are discoverable, have slots exposed, or may receive a new appointment. Existing appointments are preserved when a doctor is suspended; admin decides their disposition.
- Patients may cancel or reschedule at least 8 hours before the appointment. A paid cancellation creates a `Refund Pending` payment and an admin-reviewed refund request; the appointment action itself does not claim that money has been returned.
- `No Show` is not refundable under the current policy. Any exception requires an explicit admin decision and a separately recorded refund.

## 3. Prescription Lifecycle (Document 1 — Clinical)
- States: `Draft` → `Finalized` → `Superseded` (via Amend) or `Cancelled`.
- **Signing:** Server computes SHA-256 over `(groupId, doctorId, patientId, signedAt, medicines)` — client hashes are never trusted.
- **Immutability:** `Finalized` and `Superseded` prescriptions cannot be deleted. Amendments mark prior rows `Superseded` and create `version + 1`.
- **Refills:** Approving a refill decrements `refills_left` when remaining > 0; otherwise explicitly increments `refills_authorized`.
- **Verification:** `GET /api/records/prescriptions/:groupId/verify?hash=...` returns authenticity metadata with masked patient initials only (zero PHI).

## 4. Lifestyle & Wellness Plan Lifecycle (Document 2 — Independent)
- States: `draft` → `active` (published) → `completed` / `superseded` / `cancelled`.
- Stored independently in `lifestyle_plans`, `wellness_goals`, and `wellness_goal_logs` — linked to `patient_id` and `appointment_id` without polluting medical Rx rows.
- Drafts are editable in place; active plans are immutable in place (create a new version to update).
- Only the assigned patient can log goal completion (`UNIQUE (goal_id, log_date)`).

## 5. Financial Policy Boundary

- Backend records commission, provider payable amounts, refunds and payout state from authoritative payment/ledger data.
- Tax/TDS and payment-gateway fee allocation are not inferred by the application. They remain outside the payout calculation until an approved finance policy defines jurisdiction, payer, rounding, and ledger treatment.
