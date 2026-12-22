# HealNari Product Feature Audit

**Reviewed:** 2026-12-21  
**Scope inspected:** React routes and portal pages under `src/`, Nest modules/controllers/services under `vision/src/`, migration history under `supabase/migrations/`, and the existing architecture, business logic, payment and test reports. The current checkout contains migrations `0001` through `0096`.

## Evidence and classification

This is a source audit, not a production certification. A page and API being present does not prove a complete end-to-end journey. **Working** is reserved for behavior with code and relevant local evidence; **Needs improvement** means useful implementation exists but UX or coverage is incomplete; **Partially implemented** means a visible path has missing workflow/state; **Broken** means a demonstrated failure; **Missing** means no implementation found in inspected routes/modules. External configuration, deployed database state, live provider behavior, and browser role journeys remain unverified unless specifically stated.

## Product map

```mermaid
flowchart LR
  Public[Public site / SEO / lead capture] --> Shared[Auth, API client, notifications]
  Patient[Patient portal] --> Shared
  Doctor[Doctor portal] --> Shared
  Admin[Admin control centre] --> Shared
  Shared --> API[NestJS API modules]
  API --> DB[(Supabase Auth, PostgreSQL, Storage)]
  API --> Cashfree[Cashfree payments]
  API --> Mail[Email / Web Push]
  API --> RTC[WebRTC signaling / ICE]
  API --> AI[Configured AI providers]
```

Core backend domains found: auth, patients, doctors, appointments, billing, records, telemedicine, admin, AI, staff, leads, notifications, push subscriptions, communications, scheduler, commission and FX. The frontend has patient, doctor, admin and public route groups. Data authority is mostly backend/Supabase; some patient wellness and preference features remain browser-local.

## Patient feature inventory

| Feature | Problem solved and user journey | Classification | Evidence / gap / value |
|---|---|---|---|
| Registration, login, profile, password recovery | Patient creates and maintains an account | Needs improvement | Auth routes and profile APIs exist. Browser-accessible token storage is an XSS-sensitive design; consent, account deletion and recovery UX need a privacy review. |
| Doctor discovery, specialty, profiles, fees, slots, reviews | Find and compare eligible clinicians | Needs improvement | Search, public profiles, reviews, schedule and slot APIs exist. Verify search/filter behavior and exact fee/slot parity against the deployed backend. |
| Booking, payment, appointments, reschedule/cancel | Arrange and manage care | Partially implemented | Appointment and billing APIs cover the path; staging must prove the complete cashfree/webhook/refund lifecycle and portal parity. Current agreed policy: 8-hour patient reschedule cutoff; paid cancellation goes to admin refund review; no-show is not refundable. |
| Video consultation and consultation history | Receive remote care | Partially implemented | Session endpoints, signaling and browser UI exist. Two-user connectivity, device recovery, failed-call recovery, and production ICE configuration require staging. |
| Prescriptions and refills | Access clinician-issued medication instructions | Needs improvement | Prescription API, lifecycle, PDFs and patient page exist. Sharing is explicitly a “coming soon” toast; verify PDF/record version parity and clinical authorization through staging. |
| Lifestyle plans and goal logging | Follow a clinician-authored wellness plan | Needs improvement | Separate plan, goal, log and publication endpoints exist. Static audit confirms browser view and backend service; verify document history, deletion behavior and notifications in the complete journey. |
| Medical records, lab reports, vaccination, emergency contacts | Keep relevant health information available | Needs improvement | Records APIs and patient screens exist. Patient document upload, preview, and download now use private storage and short-lived access-checked URLs. Insurance has no backend model; the dead entry action was removed. Legacy metadata-only rows are marked unavailable. |
| Cycle, fertility, symptom and wellness tracking | Track women's health patterns | Partially implemented | Patient APIs support cycle/fertility/vitals/lifestyle records, while dashboard modules also persist multiple trackers in `localStorage`. Cross-device persistence and retention are inconsistent. |
| Family/caregiver access | Support care with patient permission | Partially implemented | Family page and care-connection API exist. Permission granularity, revocation propagation and end-to-end delegated access require explicit tests. |
| Notifications and reminders | Keep patients informed | Partially implemented | In-app, preferences, push and scheduler support exist. Delivery provider configuration/retry evidence is unavailable in source-only audit. |
| AI assistant and AI billing | Help with education and navigation | Needs improvement | Patient/public chat and entitlements exist. Maintain a clear educational boundary, escalation rules and explicit human-clinician review for clinical outputs. |

## Doctor feature inventory

| Feature | Problem solved and user journey | Classification | Evidence / gap / value |
|---|---|---|---|
| Onboarding, credentials, verification | Establish a trusted provider account | Needs improvement | Provider application and admin verification/activation paths exist. Verify credential completeness, expiry and re-verification operationally. |
| Profile, specialty, fees, reviews | Present a bookable clinical profile | Needs improvement | Doctor profile/search/review APIs and public profile are present. Provider-visible preview and consistent patient-facing fee display should be verified. |
| Schedule, exceptions, staff | Manage bookable time and practice staff | Needs improvement | Schedule, exceptions and staff/leave endpoints exist. Race protection depends on deployed migrations and realistic concurrency checks. |
| Appointments, queue, telemedicine | Manage visits and consultations | Partially implemented | Calendar, queue, consultation notes and video interfaces exist. Test each participant's state, call failure recovery and completion transitions through real API data. |
| Patient list and records | Review authorized patient context | Needs improvement | Patient/record APIs and doctor pages exist. Confirm every PHI endpoint enforces care relationship and audit records without revealing data in logs. |
| Prescriptions and lifestyle plans | Provide care documents and follow-up guidance | Needs improvement | Prescription and wellness plan flows are implemented separately. Improve version navigation, amendment clarity, clinician review and patient receipt confirmation. |
| Reports, analytics, earnings and payout | Understand practice and settlement | Partially implemented | Analytics, billing, ledger and payout views/APIs exist. Reconciliation evidence and payout settlement timing remain environment/business-policy dependent. |
| Communications and AI tools | Reduce admin burden and support consultation | Needs improvement | Messaging/broadcast and AI modules exist. Workflow value, reliability, PHI minimization and human confirmation need product-level validation. |

## Admin feature inventory

| Feature | Problem solved | Classification | Evidence / gap / value |
|---|---|---|---|
| Operational dashboard, analytics, reports | Monitor platform activity | Needs improvement | Dashboard, analytics and report surfaces/API exist. Validate every KPI against canonical records and label incomplete/lagged data. |
| Verification and user/doctor management | Control platform access and trust | Needs improvement | Verification, user and doctor management routes exist. Verify role authorization and audit reason requirements on each operation. |
| Appointment and consultation monitoring | Resolve operational incidents | Partially implemented | Appointment administration and consultation views exist. Define support permissions and redaction for clinical records. |
| Payments, refunds, commission, ledgers and payouts | Reconcile platform finances | Needs improvement | Refund, revenue, ledger, reconciliation and payout APIs/pages exist. Taxes/gateway fee allocation remains outside the app pending finance policy. External settlement cannot be proven locally. |
| CMS, landing pages, specialties and templates | Maintain public content and operations | Needs improvement | CMS, landing, specialty, email-template and communication controls exist. Add preview/publish audit trails and prevent accidental broad broadcasts. |
| AI controls, coupons and usage | Control paid AI features | Needs improvement | Admin AI management APIs/pages exist. Guard financial changes with authorization, audit, preview and reconciliation. |
| Audit logs, cron controls, leads | Support governance and growth operations | Needs improvement | Audit log, cron manager, leads/newsletter and consultation request surfaces exist. Verify logs cannot be modified by the audited actor and monitor failed jobs. |

## Connected business journeys

| Journey | Authoritative path | Main proof still needed |
|---|---|---|
| Discovery → booking → payment → consultation | Doctor/schedule APIs → appointment → Cashfree order/webhook → appointment/payment → telemedicine | Browser E2E for success/failure, duplicate webhook, concurrent slot conflict and all-three-portal record equality. |
| Consultation → prescription/lifestyle plan | Authorized appointment → clinician notes → separately versioned prescription or plan → patient access | Validate patient/doctor/appointment linkage, signed PDF content and access-control boundaries against staging rows. |
| Cancellation → refund → payout ledger | Appointment policy → refund request/review → gateway outcome → ledger/reconciliation | Prove failed/pending refund recovery, no-show non-refund and admin action audit. |
| Verification/suspension → eligibility | Admin profile state → discovery/slot/booking checks | Verify existing booked visits remain unchanged until admin action under the agreed policy. |
| Wellness tracking | Patient record APIs plus local browser state | Decide which tracking data is intentionally device-only; persist any user expectation of cross-device access centrally. |

## Product and business gaps

1. **Cross-device tracking inconsistency:** Cycle, fertility and some health data are API-backed, while dashboard medication adherence, pregnancy date/kick counts and several preferences remain device-only. Those widgets now disclose this boundary; central persistence still needs consent and retention rules.
2. **Visible unfinished actions:** Prescription sharing is not exposed as a working action because a privacy-safe sharing contract is not implemented. Insurance details have no backend model; the dead entry action was removed. Document file upload, preview, and download are implemented against private storage, but require staging verification.
3. **Continuity after consultation:** The product has records and follow-up fields, but no demonstrated unified health journey that shows appointment, clinician plan, prescription, follow-up and patient progress together. This is a strong P1 retention opportunity once core E2E checks pass.
4. **Provider operational load:** Structured notes and plans exist, but template reuse, review queue, follow-up worklist and safe patient-history summary quality should be measured before adding automation.
5. **Admin trust and observability:** Broad controls exist; prove each high-impact mutation is authorized, reasoned, audited and reflected in relevant portals. Provide a clear failed-webhook/job/refund recovery queue.
6. **Privacy-first women's health:** Cycle, fertility, symptoms and reproductive health data are sensitive. Local storage is not a substitute for a documented privacy model; consent, export/deletion, notification preview minimization and analytics exclusions should be explicit.
7. **Market claim discipline:** Competitor scale claims are not used here. Source-reported features are summarized only from official/public pages and are not treated as a recommendation to copy.

## Revalidation and implementation update (2026-12-22)

- **Fixed:** Patient timeline prescription links now open the matching grouped prescription detail when its `prescriptionId` is present. Lifestyle plan links select the matching plan by `planId`; the page displays that record's actual status instead of labelling every non-completed plan as active.
- **Still open:** Timeline sources are fetched separately and without a shared cursor contract. Partial source failures are surfaced and retryable, but this is not stable cross-source pagination. Implement pagination only with coordinated APIs and UI semantics; do not claim the timeline acceptance criteria are complete until that work and authorization/pagination tests are done.
- **Market evidence refresh:** Practo's public consultation materials describe verified clinicians, digital prescriptions and follow-up options; those are category expectations, not a reason to copy a particular follow-up policy. [Practo patient consultation FAQ](https://help.practo.com/practo-consult/faqs-for-practo-consult-patients/). Tata 1mg explicitly states that prescriptions and follow-up depend on clinician assessment/service terms, reinforcing that HealNari should not imply every visit guarantees either. [Tata 1mg online consultation guidance](https://www.1mg.com/trust-transparency/online-doctor-consultation-services-at-tata-1mg-30). Flo's current privacy policy discusses reproductive-health privacy controls and Anonymous Mode; HealNari's product direction should prioritize transparent patient consent, control, and data minimization over copying a specific feature. [Flo privacy policy](https://flo.health/privacy-Policy).

## Competitor and market notes

- Practo's official consultation page describes specialty/symptom selection, verified audio/video consultation, digital prescription and follow-up options. This makes a clear post-consult continuity experience an expected category baseline, not a unique differentiator. [Practo Consult](https://www.practo.com/consult)
- Tata 1mg's official consultation explainer describes online access and notes that some cases need additional information, tests or in-person examination. HealNari should make escalation/referral and limits of remote care clear rather than promising an online resolution. [Tata 1mg consultation services](https://www.1mg.com/trust-transparency/online-doctor-consultation-services-at-tata-1mg-30)
- Flo's official privacy material foregrounds cycle, symptom and reproductive data handling, user rights and privacy controls. HealNari's opportunity is trust through transparent consent and restrained data use, not imitation of prediction features. [Flo privacy and data practices](https://flo.health/your-data-and-privacy)

## Prioritization matrix

Scores use 1 (low) to 5 (high). Complexity is effort/risk, so a high number is harder. Priority combines user impact and dependency; it is not a delivery estimate.

| Priority / item | Patient value | Doctor value | Business impact | Revenue | Complexity | Risk | Reason |
|---|---:|---:|---:|---:|---:|---:|---|
| **P0** Prove core booking/payment/refund/consultation invariants in staging | 5 | 5 | 5 | 4 | 4 | 5 | Financial and care journey correctness precedes growth. Local unit tests cannot prove external/deployed behavior. |
| **P0** PHI access and privacy review, including storage and analytics | 5 | 4 | 5 | 1 | 4 | 5 | Sensitive women's-health data makes access boundaries and data minimization essential. |
| **P1** Patient health journey timeline with authoritative records | 5 | 4 | 4 | 3 | 3 | 3 | Connects appointments, documents and follow-ups without introducing a new clinical decision system. |
| **P1** Doctor follow-up worklist and reusable reviewed templates | 3 | 5 | 4 | 3 | 3 | 3 | Reduces repetitive work and missed continuity tasks; reuse must preserve clinician review and document versions. |
| **P1** Reliable operational recovery queue for failed payment/refund/notification jobs | 3 | 4 | 5 | 2 | 4 | 4 | Makes silent failures visible and provides auditable repair paths. |
| **P2** Consent-based caregiver access improvements | 4 | 3 | 3 | 1 | 4 | 5 | Valuable for care coordination but requires precise scopes, revocation and audit controls. |
| **P2** Multilingual patient content and UX | 4 | 3 | 3 | 2 | 4 | 2 | Access improvement; needs clinical translation review and localized support operations. |
| **P3** AI visit preparation and doctor-side drafting | 3 | 4 | 3 | 2 | 4 | 5 | Consider only with source citations, clinician approval, data minimization and no autonomous diagnosis/prescription. |

## Priority feature specification: patient health journey timeline

- **Problem:** Patients see separate appointments, prescriptions, plans and tracking screens, making it hard to understand what to do next.
- **Objective:** Improve care continuity and follow-up completion using existing authoritative records.
- **Target users:** Patients first; doctors see the same linked visit/document context where authorized.
- **User story:** “As a patient, I can review a chronological list of my appointments and clinician-issued documents, see their status and know the next follow-up action.”
- **Journey:** Open dashboard → timeline grouped by date → open appointment → view linked prescription/plan → follow-up reminder or book follow-up.
- **Functional/UI requirements:** Use backend records only; show status, date, provider and safe summary; clear empty/error/loading states; accessible chronology; no inferred medical conclusions; no misleading “complete” state when an external operation is pending.
- **Backend/API/data:** Prefer existing appointment and record relationships. Add a read aggregation endpoint only if existing endpoints cannot provide stable pagination and authorization; do not duplicate clinical source records. Use stable IDs, canonical statuses, timezone-aware display and server-side ownership checks.
- **Security:** Patient can see own records; doctors only see authorized care relationships; admin sees minimum operational data. Never expose sensitive clinical previews in push/email.
- **Edge cases:** Cancelled/rescheduled visit, amended prescription, superseded plan, deleted upload, delayed webhook, no linked documents, partial data service failure and different patient timezone.
- **Acceptance:** Timeline IDs equal source record IDs; records sort consistently by localized date; an amendment preserves history and clearly selects the current authorized version; denied users receive no PHI; API errors display retry state rather than empty history.
- **Tests/dependencies:** API authorization and pagination tests; browser checks for patient/doctor state parity; depends on record linkage and finalized status contract. Effort: medium (roughly 2–4 engineering weeks after contract review; not a commitment).

## Existing-feature fixes and decisions

- Recent source changes in this checkout address appointment, billing/ledger, patient services, clinical records and lifestyle-plan logic. They are not all production verified. Keep the previously confirmed policies: 8-hour reschedule cutoff, paid cancellation to admin refund review, no-show non-refundable, and tax/gateway fee allocation outside the app until Finance approves a rule.
- Patient document vault now stores uploaded file bytes in a private storage bucket, authorizes short-lived view/download links through the backend, and reports legacy metadata-only rows as unavailable. The public refund/FAQ copy was aligned with the confirmed 8-hour reschedule/admin refund review/no-show policy; unverified compliance and encryption claims were removed from product copy.
- No schema migration or production data change is recommended by this product audit. Migrations `0092`–`0096` exist in the checkout; staging and production applied versions are unknown.
- The most valuable next action is staging verification of the seven core scenarios already listed in `docs/END_TO_END_AUDIT.md`, followed by the P1 timeline and provider follow-up worklist specs.

## Test and release evidence

Prior local reports record backend build and unit-test success and a frontend build/prerender. The focused records and lifestyle-plan suites most recently passed 16/16. These results do not establish deployed schema state, Cashfree settlement/refund behavior, private-storage provider configuration, web push/email delivery, WebRTC media quality, portal parity in a browser, or regulatory compliance. Run those checks in staging with synthetic accounts and capture IDs/statuses across each portal before release.

## Roadmap

1. **P0 — Evidence:** Confirm deployed version/migrations and run payment failure, duplicate webhook, cancellation/refund, suspension, amendment and concurrent booking scenarios in staging.
2. **P0 — Privacy:** Map PHI access route-by-route; review analytics, storage, logs, notification previews, consent and retention; record remediation owners.
3. **P1 — Continuity:** Implement the patient journey timeline against canonical APIs with testable access and version criteria.
4. **P1 — Doctor productivity:** Add a follow-up worklist and reviewed reusable templates after clinician workflow validation.
5. **P1 — Operations:** Surface recoverable failures with safe retry/idempotency and audit trail.
6. **P2/P3 — Growth and AI:** Consider multilingual content, caregiver delegation, referrals and AI support only after measuring demand and completing privacy/clinical review.

## Remaining risks / decisions

- No live staging database, Cashfree, notification provider, WebRTC provider or deployed monitoring was inspected in this audit.
- Decide which wellness metrics must synchronize across devices and the consent/retention model for each.
- Define whether and how family members can receive delegated clinical information, including revocation and audit semantics.
- Clinical, legal and privacy review is needed for telemedicine scope, clinician verification, AI features and regional health-data handling.
- Prescription sharing and online insurance entry remain unavailable; their UI controls were removed. Patient document bytes now have private-storage upload and signed URL flows, but staging storage configuration and recovery still need verification.

## Implementation follow-through (2026-12-21)

This section records what source changes were made after the audit and keeps blocked items visible. It does not convert a source change into evidence of deployed behavior.

| Audit item | Current disposition | Remaining proof or work |
|---|---|---|
| Patient health journey timeline | Implemented in the Medical Vault timeline using authenticated appointments, prescriptions, published lifestyle plans and lab report APIs. Source IDs and statuses are retained; draft prescriptions are excluded; records are grouped by patient timezone; loading, empty, partial-error and retry states are shown. | Existing list endpoints do not provide stable cursor pagination. Add and test a scoped aggregation contract before claiming the acceptance criteria complete. Confirm appointment/document deep links and amended-version navigation in browser tests. |
| Failed appointment list requests must not look empty | Implemented: appointment list database errors now return a retryable server error instead of `[]`. | Add a regression test for a rejected list query and verify the patient, doctor and admin consumers display a retry/error state. |
| Device-only wellness and preference data | Disclosed device-only behavior for medication checkmarks, LMP/kick counter, movement minutes, nutrition preferences and emotional check-ins. Removed the false “Saved for Doctor”/share control because no server share contract existed. Removed unentered pregnancy screening/medication values and default activity/check-in values that looked like patient data. | Decide which entries must synchronize cross-device, consent and retention per record; then implement API ownership and migration with tests. Existing device data must not be silently deleted. |
| Unsupported security/compliance claims | Removed the claims found in public/portal copy for HIPAA/NMC compliance, encrypted care/payment/session services and absolute privacy. | Security/privacy review must validate the deployed transport, storage, vendor configuration, RLS, logging and retention before publishing any specific guarantee. Search and review any future marketing edits. |
| Synthetic clinician reviews, ratings and credential claims | Removed generated fallback reviews and default 4.9/128 ratings from the backend and public clinician cards. Review read/write failures now surface as errors; no-review profiles show an empty state. Removed the fabricated NMC registration fallback and revised hero/share-showcase credential, fee and duration claims. | Confirm the production `doctor_reviews` schema and authorization/eligibility rules in staging; review remaining illustrative screenshots and clinical copy before publishing. |
| Prescription share | The nonfunctional share action remains removed. | A privacy-safe share contract needs recipient verification, expiry/revocation, access audit and clinician/patient policy decisions. |
| Insurance entry | The nonfunctional entry action remains removed; patients are directed to share details with their clinic. | Add an insurance entity, API, permissions and support workflow only after product/operations define coverage and verification responsibilities. |
| Doctor follow-up worklist/templates | Existing visit follow-up fields, patient reminders and scheduled reminder job were found; this is not a verified end-to-end worklist. | Verify reminder idempotency, doctor review queue, patient booking link, opt-out/preferences and delivery. Build a worklist only after this workflow audit. |
| Failed payment/refund/notification recovery | Existing billing reconciliation, refund processing and email retry surfaces/jobs were found. | Staging must exercise pending/failed/duplicate gateway outcomes and notification delivery; prove operator-safe retry, idempotency and audit records. No new recovery queue is claimed here. |
| Auth token exposure, account privacy rights, delegated access | Known source gaps remain: browser-readable token storage; no account export/deletion route found; family/caregiver permissions are not proven granular end-to-end. | Requires coordinated auth/service-worker design, clinical/financial retention rules, privacy counsel and explicit delegation/revocation policy. Do not delete clinical/financial history or change cookie/session architecture without those decisions. |
| Core patient/doctor/admin cross-portal journeys | Existing source services and unit suites cover parts of the workflows. | Browser E2E with synthetic patient/doctor/admin accounts, record-ID comparison, staging database/migration checks, and Cashfree/notification/WebRTC provider verification remain outstanding. |
| New recommendations (multilingual UX, referrals, advanced AI, caregiver enhancements) | Kept as prioritized opportunities; no unapproved workflow or clinical behavior was invented. | Product demand, translation/clinical review, privacy model and implementation acceptance criteria are still required before launch. |

### Additional source fixes made during follow-through

- Patient-facing copy no longer states that a local check-in was shared with a doctor when it was only stored in browser storage.
- Clinician discovery and review APIs no longer fabricate review counts, review text, aggregate ratings or fallback registration numbers when source data is absent.
- Removed fixed prenatal supplement/screening assertions from the pregnancy card; patients are directed to confirm personalized timing with their clinician.
- Existing local health values are disclosed as device-only and remain subject to the account logout cleanup behavior. No backend schema or production data was changed.

### Release blockers still open

1. Timeline cursor pagination and tests are not implemented; timeline is not yet complete against the full acceptance specification.
2. No browser role-parity run, deployed migration check, Cashfree sandbox/reconciliation run, real notification delivery check, or two-peer WebRTC check was available in this workspace.
3. Privacy/legal/clinical review, account export/deletion policy, delegated-access semantics, and secure cookie/service-worker migration need their respective owners and decisions.
