# HealNari — Product Audit (`docs/PRODUCT_AUDIT.md`)

**Date:** 2026-12-21  
**Source of Truth:** Direct repository inspection of `d:\Healnari` (`src/` React+Vite frontend, `vision/src/` NestJS 11 backend, `supabase/migrations/`).

## 1. Existing Architecture
- **Frontend:** React 18 + Vite 5 + Tailwind CSS + React Query + React Router + PWA (`vite-plugin-pwa`) + `prerender.mjs` (28 static SEO HTML pages).
- **Backend:** NestJS 11 + TypeScript + Supabase JS + Socket.IO (`ChatGateway`, `CallGateway`) + `@nestjs/schedule` cron jobs + `@nestjs/throttler` + global `ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })`.
- **Database & Storage:** Supabase PostgreSQL (`0001`–`0091` migrations) + Supabase Storage (`lab-reports` now private).
- **Payments & Video:** Cashfree PG (HMAC-SHA256 webhook verification against raw request body) + WebRTC (`CallGateway` signaling).

## 2. Verified Issues Fixed During Engineering Audit

| Priority | Area | Issue | Resolution | Files |
|---|---|---|---|---|
| **P0** | Payments | Cashfree webhook verified re-serialized `JSON.stringify(body)` | Preserved `req.rawBody` and verified HMAC against raw UTF-8 body | `vision/src/main.ts`, `billing.controller.ts` |
| **P0** | Security | `CallGateway` allowed unauthenticated sockets / arbitrary room events | Enforced token auth on connect & `isAuthorizedInRoom()` on signaling events | `vision/src/modules/telemedicine/gateways/call.gateway.ts` |
| **P0** | Security | `leads/check-existing` interpolated `.or()` and leaked PII | Parameterized `.eq()` queries, `{ exists: true }` response, throttled | `leads.service.ts`, `leads.controller.ts`, `BookingModal.jsx` |
| **P0** | Security | Provider approval used `Math.random()` 4-digit temp password & overwrote existing accounts | `randomBytes(9)`, blocked `ADMIN` overwrite, refused email collisions | `admin.service.ts` |
| **P0** | Fintech | Offline cash charges inflated withdrawable balance; payout idempotency failed on missing `requested_at` | Filtered `.not('cf_order_id', 'is', null)`, fixed timestamp fallback, verified per-doctor `commission_rate` | `billing.service.ts`, `commission.util.ts` |
| **P0** | Clinical | `finalizePrescription()` lacked server SHA-256 hash; signed Rx could be deleted | Server-side SHA-256 `signature_hash` + `signed_at`; blocked delete on `Finalized`/`Superseded` | `records.service.ts` |
| **P1** | Clinical | Refill & lifestyle crons ignored `deleted_at IS NULL` & `status = 'Finalized'` | Added safety filters to both cron sweeps | `prescriptions-cron.service.ts` |
| **P1** | Security | `lab-reports` bucket created with `public: true` | Changed default to `public: false` | `records.service.ts` |
| **P1** | Auth | Password reset emails pointed to missing `/reset-password` route | Added `POST /api/auth/reset-password` + `ResetPasswordPage.jsx` | `auth.controller.ts`, `auth.service.ts`, `App.jsx` |
| **P1** | AI / UX | `DoctorCopilotPanel.jsx` used wrong Socket.IO event names | Aligned to `chat_message`, `chat_reply`, `tool_activity` | `DoctorCopilotPanel.jsx` |
| **P1** | Admin | `AIControl.jsx` had Coupons tab button with no UI panel | Added full Coupons table + Create Coupon modal | `AIControl.jsx` |
| **P1** | PDF | Decorative non-scannable QR SVG; unsigned PDF lacked watermark; diet mixed into Rx PDF | Real QR via `generateQrUrl()` pointing to non-PHI `/verify`, `DRAFT — NOT SIGNED` watermark, removed inline diet from Rx PDF | `prescriptionPrint.js` |
| **P2** | Quality | `admin.service.ts` had 1,153 ESLint errors (mostly untyped Supabase rows + prettier) | Fixed real unused vars & floating promise, formatted with `eslint --fix`, aligned `eslint.config.mjs` | `admin.service.ts`, `eslint.config.mjs` |

## 3. Revalidated Findings and Changes

- **Fixed in this work:** suspended doctors are now rejected by both slot lookup and appointment creation, including direct API requests. Regression tests cover both gates.
- **Fixed in this work:** profile edits replace optimistic client state with the backend's canonical user and restore prior state on API failure.
- **Fixed in this work:** clinic context data loads no longer turn failed requests into empty lists; failures reach the existing error state/banner.
- **Fixed in this work:** newly provisioned doctors are sent a one-time Supabase recovery link to choose a password. The email no longer includes a temporary password. Migration `0092_secure_doctor_account_activation.sql` updates already-seeded email templates.
- **Already present in this checkout:** repaired public-leads migration `0018`, double-booking migration `0076`, Cashfree/payment migrations, timezone/currency columns and FX utilities, scoped RLS migrations, request-level suspended-account check, per-route auth throttling, Sentry integration, and admin/PHI audit logging. These are source facts, not evidence that production has applied the migrations or configured the external services.

## 4. Remaining Open Backlog

- Apply and verify migrations through `0092` in staging, then production under the approved backup/rollback plan.
- Run browser E2E against staging Supabase, Cashfree sandbox webhooks/refunds, notification providers, and two-peer WebRTC.
- Decide cancellation/refund/no-show, payout settlement, tax/gateway fee, and suspended-doctor handling policies where not already explicit; encode canonical transitions after approval.
- Build `/invite/:token` only if provider onboarding still requires a separate invitation flow; provider approval currently has an account activation path.
- Move remaining local-only wellness trackers to backend persistence if cross-device synchronization is required.
- Complete high-volume authorization, concurrency, accessibility, and observability verification.
- Consider splitting the large doctor prescriptions UI after business/data integrity work is complete.
