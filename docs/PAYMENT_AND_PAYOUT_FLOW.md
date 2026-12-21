# HealNari — Payment, Commission & Payout Flow (`docs/PAYMENT_AND_PAYOUT_FLOW.md`)

```mermaid
sequenceDiagram
    participant P as Patient UI
    participant API as NestJS Billing API
    participant CF as Cashfree PG
    participant DB as Supabase DB

    P->>API: POST create payment order
    API->>DB: Resolve doctor fee & commission_rate (fallback GLOBAL)
    API->>CF: Create server-side order (authoritative amount)
    CF-->>P: Checkout session
    P->>CF: Completes payment
    CF->>API: POST /api/billing/webhook/cashfree (raw body + HMAC)
    API->>API: Verify HMAC-SHA256 against req.rawBody
    API->>DB: Record verified payment (idempotent) & confirm appointment
    Note over API,DB: ₹1,000 fee → ₹100 commission (10%) + ₹900 doctor share
    API->>DB: getAvailableBalance() excludes offline cash & failed payouts
    API->>DB: requestPayout() with idempotency check (safe requested_at/created_at)
```

## Safeguards Enforced
- Frontend never promotes an appointment to `Upcoming`/`Paid` on checkout close.
- Manual offline cash charges (`cf_order_id IS NULL`) never inflate platform-withdrawable doctor balances.
- AI subscription upgrades & credit top-ups verify `user.id` ownership and halt on amount/currency mismatch.
- Payout reconciliation flags `outstandingPayable > 0.01` as `'DISCREPANCY'`.
