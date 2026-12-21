# HealNari — Testing Report (`docs/TESTING_REPORT.md`)

## Automated Checks Executed Locally
*(Updated after adding `lifestyle-plans.service.spec.ts`)*
- **NestJS TypeScript Build:** `npm --prefix vision run build` — **PASS (exit 0)**.
- **Jest Unit Test Suites:** `npm --prefix vision test -- --no-color` — **PASS (14/14 active suites passed; 76 passed, 1 skipped, 0 failed)** in baseline run, followed by **9/9 PASS** in `lifestyle-plans.service.spec.ts` (+2 regression tests for cancelled/superseded RBAC & publish guard). Covers:
  - `auth-security.spec.ts`
  - `commission.spec.ts`
  - `multi-currency-reconciliation.spec.ts`
  - `cron-lock.service.spec.ts`
  - `billing.service.spec.ts` (including payout idempotency regression test)
  - `appointments.service.spec.ts`
  - `doctors.service.spec.ts`
  - `records.service.spec.ts` (care-relationship IDOR boundary)
  - `lifestyle-plans.service.spec.ts` (**9 tests** — RBAC, immutability, publish guard/notification, cancelled/superseded patient isolation, goal logging)
  - `ai.service.spec.ts` & `ai-entitlement.service.spec.ts`
  - `notifications.service.spec.ts` & `cron-services.spec.ts`
- **Frontend Production Build & SEO Prerender:** `npm run build` (`vite build && node prerender.mjs` — **28 static HTML pages**).
- **ESLint (`admin.service.ts`):** `npx eslint --fix src/modules/admin/services/admin.service.ts` → **Exit 0 (0 errors, 0 warnings)**.

## Not Tested Locally (Requires Live Staging / External Credentials)
- Live Supabase SQL execution & RLS verification of `0091_structured_rx_and_lifestyle_plans.sql`.
- Live Cashfree sandbox webhook delivery & signature check.
- Live Metered WebRTC two-peer audio/video session.
- Automated Playwright browser E2E suite (not installed in local environment).

## Revalidation on 2026-12-21

- Frontend build and 28-page prerender: **PASS** after portal state/error handling and AI disclaimer changes.
- Backend build: **PASS** after suspension checks and doctor account activation link changes.
- Backend Jest: **PASS**, 14 suites passed, 1 skipped; 80 tests passed, 1 skipped. Added regression coverage for suspended doctors being denied both slot discovery and booking.
- The live staging items above remain unverified. Local tests do not prove deployment migration state or external service delivery.
