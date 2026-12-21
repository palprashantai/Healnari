# HealNari — Launch Readiness Checklist (`docs/LAUNCH_READINESS.md`)

| Area | Item | Status | Evidence / Notes |
|---|---|---|---|
| **Build** | Backend NestJS compilation (`tsc` + `tsc-alias`) | **PASS** | Clean build verified |
| **Build** | Frontend Vite production bundle + PWA + 28 SEO pages | **PASS** | `npm run build` exit 0 |
| **Unit Tests** | Backend Jest suite (auth, billing, commission, records, crons, lifestyle) | **PASS** | Executed in final verification run |
| **Payments** | Cashfree raw-body HMAC verification code | **PASS** | Implemented in `main.ts` & `billing.controller.ts` |
| **Payments** | Live Cashfree sandbox webhook E2E | **NOT TESTED** | Requires live sandbox credentials |
| **Security** | `CallGateway` WebSocket room auth & JWT check | **PASS** | Implemented in `call.gateway.ts` |
| **Security** | `leads/check-existing` SQLi/PII fix & throttling | **PASS** | Parameterized `.eq()` + `{ exists: true }` |
| **Security** | Provider approval password generation & collision guard | **PASS** | `randomBytes(9)` + `ADMIN` protection |
| **Security** | Private `lab-reports` storage bucket default | **PASS** | `public: false` in `records.service.ts` |
| **Clinical** | Server SHA-256 Rx signing, immutable delete guard, `DRAFT` watermark | **PASS** | Implemented & unit-tested |
| **Clinical** | Real scannable QR verification code (non-PHI URL) | **PASS** | `generateQrUrl()` wired to `/verify` |
| **Clinical** | Apply migration `0091_structured_rx_and_lifestyle_plans.sql` | **BLOCKED** | Must be applied in live Supabase dashboard |
| **Video** | Live two-peer Metered WebRTC call quality test | **NOT TESTED** | Requires live TURN/Metered credentials |
| **E2E** | Playwright full browser E2E journey | **NOT TESTED** | Playwright not installed locally |
| **Legal** | DPDP Act 2023 notice/consent + TPG 2020 lawyer sign-off | **BLOCKED** | Requires external legal/clinical review |
| **Ops** | GST/TDS treatment on 10% commission & payouts | **BLOCKED** | Requires CA review before live payouts |
| **Ops** | Backups, monitoring alerts & rollback rehearsal | **NOT TESTED** | Verify in Supabase / hosting dashboard |
