# HealNari full-stack performance audit

**Reviewed:** 2026-12-22  
**Scope:** Repository configuration and source review, production frontend build, backend TypeScript build, and backend Jest suite. No production database, deployment telemetry, or browser RUM was available.

## Architecture map

```text
Browser / React 18 + Vite
  ├─ React Router route components (lazy loaded)
  ├─ TanStack Query (2 minute stale time; no focus refetch)
  ├─ Supabase browser auth
  ├─ REST API ──────────────┐
  └─ Socket.IO ─────────────┤
                            v
NestJS API (vision/) ── Supabase JS ── PostgreSQL / Supabase
  ├─ Auth, role guards, throttling, audit interceptor
  ├─ appointments, doctors, records, billing, telemedicine
  ├─ scheduled jobs
  └─ external providers (Cashfree, TURN, email/push, AI)
```

The backend uses Supabase/PostgreSQL access through Supabase JS; TypeORM is not present in the inspected backend package. The frontend already has broad route-level lazy loading, a shared query client, and manual chunks for common libraries.

## Changes made

`src/App.jsx` now lazy-loads `AIUsageUpgradePage`, which is only used by patient and doctor `ai-billing` routes. It no longer joins the initial application module graph for every visitor.

The telemedicine queue and history no longer silently return incomplete patient details when the batched profile or patient-record query fails. They now log the internal lookup failure and return a retryable API error. Discovery and the public doctor profile now use a 60-second React Query stale time, aligned with the backend directory cache's 60-second TTL; booking remains authoritative and revalidates eligibility.

## Build artifact baseline

The existing artifact before this edit had a 159,958-byte main `index` chunk. The production build after the edit emitted a 137.31 KB main app chunk (39.52 KB gzip), a reduction of approximately 22.6 KB raw and 6.3 KB gzip. The billing page is now a separate 15.94 KB chunk (5.13 KB gzip). These are build artifact comparisons, not browser performance measurements.

Other observed build artifacts include the shared CSS at 266.88 KB (35.98 KB gzip), the Recharts chunk at 420.25 KB (120.26 KB gzip), and the telemedicine route at 183.80 KB (41.71 KB gzip). Large route chunks are already deferred by route loading; splitting or replacing their dependencies needs route-level usage and runtime measurement first. CSS splitting is disabled in Vite and the app uses a custom async stylesheet transform; changing either without visual/browser checks could create flash-of-unstyled-content or styling regressions.

## Findings and priority

| Priority | Area | Finding | Recommended next work |
|---|---|---|---|
| P1 | Doctor search | `DoctorsService.search` returns every matching verified doctor and nested schedule with no limit or pagination. It uses a 60-second in-memory cache capped at 150 entries, which is per process and cleared on invalidation. | Add stable cursor/offset pagination and a response contract used by discovery UI. Measure query plans before adding indexes. Preserve search ordering and cache invalidation. |
| P1 | Telemedicine queue/history | Both queries select complete appointment rows without pagination. Each then loads profiles and patient records in batched `IN` queries. This avoids per-row N+1 reads, but historical results can grow without bound and include columns not necessarily needed by the queue. Profile/record lookup failures are now surfaced as API errors with regression tests. | Still define a shared paginated queue/history contract and exact safe field projection, then update portal behavior together. |
| P1 | Appointment list | The endpoint selects broad appointment rows plus patient/doctor joins and hard caps results at 1000. The comment says portals expect all rows in memory. | Replace the hidden cap with explicit pagination and portal support; avoid a silent cap that can hide older records. Limit fields per list view while preserving detail views. |
| P2 | Frontend delivery | Charts (420.25 KB raw) and CSS (266.88 KB raw) are large artifacts. Charts are isolated as a manual chunk, which should keep them off routes that do not use them, but actual route loading and transfer behavior need browser network traces. | Check chart imports and route usage; use a bundle analyzer and mobile network profiling before replacing or changing chunk strategy. Review CSS splitting only with visual regression checks. |
| P2 | Doctor search cache | The in-process cache does not share entries across replicas and may retain directory/schedule snapshots for up to 60 seconds. The client stale time is now also 60 seconds. It must never be used as booking authority. | Keep authoritative slot validation in booking transactions; consider cache only for directory profile fields or use an explicit invalidation/version strategy if deployed replica counts warrant it. |
| P2 | Database | Existing performance/index migrations were found, but no live schema or EXPLAIN ANALYZE access was available. | Capture representative production-like query plans and index usage before proposing additional indexes or schema changes. |
| P2 | Frontend data | TanStack Query uses a global 2-minute stale time and disables focus refetch. | Audit per-query freshness and invalidation around booking, payment, availability, prescription, and payout mutation paths. Avoid increasing caching for critical states. |

## Measurement limits

The workspace does not provide deployed API traces, production-like database access, representative data volumes, or browser RUM. Therefore this audit does not claim LCP, INP, CLS, API p50/p95/p99, throughput, CPU/memory, query latency, index utilization, pool saturation, or lock contention improvements. The frontend build enforces `VITE_API_URL`; the successful build used the repository's configured local build environment.

## Verification

- `npm.cmd run build` (frontend): passed; Vite production build, service worker, and 28 static prerenders completed.
- `npm.cmd run build` (`vision/`): passed.
- `npm.cmd test -- --runInBand` (`vision/`): 16 suites passed, 1 skipped; 91 tests passed, 1 skipped.
- Regression tests for queue/history secondary profile and patient-record lookup failures: 5 tests passed.
- `git diff --check`: passed.
- No production data or deployed services were changed.

## Remaining technical debt and deployment checklist

- Add explicit pagination to doctor discovery, appointment lists, and telemedicine history before record volumes make full-list reads costly. Keep stable ordering and verify both portals use the same contract.
- Record representative route transfer and Web Vitals from supported mobile devices; compare cold and warm cache behavior.
- Measure endpoint distributions and query plans in staging with production-like data. Review query errors and request IDs in telemetry.
- Validate existing DB indexes against measured plans and constraints; prepare reversible migrations and rollback plans before schema changes.
- Confirm production `VITE_API_URL`, compression, CDN cache rules for versioned assets, and service worker update behavior.
- Recheck discovery and availability freshness behavior across multiple backend replicas; booking remains server-authoritative.
- Re-run portal regression and mobile checks after introducing pagination or changing CSS/chunk behavior.

Source configuration confirms that the Nest app installs HTTP compression, Vite refuses a production build without `VITE_API_URL`, Vercel gives immutable one-year caching to hashed assets and revalidation to the HTML shell, and the service worker uses a user-confirmed update flow. Production environment values and actual edge/browser behavior still require deployment checks.
