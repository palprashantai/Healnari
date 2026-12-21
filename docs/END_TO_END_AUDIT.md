# HealNari End-to-End Product and Dependency Audit

**Audit date:** 2026-12-21  
**Scope:** Repository source under `src/`, `vision/src/`, and `supabase/`.  
**Evidence boundary:** This audit verifies source structure and code paths only. It does not assert that deployed migrations, secrets, gateway configuration, cron schedules, email delivery, or production behavior match this checkout. The working tree contains extensive pre-existing modifications; no such changes were reverted or overwritten.

## System map

```mermaid
flowchart LR
  subgraph Portals[React / Vite client]
    Patient[Patient portal]
    Doctor[Doctor portal]
    Admin[Admin portal]
    Public[Public pages and booking]
    Shared[AuthContext, ClinicDataContext, apiClient, NotificationsContext]
  end
  subgraph API[NestJS API]
    Auth[Auth and profiles]
    Appt[Appointments and doctors]
    Billing[Cashfree, ledger, refunds, payouts]
    Clinical[Records, prescriptions, lifestyle plans]
    Tele[Telemedicine and call signaling]
    AdminAPI[Admin operations and audit]
    Events[Notifications, email, push, scheduled jobs]
  end
  DB[(Supabase Auth, PostgreSQL, Storage)]
  CF[Cashfree]
  RTC[WebRTC / configured ICE service]
  Patient --> Shared
  Doctor --> Shared
  Admin --> Shared
  Public --> Shared
  Shared --> Auth
  Shared --> Appt
  Shared --> Billing
  Shared --> Clinical
  Shared --> Tele
  Shared --> AdminAPI
  Auth --> DB
  Appt --> DB
  Billing --> DB
  Billing <--> CF
  Clinical --> DB
  Tele --> DB
  Tele <--> RTC
  AdminAPI --> DB
  Events --> DB
```

## Ownership and shared contracts

| Domain | Authoritative owner observed in source | Shared record / relationship | Client surfaces |
|---|---|---|---|
| Identity and roles | Nest auth backed by Supabase Auth and `profiles` | Auth user ID equals profile ID; `role`, status and profile fields | All portals through `AuthContext` |
| Doctor verification and discoverability | Admin API / doctor service | `profiles` verification and active status | Admin verification, public discovery, doctor profile |
| Availability | Doctor schedule service | Doctor schedule/exceptions and appointment conflict checks | Doctor Schedule; patient discovery/booking |
| Appointment | Appointment service | Patient ID, doctor ID, scheduled time, status, payment linkage | Patient, doctor, admin and telemedicine queue |
| Payment / commission / refund / payout | Billing service, Cashfree server verification | Payment to appointment; commission snapshot/ledger; refund and payout records | Patient billing; doctor billing; admin revenue and ledger |
| Clinical records | Records service | Patient, author doctor, appointment/group IDs; separate prescription and lifestyle plan entities | Patient records/prescriptions/lifestyle; doctor clinical UI; permitted admin views |
| Notifications | Backend notification service and event callers | Notification history associated with recipients; push/email delivery | Shared notification context and portal feeds |
| Static wellness tracking | Mixed: patient API for some trackers; browser storage remains in some screens | API logs where wired; localStorage for remaining trackers | Patient tracking/fertility/lifestyle |

The frontend uses `src/lib/apiClient.js` as a shared fetch wrapper and response-envelope unwrapping layer. Portal state is coordinated through `AuthContext`, `ClinicDataContext`, and `NotificationsContext`; pages also make direct `apiFetch` calls. Consequently, API client use is centralized, but not all query/mutation lifecycle and cache invalidation is centralized.

## Action-to-record workflow map

| Feature / initiator | API path (representative) | Authoritative records changed | Other affected surfaces / events | Failure and final-state evidence |
|---|---|---|---|---|
| Patient registers/logs in | `POST /auth/register`, `/auth/login`; `GET/PUT /auth/me` | Supabase Auth identity, `profiles`, patient record creation per schema/service | Patient portal; profile data used by all portals | API error is surfaced to caller; verify via authenticated `/auth/me` and profile row. Actual external auth configuration is deployment-dependent. |
| Doctor applies / submits credentials | `POST /leads/...` or provider application APIs; doctor KYC routes | Application/lead and profile/KYC fields | Admin verification queue; email/notification where called | Errors returned by API; verify application status in admin list and doctor profile. Public application to activation path should be checked against deployed policy. |
| Admin verifies / suspends doctor | `PUT /admin/verifications/:id`, `PUT /admin/users/:id/status` | Profile verification/status and audit record where interceptor/service writes | Public search, booking eligibility, doctor dashboard | Admin endpoint authorization and response are source-defined; verify updated doctor search and booking eligibility. Existing appointments’ suspension policy requires explicit operational decision. |
| Patient searches and selects a doctor | `GET /doctors/search`, `GET /doctors/:id/slots` | Read-only profile, schedule, reviews, exceptions | Patient discovery and booking modal | Search/slot errors should be shown by page; verify returned doctor eligibility and slot list against schedule rows. |
| Patient requests an appointment | `POST /appointments` | Appointment row, with backend availability/conflict and status rules | Doctor appointment list, admin monitoring, patient dashboard; notifications depending on service path | API rejects invalid/conflicting request; final evidence is same appointment ID/status in all three list endpoints. Payment-required vs request/instant paths vary and need staging coverage. |
| Patient pays | Billing order endpoint, Cashfree checkout, `POST /billing/webhook/cashfree` | Payment, appointment payment/status, commission snapshot/ledger as applicable | Patient billing, doctor earnings, admin revenue; payment notifications/invoice | Webhook raw-body HMAC and server-side verification are implemented in source. Verify gateway order/payment IDs, internal payment, appointment status and ledger; live delivery is not established by source. |
| Patient cancels / requests refund; admin processes | Appointment status/reschedule APIs; `PUT /admin/refunds/:id/process` | Appointment history/status, refund request and gateway refund/payment status | Patient/doctor/admin appointment and billing views; slot eligibility; notifications | Gateway/API failure should leave pending/error state; verify appointment and refund separately. Exact cancellation/refund policy is not fully documented as a single policy in audited docs. |
| Doctor manages schedule | `PUT /doctors/me/schedule`, exceptions endpoints | Schedule and exception records | Slot endpoint and patient discovery | API errors returned; verify subsequent slot query. Concurrency depends on DB constraint and migration actually being present. |
| Patient and doctor join consultation | `/telemedicine/:appointmentId/session`, heartbeat, Socket.IO CallGateway | Session/heartbeat, appointment and consultation notes/status | Both portals, queue; notifications as configured | Authenticated room checks exist in source; final evidence is session state and appointment completion. External ICE/media connectivity requires two-peer staging verification. |
| Doctor writes notes / prescription | `/telemedicine/:appointmentId/notes`, `/records/prescriptions...` | Clinical note and prescription group/version rows | Patient prescription list/PDF; permitted admin patient view | Source includes finalized signature hash and amendment rules in current audit docs; verify stored version, hash and generated PDF match. |
| Doctor publishes lifestyle plan | `/lifestyle-plans` and `/lifestyle-plans/:id/publish` | Lifestyle plan, goals/logs | Patient lifestyle view; notification on publish | Service checks authorization and lifecycle in unit tests/docs; schema migration 0091 must exist in target DB. Verify patient-visible active version and notification record. |
| Doctor requests payout / admin completes payout | Billing payout endpoints; admin payout process and reconciliation | Ledger, payout and commission records | Doctor earnings and admin ledger/revenue | Backend balance/idempotency rules in source; verify reconciliation and status across endpoints. Bank settlement itself is external and not proven by local tests. |
| Admin edits platform settings/content | `/admin/*` settings, CMS, specialties, commission and AI controls | Settings/CMS/catalog/audit rows | Public landing, discovery, billing calculation or AI entitlements | API response and admin audit feed; verify consumer screen reads changed data. Some admin UI sections use fallback/catch behavior, so inspect persisted state after mutation. |

## API and module dependency inventory

| API module | Main responsibility | Depends on / integrates with |
|---|---|---|
| Auth | Register, login, refresh, logout, profile, avatar, password recovery | Supabase Auth, profiles, API client token store |
| Patients | Self-service profile-linked logs, fertility, favorites, care connections, waitlist | Supabase patient/profile tables, notifications |
| Doctors | Public discovery, profile, schedules, KYC, reviews | Profiles, schedules/exceptions, appointments, admin verification |
| Appointments | Booking, status, reschedule, queue, consult brief | Doctors/schedules, billing status, notifications, records/telemedicine |
| Billing | Charges, Cashfree orders/webhooks, refunds, commission, payouts, reconciliation | Cashfree, payments, appointments, commission config/history, FX, email/notifications |
| Records | Patient documents, labs, notes, prescriptions, catalog, vaccinations, lifestyle plans | Supabase DB/storage, patient-doctor relationship checks, notifications, PDF generation |
| Telemedicine | Session, notes/drafts, queue/history and socket call signaling | Appointment authorization, Supabase, WebRTC/ICE configuration |
| Admin | KYC, users, appointments, refunds, payouts, ledgers, reports, CMS, settings, audit | Most operational tables and billing/communications services |
| Notifications / communications | In-app, email, push and broadcasts | Notification tables, templates, push subscriptions, external SMTP/web-push |
| AI | Chat, clinical assistance, entitlements, usage, subscriptions, admin controls | External model providers, AI monetization tables, Cashfree, clinical context |
| Scheduler | Reminders, reconciliation/maintenance and cron controls | Appointments, billing, records, notifications, cron lock/log tables |

All modules are registered in `vision/src/app.module.ts`; global throttling, Supabase auth guard, strict DTO validation, exception filter and audit interceptor are configured in the Nest bootstrap/module. Endpoint-specific `@Public()` and role checks still determine the effective access policy and need route-by-route staging verification.

## Data relationship map

```mermaid
erDiagram
  AUTH_USER ||--|| PROFILE : identifies
  PROFILE ||--o| PATIENT_RECORD : has
  PROFILE ||--o{ APPOINTMENT : patient_or_doctor
  APPOINTMENT ||--o{ PAYMENT : funded_by
  APPOINTMENT ||--o{ CLINICAL_NOTE : documents
  APPOINTMENT ||--o{ PRESCRIPTION : results_in
  APPOINTMENT ||--o{ LIFESTYLE_PLAN : may_result_in
  PRESCRIPTION ||--o{ COMMISSION_LEDGER : accrues
  PAYMENT ||--o{ REFUND : may_have
  PROFILE ||--o{ PAYOUT : receives
  LIFESTYLE_PLAN ||--o{ WELLNESS_GOAL : contains
  WELLNESS_GOAL ||--o{ WELLNESS_GOAL_LOG : tracks
  PROFILE ||--o{ NOTIFICATION : receives
```

This is a logical map, not a claim that every FK is present in the currently deployed database. The migration sequence is the source-controlled schema history; the remote project's applied migration set was not inspected.

## Cross-portal consistency checks

| Event | Patient | Doctor | Admin | Required comparison |
|---|---|---|---|---|
| Booking/payment confirmation | Appointment and paid state | Same appointment and payment eligibility | Same appointment/payment | Same IDs, doctor/patient IDs, scheduled time, amount/currency and canonical status |
| Cancellation/reschedule | Updated time/status and refund state | Updated time/status and slot | Updated time/status and financial state | History preserved; slot reopened only under policy; refund independently reconciled |
| Consultation completion | Completed appointment and records | Completed visit and authored documents | Operational status and permitted record access | Appointment/session IDs and document patient/doctor/appointment linkage |
| Prescription/lifestyle publication | Latest authorized version | Authored version/history | Permitted operational view | Version, status, signed/published time, PDF content and linkage |
| Doctor verification/suspension | Discovery/booking eligibility | Account state | Decision and audit reason | Search and booking use same profile status; existing appointment policy defined |
| Payout | Usually not applicable | Earnings/payout history | Payout and ledger/reconciliation | Gross, commission, payable, currency and payout totals reconcile |

## Confirmed implementation strengths

- One backend is registered for the patient, doctor and admin portals; frontend request wrapper unwraps a shared response envelope and refreshes auth tokens.
- Backend calculates consultation payment and commission values; Cashfree webhook code verifies the raw request body and fetches trusted order status.
- Appointment double-booking protection is represented in both service logic and migrations, including migration 0076. Whether all guards are live depends on deployment migration state.
- The source contains structured audit, PHI access audit, notification, cron lock, FX and financial-ledger migrations/services.
- Clinical prescription and lifestyle plan models are separated in the current migration/source design; lifestyle service unit tests are present in this working tree.
- WebSocket call signaling has authenticated connection and room authorization in the inspected source.

## Audit finding revalidation

The findings in the August 2026 `AUDIT_REPORT.md` were checked against this checkout. These are repository findings only; none proves remote migration state:

| Historical finding | Current source disposition |
|---|---|
| SEC-1 doctor access not scoped to patient relationship | App-layer care relationship checks are present in records service and migration 0025 stores doctor-created patient ownership. Verify each route and deployed RLS in staging. |
| DB-1 corrupted public-leads migration | `0018_public_leads.sql` now contains DDL for both tables and policies. |
| DB-4/DB-5 booking/payment columns absent in production | Source has migrations 0020/0023/0024 and newer constraint migration 0076. Live state cannot be verified here. |
| DB-2/DB-3 timezone/currency missing | Later migrations and shared currency/timezone code exist. Multi-region real-time behavior remains a staging requirement. |
| OPS-1 no business tests | Backend Jest suites exist and passed locally; database race behavior still needs a real DB concurrency test. |
| SEC-2 public Swagger | Swagger is disabled when `NODE_ENV=production`; deployment env must set it correctly. |
| SEC-3 login brute force | Login has a route-specific 5 requests/minute limit in addition to the global guard. |
| SEC-4 plaintext generated doctor passwords | Fixed in this pass: new doctor account emails use a one-time recovery/setup link; migration 0092 updates deployed email template content. |
| FE-1 failed data loads appear empty / FE-3 sequential loads | Loads are parallel; swallowed fallback errors were removed from clinic context so failures reach its error state. |
| SEC-5 avatar type validation | MIME allow-list is present in auth controller. |
| SEC-6 admin audit logging / DB-6 blanket RLS | Admin audit table/service and later restrictive RLS migration 0025 are present. |
| DB-8 shared RAG table RLS disabled | Migration 0028 enables RLS and limits direct table access to admins. |
| DB-9 suspension checked only at login | Auth guard reloads profile and checks suspension per request. Discovery, slot lookup, and booking now all reject non-active doctors. |
| OPS-3 monitoring | Sentry integration exists; production alerting still requires a configured DSN and an exercised alert route. |
| OPS-4 duplicate cron delivery | Distributed lock service and migration-backed lock are present; deployed DB/function availability must be verified. |
| FE-4 AI disclaimer | Fixed in this pass: patient/public chat displays a persistent educational-use disclaimer. |
| SEC-8 browser-readable tokens | Still an accepted architecture risk in this client; moving to secure httpOnly cookies needs a coordinated auth/service-worker design change. |

## Findings and unresolved risks

1. **Production/deployed state is unverified.** Migration files through 0091 exist in source, but there is no local evidence of which migrations are applied remotely. Do not label the application production-ready based on source alone.
2. **End-to-end completion is unproven.** Existing test report records backend unit/build checks, not browser journeys across all portals, Cashfree sandbox, deployed DB/RLS, notifications, or live WebRTC.
3. **Policy gaps need one canonical decision.** Cancellation/reschedule windows, refund amount/timing, no-show treatment, payout settlement timing, taxes/gateway fee allocation, and suspension handling for existing appointments must be stated by the product/business owner before implementation is considered complete.
4. **Client state remains mixed.** Some patient health tracking is API-backed and some wellness preferences/logs remain local browser state, so cross-device and cross-portal consistency is not universal.
5. **Mutation/refetch behavior is mixed.** Pages combine shared context actions with direct `apiFetch`; verify each mutation invalidates/refetches all dependent queries and avoid swallowed errors in fallback paths.
6. **Slot correctness depends on deployed constraints.** Client slot availability is advisory; final booking must be serialized by DB uniqueness/transaction logic in the deployed schema. A source migration cannot prove this invariant is active remotely.
7. **Date/time and currency require deployment-specific validation.** Migrations and utilities support timezone/currency fields, but check actual values and display/settlement behavior for every enabled country and provider.
8. **Notification delivery is not equivalent to event creation.** Email and push require external configuration and retry/monitoring evidence. In-app records and external delivery must be checked separately.
9. **Auth token storage is browser-accessible.** Access/refresh tokens are stored in localStorage with an IndexedDB mirror for service-worker actions. This is a known security tradeoff and remains an XSS-sensitive surface.
10. **Admin UI is broad; auth must be checked endpoint by endpoint.** Global authentication is present, while role/ownership rules are service/route-specific. The presence of admin screens is not evidence of correct authorization.

## Verification plan and current evidence

Local verification run on 2026-12-21:

- Frontend `npm.cmd run build` — **PASS**; Vite/PWA build and 28 static prerender pages completed. Vite emitted chunking warnings for modules with mixed static/dynamic imports (`tokenStore.js`, `analytics.js`).
- Backend `npm.cmd run build` — **PASS**.
- Backend `npm.cmd test -- --runInBand --no-color` — **PASS**, 14 suites passed, 1 suite skipped; 80 tests passed, 1 skipped. Includes regression checks preventing suspended doctor slot discovery and booking.
- First attempts with PowerShell `npm` failed because the system execution policy blocks `npm.ps1`; invoking `npm.cmd` completed the same checks.

These checks validate compilation and unit-level behavior only. They do not establish the browser user journeys, live Supabase migration/RLS, Cashfree sandbox, two-peer WebRTC, or external notification delivery.

For staging sign-off, execute each of the seven scenarios in the product request through real APIs and inspect database rows: successful consultation, payment failure, duplicate webhook, cancellation/refund, doctor suspension, prescription amendment, and concurrent slot booking. Capture request IDs, canonical record IDs/statuses, notification records and resulting portal views. Do not use production data for these tests.

## Production readiness gate

- Confirm deployed commit and applied migration versions; apply additive migrations through the approved staging-first/backup/rollback process.
- Confirm RLS and API role/ownership tests against the deployed schema.
- Run browser E2E across patient, doctor and admin identities and compare authoritative records by ID.
- Complete Cashfree sandbox success/failure/duplicate/refund/reconciliation tests.
- Verify notification retries, cron locks, monitoring, backups and restore/rollback procedure.
- Obtain policy decisions for refund, cancellation, no-show, payout/tax and suspended-doctor cases; publish canonical status and transition tables.
- Complete clinical, privacy and legal review for patient data access, consent, retention and AI-assisted content.
