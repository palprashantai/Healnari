# HealNari — UI/UX Improvements (`docs/UI_UX_IMPROVEMENTS.md`)

| Screen / Component | Change Applied | User Impact |
|---|---|---|
| `src/landing/pages/ResetPasswordPage.jsx` | Created dedicated password reset page + `/reset-password` route | Forgot-password email links now work end-to-end |
| `src/admin/pages/AIControl.jsx` | Built missing `activeTab === 'coupons'` management table + Create Coupon modal | Admins can create, filter, toggle, and delete coupons |
| `src/components/ai/DoctorCopilotPanel.jsx` | Aligned Socket.IO events (`chat_message`, `chat_reply`, `tool_activity`) | Doctor AI copilot connects and displays replies |
| `src/doctor/pages/Reports.jsx` | Removed hardcoded fake AI clinical draft fallback; surfaces real error toast | Prevents misleading fabricated medical notes |
| `src/doctor/pages/DietAndYogaMakerPage.jsx` | Wired to `POST /api/lifestyle-plans` + `/publish` (legacy fallback) | Lifestyle plans issued separately from medical Rx |
| `src/patient/pages/Lifestyle.jsx` | Loads `/api/lifestyle-plans` first; persists `waterGlasses` to backend; hides Draft/Cancelled/Superseded | Accurate hydration & published-only wellness plans |
| `src/lib/prescriptionPrint.js` | Real scannable QR (`generateQrUrl()`), `DRAFT — NOT SIGNED` / `CANCELLED` watermarks, removed inline `Diet Protocol:`, rendered `Reg. No.`, `labTests`, `followUpAdvice`, removed hardcoded phone number | Pharmacist-ready TPG-aligned Rx PDF, non-PHI QR verification |
| `src/components/RxStatus.jsx` | Added `Draft`, `Superseded`, `Cancelled` status badges | Unsigned/superseded Rx never show as `Active` |
| `src/doctor/pages/Schedule.jsx` | Respects `slotDurationMinutes` in slot calculations | Accurate daily slot totals |
| `src/doctor/pages/Billing.jsx` | Excludes `cancelled` / `failed` / `rejected` from `totalPaidOut` | Accurate doctor payout summary |
| `src/doctor/pages/Communications.jsx` | Replaced fake `'88%'` open rate with `'—'` | Honest metrics |
| `src/admin/pages/Dashboard.jsx` | Fixed Recharts `international` / `domestic` lowercase `dataKey` | Trend chart renders real data |
| `src/admin/pages/Verification.jsx` | Sends `reason`, replaces mock OCR with honest manual NMC verification notice | Safer credentialing workflow |
| `src/patient/pages/Dashboard.jsx` | Fixed double-stringified quick-estimate body, hydration race guard, `m.name`/`requestRefill(m.id)` | Reliable patient dashboard interactions |
| `src/patient/pages/Appointments.jsx` | Fixed `"Dr. Dr."`, video timer reset on disconnect, `15 mins` tooltip, removed client-side status promotion | Cleaner booking & call UX |
| `src/tools/AuthModal.jsx`, `src/tools/SuccessModal.jsx` | Fixed `className=` and `id="success-modal-title"` | Valid React DOM & modal accessibility |
| `src/App.jsx` | Added `/doctors` & `/doctor-dashboard/revenue` redirect routes | Fixes broken notification/email links |
