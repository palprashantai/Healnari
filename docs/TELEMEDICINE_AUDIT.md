# HealNari telemedicine audit and implementation notes

**Reviewed:** 2026-12-22  
**Scope:** current React doctor/patient call experience, NestJS telemedicine API and Socket.IO signaling, appointment status integration, and WebRTC hook.

## Existing architecture

```mermaid
sequenceDiagram
  participant P as Patient portal
  participant A as Appointment API / database
  participant D as Doctor portal
  participant S as Authenticated Socket.IO signaling
  participant W as WebRTC peer connection
  participant R as Clinical records APIs

  P->>A: Join paid video appointment
  D->>A: Claim appointment / set In Progress
  P->>S: Authenticate and request call:join(appointmentId)
  D->>S: Authenticate and request call:join(appointmentId)
  S->>A: Verify owner, video type, payment and eligible status
  S-->>P: Room role / peer presence
  S-->>D: Room role / peer presence
  P->>S: SDP offer / ICE candidates
  S-->>D: Relay signaling only
  D->>S: SDP answer / ICE candidates
  S-->>P: Relay signaling only
  P<<->>D: Direct WebRTC audio/video (STUN/TURN)
  D->>R: Save clinician notes and explicitly entered prescriptions/labs
  D->>A: Complete appointment after clinical saves succeed
  D->>S: call:end after authoritative completion
  S->>A: Mark consultation session completed
  S-->>P: Doctor-ending event; patient refreshes records
```

The backend relays signaling; media is peer-to-peer. ICE credentials come from the authenticated `/telemedicine/ice-servers` API, with public STUN fallback when Metered TURN is unavailable. Both portals use `src/hooks/useWebRTCCall.js`.

## Audit findings and changes

| Area | Finding | Change in this pass | Remaining validation |
|---|---|---|---|
| Room authorization | Room join previously accepted any non-cancelled/non-done status, including unpaid/soft-deleted appointments. | Room join now requires a non-deleted, paid video appointment in Upcoming, Waiting or In Progress, with patient/doctor ownership. Database authorization errors are surfaced. | Verify payment linkage against staging Cashfree records and deployed schema. |
| Signaling origin | Call gateway had wildcard CORS. | Replaced wildcard with configured `FRONTEND_URL` origins and local/deployed app origins. | Confirm production `FRONTEND_URL` contains every deployed patient/doctor origin and no unintended host. |
| Token handling | Gateway accepted query-string bearer tokens. | Socket authentication now reads the Socket.IO auth payload only. | Exercise expired/revoked tokens against deployed socket gateway. |
| Completion permission | Any joined participant could emit `call:end`, before the appointment was completed. | Only the assigned doctor can conclude, and only after the appointment record is `Done`; successful completion updates the session row before notifying the patient. | Verify session update and appointment completion consistency in staging. |
| Session persistence | Join/connect database failures were swallowed and could leave the UI showing a call while status was missing. | Join fails visibly if session persistence fails; connection persistence failures are logged and surfaced. | Provider/database failure injection and operator recovery path. |
| Duration | Heartbeat trusted a browser-supplied elapsed seconds value and swallowed database failures. | Duration is derived from server time since the persisted session start, kept monotonic, and persistence failures return an error. | Simultaneous patient/doctor heartbeat behavior and disconnect accounting require staging tests; this is elapsed session time, not proof of continuous media. |
| Draft privacy | Patient participants could read the doctor-only consultation draft endpoint. | Draft retrieval now requires the doctor role and appointment relationship. | API authorization test in staging and audit all clinical draft routes. |
| Clinical finalization | Doctor flow synthesized a prescription when no medication was entered and swallowed clinical note/prescription/lab save errors before marking the appointment complete. Structured diet/activity content was only sent as a notification rather than saved as a plan. | No placeholder prescription is created; note, explicit medication, lab and plan persistence errors prevent finalization. Prescription grouping uses the appointment UUID for retry idempotency. Structured diet/activity guidance creates or publishes the existing appointment-linked lifestyle plan, and conflicting already-published plans are not overwritten. Notification copy does not claim a prescription was necessarily issued. | Confirm doctor UI draft types map to final prescriptions and lifestyle plans through the existing records modules. |
| Patient completion message | Patient UI claimed prescription and notes were ready immediately on call end. | Copy now says issued records appear when available and links to records. | Browser check that record refresh reflects actual backend state. |
| Reconnection | Socket disconnect/error state was not surfaced locally. | Local UI now enters a reconnecting state and reports exhausted signaling retries. Production debug logging is disabled. | Real Wi-Fi/mobile switching, mobile Safari, and TURN fallback tests. |
| Waiting-room entry | Patient waiting status update could fail silently while the call UI proceeded. Doctor pre-join displayed fixed “camera ready” claims without checking devices. | Patient enters the room only after the waiting-state API succeeds; doctor now gets the same real camera/microphone preview and status check before starting. Unsupported media APIs show an actionable error. | Verify camera/microphone denial, busy-device and supported mobile browser behavior. |

## Current state model

- Appointment is the authoritative lifecycle record: `Upcoming` → `Waiting` / `In Progress` → `Done`; cancellation and no-show remain appointment policy states.
- `consultation_sessions` tracks room presence, connection status, start time, duration and draft metadata.
- SDP/ICE messages are ephemeral signaling events, not clinical records.
- Clinical notes, prescriptions and lifestyle plans remain separate records linked by patient/doctor/appointment context. No recording is started by this implementation.
- “Connected” in the portal is based on the browser peer connection state. Heartbeat duration is server-bounded by the connection start time but cannot prove media was continuously flowing.

## Production blockers / limits

1. No configured staging Supabase, Cashfree, Metered TURN, notification provider, or two-peer test devices were available. No real network, TURN, mobile Safari, permission-denial, or reconnection claim is made.
2. The source has no checked-in migration defining `consultation_sessions` / `consultation_events`; the deployed shape and constraints must be confirmed before rollout. Current code expects one session per appointment.
3. The pre-join check tests camera/microphone permission and preview, but it does not test end-to-end network reachability. Camera device switching and explicit speaker selection are not implemented in the shared hook.
4. Doctor join/queue lifecycle changes appointment status through the appointment API before media is connected. A browser refresh or failed media setup can therefore leave an appointment `In Progress`; staging must verify the existing recovery/no-show/reset policies before changing them.
5. Patient-triggered leave and network disconnects are not completed consultations. Doctor finalization is still required to save clinical artifacts and transition the appointment to Done.
6. Notification copy and delivery for doctor-ready, peer-waiting and provider failures are not demonstrated as idempotent end-to-end events.
7. Add production monitoring for room authorization failures, failed session writes, TURN credential failure, signaling reconnect exhaustion and finalize errors, correlated by a non-PHI request/session ID.

## Tests added and required

- Added gateway unit coverage that a patient cannot conclude a call, an unpaid appointment cannot create a room, and a doctor cannot notify call completion before the appointment record is Done.
- Local build/unit tests can validate code paths only. Release testing still needs synthetic patient/doctor accounts and browser/device checks for successful two-party join, media controls, no-show/cancel, expired token, cross-patient access, duplicate tab, reconnection, TURN relay, note/prescription save failure and session/appointment completion parity.
- Do not record real consultations in QA. Recording remains absent and must not be enabled without explicit consent and approved retention/access policy.
