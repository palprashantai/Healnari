# HealNari — System Architecture (`docs/ARCHITECTURE.md`)

```mermaid
flowchart TB
    subgraph Client ["Frontend (React 18 + Vite + PWA)"]
        P["Patient Portal"]
        D["Doctor Portal"]
        A["Admin Portal"]
        SEO["28 Prerendered SEO Pages"]
    end

    subgraph API ["Backend (NestJS 11 — vision/src/)"]
        AUTH["AuthModule (Supabase JWT + Reset Password)"]
        APPT["Appointments & Doctors Modules"]
        BILL["BillingModule (Cashfree HMAC + Ledger + Payouts)"]
        REC["RecordsModule (Rx + LifestylePlans + Crons)"]
        TELE["TelemedicineModule (CallGateway WebRTC)"]
        AI["AiModule (ChatGateway + Subscriptions)"]
        ADM["AdminModule (KYC + Analytics + CMS)"]
    end

    subgraph Infra ["External / Data Layer"]
        SB["Supabase PostgreSQL + Auth + Private Storage"]
        CF["Cashfree PG & Webhooks"]
        WM["Metered / WebRTC"]
        WP["Web Push & Email Templates"]
    end

    Client -->|"REST (ValidationPipe forbidNonWhitelisted)"| API
    Client -->|"Socket.IO (Authenticated Handshake)"| TELE
    Client -->|"Socket.IO"| AI
    API --> SB
    BILL --> CF
    TELE --> WM
    REC --> WP
```

## Key Architectural Guarantees
- **Global Strict Validation:** `whitelist: true, transform: true, forbidNonWhitelisted: true` — frontend payloads only send DTO-allowed properties.
- **Care-Relationship RBAC:** Verified doctors can only read/write PHI for patients with an appointment or `created_by_doctor_id` link.
- **Dual Clinical Document Separation:** `prescriptions` (immutable medical Rx + SHA-256 PDF) and `lifestyle_plans` (wellness plans + goals PDF) are independent records sharing `patient_id` & `appointment_id`.
