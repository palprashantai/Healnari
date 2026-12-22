# HealNari notification audit and implementation

## Existing architecture

```mermaid
flowchart LR
  E[Appointment, billing, records, auth, admin event] --> N[NotificationsService]
  N --> P[(notifications history)]
  N --> W[Authenticated Socket.IO room]
  N --> Q[(notification_push_deliveries)]
  Q --> D[Push delivery worker]
  D --> B[Browser push service]
  B --> SW[HealNari service worker]
  SW --> A[Safe in-app route]
  U[User interaction] --> UX[Permission explanation]
  UX --> PM[Push API subscription]
  PM --> S[(push_subscriptions)]
  S --> D
  C[EmailService workflows] --> M[Email provider]
```

The authenticated notification API provides paginated history, mark-read actions, and category, sound, quiet-hours, and timezone preferences. Socket.IO rooms are joined only after Supabase token verification. Push subscriptions are attached to the authenticated account and can exist on multiple devices.

Email uses the existing `EmailService` in selected appointment, billing, records, and communications workflows. No SMS or WhatsApp provider configuration or integration was found, so those channels are not enabled. Email and push preferences are not yet represented by one universal channel-preference model.

## Event coverage observed

- **Patient and doctor appointments:** requests, confirmation, cancellation, rescheduling, reminders, incoming calls, waiting-room check-ins, and queue-delay updates are emitted by the appointment module.
- **Clinical records:** prescription issue/refill, lifestyle plan publication, and lab-report updates use the notification service. High-sensitivity push copy is generalized and push data is restricted to routing fields.
- **Billing and operations:** payment success/refund, payout, admin messages, daily revenue summaries, and KYC escalation events are present in the backend.
- **Registration:** new doctor and patient account events now notify active admin profiles with non-identifying copy.
- **Remaining coverage gap:** a single consolidated admin event for every refund request and notification delivery failure is not implemented. Failed push deliveries are logged and stored for retry; they do not generate another notification that could recurse or amplify an outage.

## Implemented reliability and privacy changes

- Validate subscription endpoints as HTTPS URLs and bound browser key and user-agent input sizes.
- Send only to active subscriptions; prune subscriptions rejected as expired by push services.
- Assign each browser endpoint to one account at a time, and expire queued deliveries when that endpoint changes account.
- Use short push TTLs, with a 2-minute TTL for incoming-call alerts. Normal traffic uses normal urgency.
- Persist per-notification, per-device push deliveries in `notification_push_deliveries` and retry transient 408, 429, and 5xx failures with exponential backoff, up to five attempts.
- Sweep queued deliveries every minute. Existing PostgreSQL advisory-lock infrastructure prevents multiple server instances from processing the same notification concurrently.
- Keep only safe notification IDs, routing IDs, role, category, sensitivity, and a validated same-origin path in push data. Caller images and arbitrary payload fields are excluded.
- Generalize lock-screen copy for calls, appointments, messages, prescriptions, lab updates, care plans, and financial events; clinical names and appointment details remain in the authenticated portal.
- Return the existing notification when concurrent idempotent writes collide with the existing unique database index.
- Avoid treating unavailable browser session storage as a push registration failure; unsubscribe errors are surfaced instead of swallowed.
- Notification click targets are constrained to same-origin relative paths. Push notifications use the HealNari icon, not a patient or caller image.

## Deployment requirements

1. Apply [`0097_notification_push_delivery_queue.sql`](../supabase/migrations/0097_notification_push_delivery_queue.sql) to the target Supabase database before deploying the backend code. This migration has not been applied to any database in this work.
   The migration checks for a browser endpoint assigned to multiple accounts and stops for manual reconciliation instead of deleting subscription records.
   To inspect that condition before rollout, run `select endpoint, count(*) from public.push_subscriptions group by endpoint having count(*) > 1;` in the target environment.
2. Configure matching `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in the NestJS environment and `VITE_VAPID_PUBLIC_KEY` in the frontend build environment. Keep the private key server-side. `VAPID_SUBJECT` should be a valid support mailto or HTTPS contact URI.
3. Deploy backend and frontend together so the service worker and server use the same VAPID public key and push payload contract.
4. Verify HTTPS, service-worker registration, browser permission and one real test push on supported desktop/Android browsers and an installed iOS PWA. Do not run production push tests to real patient devices.
5. Monitor `notification_push_deliveries` by status and age. Failed rows are retained for operational review; the current UI does not expose a delivery dashboard.

## Verification

- Backend notification and push service tests: **2 suites, 10 tests passed**.
- NestJS production build: **passed**.
- Frontend production build and 28 static prerenders: **passed**.
- No live VAPID delivery, database migration, iOS device, or browser-permission test was performed in this environment.

## Remaining work

- Add an admin-only delivery dashboard with queued, delivered, expired, and failed counts and safe retry controls.
- Consolidate email and push preferences and wire every notification event to the agreed channel rules.
- Add a policy-backed notification event for refund requests and confirm whether new-patient registration alerts are operationally useful at production volume.
- Exercise permission denial, multiple devices, service-worker updates, and click routing on real supported devices before production rollout.
