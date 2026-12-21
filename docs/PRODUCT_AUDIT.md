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

## 3. Remaining Open Backlog (Requires Live Env / Next Sprint)
- Apply `supabase/migrations/0091_structured_rx_and_lifestyle_plans.sql` in Supabase.
- Live E2E testing against staging Supabase, Cashfree sandbox webhooks, and Metered WebRTC.
- `/invite/:token` flow (requires backend invite-token API).
- Moving remaining `localStorage`-only wellness trackers to DB persistence.
- Splitting monolithic `src/doctor/pages/Prescriptions.jsx` (2,846 lines) into step components.
