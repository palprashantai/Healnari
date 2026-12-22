# HealNari PWA and mobile experience audit

**Reviewed:** 2026-12-22  
**Phase:** Audit only. No application source, styles, manifest configuration, dependencies, or runtime behavior were changed for this audit.  
**Evidence:** Route/component source, global CSS, `vite.config.js`, `src/sw.js`, `src/pwa.js`, `index.html`, and deployment headers. No browser preview, screenshot capture, Playwright/Puppeteer, Android device, or iPhone/Safari environment was available. Findings below are source-level unless explicitly marked tested.

## A. Overall assessment

HealNari has a deliberate mobile app shell: role layouts provide mobile bottom docks, side navigation, `100dvh` viewport handling, safe-area helpers, touch feedback, focus styles, and reduced-motion overrides. The patient experience has the most intentional mobile navigation. Doctor and admin layouts also include mobile docks, while their high-density clinical and operational screens still rely on desktop tables, tabs, and multi-panel workspaces.

The PWA foundation is substantial: a generated manifest, maskable and standard icons, standalone display, shortcuts, a prompted service-worker update, app-shell navigation fallback, and network-only API/socket handling. It is not safe to describe the application as fully offline-ready. Clinical APIs are unavailable offline, offline readiness only logs to the console, and the global image cache can store images from private signed URLs. The iOS install notice also promises “full offline access,” which the service worker does not provide.

**Highest-priority finding — P0 privacy:** `src/sw.js` applies a stale-while-revalidate cache to every request whose destination is `image`, regardless of origin or authorization. Private signed Supabase Storage image/document URLs can match this rule. The worker implements `CLEAR_CACHES`, but the inspected client code does not send that message on logout/account switch. This creates a potential cross-session local cache exposure and needs a narrowly scoped public-asset rule plus a verified logout/account-switch cleanup design before release.

## B. Page-by-page source audit

The following is a source review, not visual confirmation at device sizes.

### Public website

| Screens | Current design assessment | Mobile risks and recommendations |
|---|---|---|
| Landing page, doctor landing, condition pages, guide/glossary/legal pages | Shared brand tokens, responsive Tailwind layouts, SEO prerender routes, deferred fonts and hero preload. | High content density and numerous sections can make small-screen pages long. Verify hero crop, sticky/floating CTA collisions, content order, and 320px wrapping in browser. Review whether deferred global CSS causes a visible unstyled interval on slow devices. |
| Public doctor profile | Uses cached directory data and responsive page composition. | Ensure the booking action remains visible without obscuring profile content and the patient understands actual availability/fee. Check stale verification visibility and loading/error states at narrow widths. |
| Symptom checker | Modal uses `100dvh` and mobile full-screen treatment. | Confirm input focus does not hide submit/next controls under the iOS keyboard; validate scrolling, screen-reader step announcements, and orientation changes. |
| Reset password and auth dialogs | Shared modal/auth components and responsive sizing. | Keyboard and autofill behavior, error focus, password manager support, and viewport resizing need device checks. |
| Mobile app promo/install prompt | iOS-specific prompt is present. | It matches iOS user agents, not Safari specifically, yet instructs users to use Safari. It claims “full offline access” even though authenticated API data is network-only. |

### Patient portal

| Screens | Current design assessment | Mobile risks and recommendations |
|---|---|---|
| Dashboard | Patient role shell has a five-item floating bottom dock and scrollable content area. | Five dock items plus a raised center action may be tight at 320px and can cover lower content if page padding is insufficient. Verify safe-area clearance, keyboard and chatbot overlap. |
| Doctor discovery and public profile | Responsive doctor cards and filters; global patient dock remains available. | Specialty chips and controls may wrap into a tall filter block. Verify card action hierarchy, search keyboard behavior, and no content shift when avatars load. |
| Appointments and booking/payment | Mobile-focused booking modal and appointment actions exist; modal uses dynamic viewport sizing. | Payment status, retry, cancellation and rescheduling controls need full mobile flow checks. Ensure modal content remains scrollable when the keyboard opens and payment return URLs restore the correct appointment. |
| Telemedicine | Device checks and responsive call controls are present in source. | Must verify real iOS Safari camera/mic permissions, call controls, full-screen fallback, orientation, network recovery, and bottom-dock suppression during calls. No device result is claimed. |
| Prescriptions and records/timeline | Separate prescription and document views with responsive layouts. | Dense clinical details, PDF controls, and data tables need narrow-width and dynamic type checks. Signed private images/documents intersect with the service-worker image-cache risk above. |
| Lifestyle plans and tracking/fertility | Cards and tracking controls are generally responsive; safe-area utilities exist. | Long plan content and charts may create excessive scrolling; confirm chart labels and chart controls at 320–430px. Local-only tracking boundaries and offline messaging should be clear. |
| Family, billing, profile, AI hub | Existing portal routes and shared shell. | Billing tables, family permission controls, profile forms, and AI chat can become cramped. Validate horizontal overflow, keyboard avoidance, privacy of push previews, and persistent bottom-dock overlap. |

### Doctor portal

| Screens | Current design assessment | Mobile risks and recommendations |
|---|---|---|
| Dashboard and analytics | Shared doctor shell, dashboard cards and analytics routes. | Analytics charts and multi-column KPI cards need narrow-width visual checks; avoid relying on hover-only actions. |
| Appointments, requests, schedule | Navigation prioritizes operational workflows and mobile dock exists. | Calendar/schedule grids are likely to require horizontal scrolling or a mobile agenda view. Verify status actions and patient contact controls have adequate touch areas. |
| Patients and records | Patient-scoped header and chart tabs are implemented. | Dense clinical context is not ideal on phone; prioritize patient identity, allergy/alert visibility, and a single-column record flow. Avoid horizontal page overflow from data tables. |
| Telemedicine workspace | Purpose-built call workspace with mobile viewport/safe-area CSS. | High complexity; verify all camera/mic controls, notes drawer, call end confirmation, screen orientation and browser safe areas on iPhone Safari and Android Chrome. |
| Prescriptions and lifestyle-plan editors | Multi-field clinical editing workflows. | These are desktop-favored forms. On phones, preserve section order, save/publish affordance, validation summaries, and draft state through keyboard opening. Prefer tablet/desktop for lengthy authoring if the mobile workflow is not clinically safe. |
| Billing, reports, staff, profile, communications, AI | Existing route coverage. | Tables and multi-panel tools need responsive card/table alternatives and explicit touch-target review. Keep financial figures and patient identity readable without zooming. |

### Admin portal

| Screens | Current design assessment | Mobile risks and recommendations |
|---|---|---|
| Dashboard and analytics | Admin layout includes a mobile dock and responsive content padding. | Dense metrics and charts need reflow checks and clear priority ordering. |
| Verification, user/doctor management, patient details | Most list views use `overflow-x-auto` wrappers. | Horizontal scroll preserves data but is difficult to discover and operate on phones. Prefer compact operational cards for common actions and retain a clearly labelled full table for tablet/desktop. Keep verification evidence zoomable. |
| Revenue, refunds, payouts, ledgers | Financial screens use horizontally scrollable tables. | High-risk actions should not depend on a wide table row or tiny icon. Use explicit detail pages, visible status, and confirmation summaries; 768–1024px tablet may be the more suitable operational baseline. |
| Reports, CMS, specialties, templates, communications, audit logs, cron manager | Several screens use horizontally scrollable tabs/tables. | Admin is usable as a tablet-first control centre; do not force every workflow into phone layouts. Add compact status summaries and defer complex editing/reporting to tablet/desktop. |

## C. PWA technical assessment

| Area | Source finding | Assessment |
|---|---|---|
| Manifest | Vite PWA config defines name/short name, `standalone`, start URL `/`, scope `/`, portrait orientation, theme/background colors, categories, four shortcuts, 192/512 standard and maskable icons. `index.html` includes mobile-web-app and Apple standalone metadata and an Apple touch icon. | Strong source configuration. Actual browser installability and icon rendering are not verified in an installed browser. Check icon safe-zone artwork, file validity and iOS home-screen rendering. |
| Registration | `src/main.jsx` calls `setupPWA()`; Vite plugin uses `injectManifest` and prompted registration. | Registration is present. Production install/update behavior not device-tested. |
| Update | `onNeedRefresh` shows a custom Update/Dismiss toast and invokes `updateSW(true)` only on user action. | User-confirmed activation avoids an abrupt active session restart. Validate keyboard focus, accessibility and toast display with new service-worker versions. |
| Navigation offline | Workbox precaches build assets and provides an app-shell navigation fallback. | This can render the shell offline, but does not provide authenticated healthcare data or a complete offline workflow. |
| API/socket cache | `/api` and `/socket.io` are `NetworkOnly`. | Correct privacy direction; offline requests will fail and UI recovery behavior must be checked. |
| Images | A broad route caches all image destinations with stale-while-revalidate, plus `/brand/`. | **P0 risk:** signed private storage/document images can be stored in CacheStorage. Scope runtime caching to known public assets; prove private paths are excluded and clear prior runtime caches on logout/account switch. |
| Logout/account switch | Worker has a `CLEAR_CACHES` message handler. No client caller was found in the inspected `src/` tree. | Cache clearing is not wired. Even after narrowing image rules, test account switching and logout with an installed PWA. |
| Install UX | `IosInstallPrompt` tells iOS users to add from Safari and persists dismissal. `onOfflineReady` only logs to console. | Prompt can appear in non-Safari iOS browsers, has no visible offline-ready state, and its “full offline access” claim is inaccurate. Use browser-aware copy and describe offline capability precisely. Android install prompt path needs actual install testing. |
| Asset cache/CDN | Vercel config gives hashed assets immutable one-year cache and HTML/SW/manifest revalidation. Static build enforces `VITE_API_URL`; Nest source enables HTTP compression. | Source configuration is favorable; deployed headers/env and transfer behavior are not checked. |
| PWA precache weight | Last observed build precached about 4.14 MB across 162 entries. | Measure cold install over mobile network; avoid eagerly precaching route-only assets if not required for app-shell startup. Do not optimize by removing clinically necessary workflows. |

## D. Responsive viewport report

**No requested viewport was rendered or device-tested.** There is no browser automation/device emulation available in the current checkout. Therefore each viewport below is **Not tested**, not “pass” or “fail.” Source uses Tailwind's standard responsive breakpoints and many mobile-specific classes, but source inspection cannot establish that layouts fit.

| Viewport | Status | Highest-risk areas to check |
|---:|---|---|
| 320px | Not tested | Patient/admin bottom dock labels, filter chips, chart labels, modal actions, topbar controls |
| 360px | Not tested | Dock width, appointment cards, form keyboard states |
| 375px | Not tested | iPhone-sized dialogs, safe-area and call controls |
| 390px | Not tested | Patient records, dashboard content and chatbot overlap |
| 414px | Not tested | Large phones, bottom actions and chart reflow |
| 430px | Not tested | Large phone call and doctor queue screens |
| 768px | Not tested | Tablet sidebar transition, two-column layouts, table/card breakpoints |
| 1024px | Not tested | Admin tables, desktop nav transition and consultation workspace |

Suggested device pass: Chrome responsive emulation at all eight widths, followed by real Android Chrome and iPhone Safari checks for install, PWA standalone, keyboard/viewport, notifications, camera/mic and offline recovery.

## E. Consistency, accessibility, and mobile behavior

- Global CSS defines HealNari brand tokens, global focus-visible outlines, 150ms interaction transitions, touch-action manipulation, iOS momentum scrolling, safe-area helpers and reduced-motion rules.
- Role navigation includes bottom docks; patient has Home, Appointments, Specialists, Tracking and Vault. This supports frequent patient tasks but omits direct prescription, profile and billing access from the dock; the drawer remains necessary. Doctor/admin dock contents should be checked for role-specific task priority, not expanded indiscriminately.
- `index.html` uses `viewport-fit=cover` and allows user scaling. Safe-area CSS exists, but actual notch/home-indicator spacing is unverified.
- Several controls use small icon-only dimensions (commonly 36–40px) and several dense list rows use 9–12px labels. Some are below the common 44px touch target recommendation or need contrast/readability verification. Code-level class sizes are evidence of risk, not proof of WCAG failure.
- Reduced motion is handled globally, but page transitions, loaders, floating docks, and modals must be validated under system reduced-motion settings.
- Global smooth scroll can feel slow or unexpected for some interactions; audit anchor navigation and user preference on device.
- The global `overflow-x: clip` can mask the visual symptom of overflow without making clipped content usable. Verify each screen at narrow widths and use contained horizontal scrolling only where intentional.
- A PWA push preview can expose notification copy on a lock screen. Review all event bodies for reproductive/clinical data; this audit did not inspect every event payload for content.

## F. Performance report

No LCP, INP, CLS, memory, startup time, or mobile network measurements are available. The last repository build artifact audit recorded shared CSS at 266.88 KB raw / 35.98 KB gzip, Recharts at 420.25 KB / 120.26 KB gzip, and a roughly 4.14 MB precache. Route chunks are split, but mobile route transfer and rendering still need a browser trace.

Likely measurement targets: landing LCP and hero image; dashboard startup and global CSS; chart routes at 3G throttling; modal INP with low-end CPU; CLS from avatar/font loading; PWA cold-install precache bytes; service-worker cache size after profile and document views.

## G. Prioritized roadmap

| Priority | Recommendation | Reason / acceptance evidence |
|---|---|---|
| **P0** | Restrict service-worker runtime image caching and wire tested logout/account-switch cleanup. | Demonstrate private signed storage URLs are never persisted in CacheStorage; prove old account images do not remain after logout/switch. |
| **P0** | Correct iOS install/offline copy. | Prompt only in supported context and describe shell/static offline behavior accurately; test installed and browser modes. |
| **P1** | Run responsive UI checks at the eight specified viewport widths, then Android Chrome/iPhone Safari. | Record screenshots, overflow/touch/keyboard findings and retest after fixes. |
| **P1** | Prioritize patient and doctor mobile journeys: discovery → booking/payment → appointment → video → prescription. | Complete with one-hand reach, no obscured primary actions, accurate pending/error states and device permission recovery. |
| **P1** | Create mobile/card alternatives for admin high-value verification/refund/payout workflows; designate complex CMS/reporting as tablet/desktop workflows. | Avoid horizontal table-only critical actions on phones; confirm audit/detail actions remain legible. |
| **P2** | Measure cold/warm mobile performance and audit precache contents. | Publish CWV and route transfer results by device/network before changing CSS splitting or chart dependencies. |
| **P2** | Accessibility pass on touch sizes, text zoom, keyboard, focus order, contrast, screen reader names and reduced motion. | Record WCAG-oriented test results with actual browser/device evidence. |
| **P3** | Consider install lifecycle refinements and pull-to-refresh only where a native-like gesture adds value. | Avoid adding gestures or animation without a defined task benefit. |

## H. Screen design direction

- **Patient:** keep the five-item dock for high-frequency tasks, with the drawer for secondary records/account pages. Keep next appointment and next safe action above the fold. Use full-width, single-column booking/payment sheets and always reserve space above the floating dock.
- **Doctor:** make queue, patient context, and Join/Complete actions the first mobile layer. Keep chart context available in a collapsible panel during calls; make long prescription and plan authoring a tablet-friendly guided form.
- **Admin:** use phone cards for verification/refund/payout status and action entry, not tiny compressed tables. Retain wide financial reconciliation, audit logs and CMS editing as tablet/desktop experiences with clear responsive messaging.
- **Public:** reduce stacked hero/CTA height, maintain readable content measure, and keep doctor search controls available without consuming the whole initial viewport.
- **Design system:** retain botanical clinical colors and typography; standardize minimum control height, form spacing, modal header/footer behavior, empty/error states, safe-area padding and reduced-motion behavior before broader visual polish.

## Exit criteria for Phase 1

This source audit is complete. The visual/device portion is incomplete by evidence because browser/device preview was unavailable; no viewport pass is claimed. The code-change phase has not started. The next implementation decision should begin with the P0 service-worker privacy issue, followed by explicit approval of the P1 mobile navigation/screen redesign direction and browser/device access for verification.

## Implementation follow-up (approved by user, 2026-12-22)

The user approved implementation after this audit. Source changes now:

- Restrict service-worker image runtime caching to same-origin `/brand/` and `/generated/` paths. Cross-origin signed storage images and all API/socket responses are excluded.
- Delete the old broad `healnari-images` cache at worker activation and include it in runtime-cache cleanup.
- Send a runtime-cache clear message on logout and when signing into a different account. The cleanup preserves Workbox's app-shell precache.
- Show an accessible offline-ready notice that clarifies appointments, records, payments and consultations still need a connection.
- Limit the iOS add-to-home-screen notice to Safari-like iOS contexts, detect standalone mode via both display-mode and iOS navigator state, and remove the incorrect “full offline access” promise.
- Set all three mobile dock links to at least 44px minimum height and width.
- Add a readable mobile card view for doctor-specific payout history, while retaining the detailed desktop table.

The P0 implementation has source/build validation only. An installed-browser test proving old CacheStorage contents are removed and private signed images never enter CacheStorage is still required. The wider viewport screenshots, native-device checks, and remaining admin table-to-card redesigns are still unverified/unimplemented because no browser/device renderer is available in this environment. Do not mark the full mobile roadmap complete until those checks and remaining responsive screen work are finished.

## Six requested areas — status

| Area | Implemented in this pass | Still needed for closure |
|---|---|---|
| 01 Visual mobile experience | Payout history now has phone cards; touch target sizing improved in each role dock. Existing audit catalogs screen-level risks. | Render every screen at requested widths and fix verified layout defects; authenticated screenshots/device access required. |
| 02 App-like navigation | Existing role-specific docks/drawers retained; dock links now meet 44px minimum dimensions. | Validate reachability, overlap, active state and screen-reader behavior at 320–430px and with keyboard open. |
| 03 PWA functionality | Cache scope, old-cache purge, runtime cleanup, install copy and offline-ready feedback fixed. Manifest/update configuration retained. | Verify actual install flows and update activation on Android Chrome and iOS Safari. |
| 04 Patient and doctor workflows | No business logic or clinical workflow behavior changed in this mobile pass; existing API and call behavior is preserved. | Complete end-to-end mobile booking, payment return, join/reconnect, prescription and plan flows with sandbox/test identities. |
| 05 Mobile performance | Production build still succeeds; route chunks and manifest generation remain intact. | Capture Web Vitals and cold/warm route transfer on target devices; review 4.14 MB precache before tuning it. No performance gain is claimed. |
| 06 Security and offline behavior | Private/cross-origin images excluded from service-worker runtime caching; logout/account switch clears runtime caches; API/socket remain network-only; offline notice states limits. | Validate CacheStorage before/after logout and account switch in installed browser; test failed network/retry UI across clinical screens. |

Headless Chrome was found on the workstation, but its request to the local Vite server failed with `ERR_NETWORK_ACCESS_DENIED`, and no screenshot artifact was produced. The Vite server was stopped afterward. This leaves the visual and device-specific acceptance items open; no source-only inference is recorded as a viewport pass.
