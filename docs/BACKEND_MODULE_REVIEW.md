# HealNari backend module review

Review date: 2026-12-21

This is a source and automated-test review. No live gateway, email, push, Supabase staging, or production workflow was exercised. Financial and clinical changes require migrations 0093 and 0094 to be applied before deployment.

## Findings fixed in this review

| Module | Finding | Change |
|---|---|---|
| Appointments | Role validation still admitted unsupported transitions such as patient `HOLD`/`NO_SHOW`, and doctors could mark an appointment complete without an active consultation. | Added explicit role and predecessor transition maps. Completion now requires `In Progress`; cancellation and no-show remain terminal. Kept established role-specific error messages. |
| Appointments queue | `callNext` completed the active appointment before claiming the next waiting row. A stale concurrent request could end a consultation and then fail to call the next patient. | Claims the waiting row first with a status guard; only after success does it close the previous in-progress row. Close failures are surfaced and logged. This remains a multi-statement operation; full transactional atomicity should be moved into a database RPC before relying on strict single-active-call guarantees at high concurrency. |
| Billing | Database read failures could produce incomplete payout balances; currency conversion failure fell back to the original numeric amount in the wrong currency. | Balance and earnings reads now fail closed. FX conversion failures are errors instead of silently misvalued ledger amounts. Processing payout checks and duplicate handling are hardened; migration 0094 adds one processing payout per doctor. |
| Clinical records / telemedicine | Clinical notes were not consistently tied to the appointment, and some session/draft reads and writes could return empty or fabricated-looking success results after PostgREST errors. | Notes carry appointment linkage and reads filter to that appointment; persistence errors surface. Migration 0093 adds the nullable FK and index. |
| Patient records | Doctor chart assembly and doctor-patient listing could hide database errors as partial or empty data. Relationship checks also treated query failures as no relationship. | Relevant query errors now fail closed rather than returning an incomplete chart or false empty list. |
| AI credits | Balance changes were computed from a read then upserted, with ledger insertion as a separate best-effort write and an in-memory fallback. Concurrent usage could overspend or desynchronize the ledger. | Grants and consumption now call one atomic database function that updates the balance and appends the ledger entry in the same transaction. Database failures surface instead of reporting a fabricated balance. Migration 0095 provides the function. |
| Doctor-created patients | Missing email generated a fake `.local` account with a random password the patient could never use. | Email is required; the service generates a one-time password setup link and sends a dedicated setup email. Setup-delivery failure is reported and logged; the account remains recoverable through password reset. |

## Module coverage and remaining review risks

| Module | Scope reviewed | Result / remaining work |
|---|---|---|
| `appointments` | Creation eligibility, cancellation policy, status transition paths, queue advancement, check-in and payment gates | Fixed items above. Concurrent booking and queue guarantees still depend on database constraints/RPC behavior; verify these with concurrent staging API calls. |
| `billing` | Payment/payout reads and payout reservation logic | Fixed items above. Gateway reconciliation and refund behavior need Cashfree sandbox webhook/retry tests; no live credentials were used. |
| `records` | Prescription and clinical-note authorization/linkage paths | Appointment-linked note changes included. PDF rendering parity, signed history, storage authorization, and amendment workflows need dedicated artifact/API tests. |
| `telemedicine` | Queue/history, appointment access, clinical notes, drafts, session status | Fixed error handling and note linkage. Heartbeat elapsed time still comes from client telemetry; it must not be treated as authoritative billable duration. |
| `patients` | Chart assembly, doctor relationship check, patient list, doctor-created accounts | Fixed fail-open reads. Email is now required for doctor-created accounts and a one-time setup link is sent. Delivery failures are reported; incomplete account cleanup and retry UX still need staging verification. |
| `doctors` | Public search/slot eligibility and KYC/active checks | Unverified/inactive profiles are blocked from slot discovery. Verify direct booking API and admin suspension behavior against a staging database. |
| `admin` | Verification, financial operations, appointment/refund handlers, cron controls | Existing service paths inspected; no broad behavior changes made in this pass. Audit log completeness and refund idempotency require gateway-backed tests. |
| `notifications` / `push-subscriptions` | In-app persistence, user scoping, preference handling, web push | Delivery is currently best-effort and notification creation catches errors, returning `null`; without a durable outbox this can silently lose notifications. Add outbox/retry and alerting before claiming reliable delivery. |
| `communications` | Doctor-scoped patient audiences and broadcast delivery | Explicit recipients are scoped to the doctor's care relationships. **Scheduled broadcasts are stored as `Scheduled` but no worker processes them; scheduling is currently broken.** Immediate multi-channel delivery is best-effort and partial failures can occur. |
| `ai` | Credit account/ledger implementation | Fixed with migration 0095. Subscription lifecycle integration still needs webhook retry/idempotency tests and all credit mutations should be confirmed to route through the atomic ledger service. |
| `leads` | Patient consultation requests and provider applications | Request conversion and provider approval paths inspected. Verify setup-email delivery retries and duplicate conversion behavior in staging. |
| `staff` | Doctor ownership, staff CRUD, leave operations | Database errors now surface instead of returning empty success; leave date ranges are validated. Overlapping leave integrity still needs DB constraint or transactional test coverage. |
| `admin analytics`, cron/scheduler, FX, email, auth/core | Aggregations, jobs, currency helpers, shared auth/service boundaries | Cron locking and several reconciliation jobs have unit coverage. Full scheduled-job and external-provider behavior remains environment-dependent. |

## Policies retained

- Patient cancellation/rescheduling keeps the existing eight-hour cutoff; paid cancellations go to admin refund review.
- No-shows remain non-refundable.
- Doctor suspension prevents new bookings and leaves existing appointments unchanged until an admin action.
- Tax and gateway-fee allocation stay outside the application pending finance policy.

## Deployment and verification notes

1. Apply migrations `0093_clinical_notes_appointment_link.sql`, `0094_one_processing_payout_per_doctor.sql`, `0095_atomic_ai_credit_ledger.sql`, and `0096_appointment_soft_delete_booking_constraint.sql` through the normal staging process. Migration 0094 intentionally fails if multiple processing payouts already exist; reconcile those rows before applying it.
2. Run the backend build and Jest suite after the latest changes.
3. Exercise payment success/failure, duplicate webhook, cancellation/refund, payout race, doctor suspension, prescription amendment, and same-slot concurrent booking against staging APIs and inspect database state.
4. Add durable notification delivery/outbox monitoring and scheduled broadcast processing before production sign-off.

