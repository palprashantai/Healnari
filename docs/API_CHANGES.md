# HealNari — API Changes (`docs/API_CHANGES.md`)

## New Endpoints Added
| Method | Path | Auth | Purpose |
|---|---|---|---|
| `POST` | `/api/auth/reset-password` | `@Public()` | Completes Supabase recovery password reset (`accessToken`, `newPassword`) |
| `GET` | `/api/records/prescriptions/:groupId/verify` | `@Public()` | Non-PHI prescription authenticity verification (`?hash=`) |
| `GET` | `/api/lifestyle-plans` | Patient / Verified Doctor | List published plans (patient) or authored plans `?patientId=` (doctor) |
| `GET` | `/api/lifestyle-plans/:id` | Patient / Verified Doctor | Full plan + assigned `goals` + recent 14-day `goalLogs` |
| `POST` | `/api/lifestyle-plans` | Verified Doctor | Create draft lifestyle plan linked to consultation |
| `PUT` | `/api/lifestyle-plans/:id` | Verified Doctor | Edit draft lifestyle plan |
| `POST` | `/api/lifestyle-plans/:id/publish` | Verified Doctor | Publish plan (`status = 'active'`, notify patient) |
| `POST` | `/api/lifestyle-plans/:id/goals/:goalId/log` | Assigned Patient | Upsert daily/weekly goal completion |

## Hardened / Fixed Endpoints
- `POST /api/billing/webhook/cashfree` — Verifies HMAC-SHA256 against `req.rawBody` UTF-8 bytes.
- `POST /api/leads/check-existing` — Parameterized `.eq()` queries, `{ exists: true }` response (no PII), throttled (`10 req/min`).
- `GET /api/doctors/search` & public doctors endpoint — Safe column projection, `.eq('kyc_verified', true).eq('status', 'Active')`, real aggregated ratings.
- `POST /api/ai/subscription/*` & `credits/*` — Enforces ownership (`user.id`), amount/currency mismatch failure handling, and authoritative profile country precedence.
- `PUT /api/admin/verifications/:id` — Accepts optional `reason?: string`.
- `PUT/POST /api/admin/cms/*` — Aligned DTOs with `0089` SEO & medical reviewer fields.
- `PUT /api/auth/me/avatar` — Switched Multer interceptor to `memoryStorage()` so `file.buffer` works reliably.
