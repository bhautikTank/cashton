# CashTon Backend Technical Overview & Pre-Integration Handoff

> **CRITICAL PROJECT CONTEXT — PRE-INTEGRATION PREPARATION ONLY**  
> This documentation package is a **knowledge-sharing and architectural preparation reference** for the CashTon frontend team. **THIS IS NOT AN APPROVAL TO BEGIN FRONTEND-BACKEND INTEGRATION.**  
> CashTon's backend still has remaining HTTP route verification gaps, missing user/catalog endpoints (`GAP-02`–`GAP-08`, parts of `GAP-09`), uncommitted local changes (`IN DEVELOPMENT` — Phase 9.1 + Phase 13 Bank-Transfer-Only Payout Redesign + Security Audit Remediation `AUD-01`–`AUD-12`), and owner sign-off gates before integration may begin.  
> **Restrictions:** Do NOT connect frontend components to live backend APIs yet, do NOT modify frontend code for integration, do NOT run frontend-backend integration tests, and do NOT treat `PROPOSED` APIs as approved contracts.

---

## Companion Documentation Package

1. **[API_ENDPOINT_REFERENCE.md](./API_ENDPOINT_REFERENCE.md)** — Separately documents all `50` `IMPLEMENTED` frontend/admin-facing route files, `8` `INTERNAL ONLY` cron/webhook route files (with exact verification status & test scope), and remaining `NOT IMPLEMENTED` / `PROPOSED` future drafts.
2. **[API_EXAMPLES.md](./API_EXAMPLES.md)** — TypeScript interfaces, reference `apiFetch` pattern, and 100% synthetic JSON request/response examples verified from handlers and Zod schemas.
3. **[FRONTEND_API_MAPPING.md](./FRONTEND_API_MAPPING.md)** — Maps planned screens against implemented vs missing APIs, plus an audit of existing placeholder `cashton/app/` files.
4. **[FRONTEND_INTEGRATION_GAPS.md](./FRONTEND_INTEGRATION_GAPS.md)** — Detailed registry (`GAP-02`–`GAP-11`, with `GAP-01` & Admin Payout Detail in `GAP-09` now implemented) of `NOT IMPLEMENTED` / `PLANNED` / `PROPOSED` endpoints requiring backend design approval.
5. **[FRONTEND_INTEGRATION_CHECKLIST.md](./FRONTEND_INTEGRATION_CHECKLIST.md)** — Strictly splits **Part I (Safe Offline Frontend Prep)** from **Part II (Blocked Backend & Security Gates)**.

---

## Documentation Status Labels Used Across This Package

| Label | Definition |
| --- | --- |
| `IMPLEMENTED` | Route handler, schema, and domain service exist in backend source code. |
| `TESTED` | Backed by automated tests in `cashton/scripts/` (exact test scope & suite cited). |
| `PARTIALLY TESTED` | Partial coverage only (e.g., DB/service layer OR HTTP `401`/`403` RBAC tested, while full HTTP route happy path or live external API is unverified). |
| `NOT VERIFIED` | Code exists, but automated verification evidence is absent or insufficient. |
| `IN DEVELOPMENT` | Uncommitted workspace work or incomplete feature awaiting commit/deployment/review. |
| `PLANNED` | Scoped for a future development phase (e.g., Phase 10/11 admin/user UIs or post-MVP work). |
| `NOT IMPLEMENTED` | No implementation currently exists in backend code. |
| `INTERNAL ONLY` | Server-to-server cron, webhook, encryption, notification, or ledger internals never exposed to browser JS. |
| `PROPOSED` | Suggested future API contract requiring explicit backend architect & owner approval. |

> **Current Repo & Deployment Snapshot (Verified):**  
> - **Committed `main` (`89b79a5`):** Deployed on `https://cashton.vercel.app` (Phases 0–9 baseline).  
> - **Local Workspace (`IN DEVELOPMENT`, uncommitted, awaiting commit/push/deploy approval):**  
>   - **Phase 9.1:** Notification reliability hardening (`GET/POST /api/cron/retry-notifications`, `CASHBACK_HOLD_RELEASED` dispatch on hold release, `PROCESSING`/`PERMANENT_FAILURE` states on `NotificationLog`).  
>   - **Phase 13 + Security Remediation (`AUD-01`–`AUD-12`):** **Bank-transfer-only payout redesign** (deprecated UPI disabled by default via `ENABLE_LEGACY_UPI_PAYOUTS`, mandatory Indian PAN + Bank Account + IFSC, HMAC-SHA256 blind indexes on `panHash`/`bankAccountHash` to block cross-account duplicates, 24h bank-change cooldown, 5-stage payout lifecycle `PENDING_VERIFICATION -> UNDER_VERIFICATION -> VERIFIED -> APPROVED -> CONFIRMED|FAILED`, 2-actor maker-checker `approvedByAdminId !== confirmedByAdminId` enforced across all roles including `SUPER_ADMIN`, `FINANCE` checker role, Admin Payout Details KYC queue `/api/admin/payout-details*`, Excel-safe CSV batch export + `PayoutExportLog`, and IST business-hour SLA cron `/api/cron/payout-sla`).  
>   - **Database State:** All `18` Prisma migrations (including `20261130150000`, `20261201170000`, `20261201170100`, `20261202110000`) are applied in production Supabase Postgres and local Prisma Client `7.10.1` is regenerated; live service/DB tests pass against production Postgres (`test-payout-redesign.mjs` `11/11`, `test-phase9-notifications.mjs` `8/8`, QA Disciplines `1`, `3`, `4`, `6`, `8`), while code deployment & post-deploy HTTP verification remain pending approval.

---

## 1. Executive Overview & System Architecture

CashTon is an affiliate cashback and rewards platform structured as a **Next.js 16 App Router** full-stack codebase targeting **Vercel**, backed by **Supabase** (Auth + PostgreSQL), **Prisma 7** (`@prisma/adapter-pg`), and **Resend** (transactional emails).

### High-Level Architecture

```mermaid
flowchart TB
    Browser["Frontend App (Future / Placeholder UI Today)"]
    Proxy["Next.js proxy.ts (Supabase SSR Cookie Refresh)"]
    API["Next.js Route Handlers (/app/api/**)"]
    Services["Domain Services (/src/modules/**)"]
    SupabaseAuth["Supabase Auth (Cookie SSR)"]
    DB["Supabase Postgres (Strict RLS Deny-All on anon/authenticated)"]
    Resend["Resend REST API (Email Only)"]
    Networks["Affiliate Networks (Cuelinks, Admitad, Generic, Flipkart API)"]
    Cron["Vercel Cron (Bearer CRON_SECRET)"]

    Browser -->|Future HttpOnly Cookie Requests| Proxy
    Proxy --> API
    API --> SupabaseAuth
    API --> Services
    Services -->|postgres/prisma rolbypassrls=true| DB
    Services -->|Post-Commit Non-Blocking| Resend
    Resend -.->|NotificationLog Audit & Retry| DB
    Networks -->|INTERNAL ONLY Webhooks/Polling| API
    Cron -->|INTERNAL ONLY Crons| API
```

### Target Cashback & Payout Lifecycle

```mermaid
sequenceDiagram
    participant U as User Browser
    participant API as Next.js /api
    participant DB as Postgres Ledger
    participant Ext as Merchant / Network
    participant Adm as Admin

    U->>API: POST /api/deals/[slug]/click
    API->>DB: Create AffiliateClick (TRACKED)
    API-->>U: 201 { clickId, redirectUrl: /api/go/clk_... }
    U->>API: GET /api/go/clk_...
    API->>DB: Update status = REDIRECTED
    API-->>Ext: 307 Redirect (SSRF-safe URL + clickId)

    Ext->>API: INTERNAL ONLY Webhook/Poll (CONFIRMED)
    API->>DB: Tx: Campaign calc -> Cashback CONFIRMED -> offset OPEN debts -> credit heldBalance
    API-->>U: INTERNAL ONLY Post-commit email (CASHBACK_CONFIRMED)

    Note over API,DB: Hold window expires (default 30 days)
    API->>DB: INTERNAL ONLY Cron hold-release -> availableBalance (HOLD_RELEASED)

    U->>API: POST /api/users/payout-details (BANK + PAN, AES-256-GCM + blind index -> PENDING + 24h cooldown)
    Adm->>API: POST /api/admin/payout-details/[id]/verify (or /reject) -> VERIFIED
    Note over U,API: Requires VERIFIED bank+PAN, 24h cooldown elapsed, complete User profile, debtBalance = 0
    U->>API: POST /api/wallet/withdrawals { amount, payoutMethod: "BANK", idempotencyKey }
    API->>DB: Lock Wallet -> Debit availableBalance -> Create Payout (PENDING_VERIFICATION)
    Adm->>API: Admin Maker: start-verification -> verify -> approve (APPROVED)
    Adm->>API: Admin/Finance: POST /api/admin/payouts/export (audited CSV + SHA-256)
    Adm->>API: Finance Checker (distinct from approver): /confirm { utr } -> CONFIRMED (or /fail -> FAILED + PAYOUT_REFUND)
```

---

## 2. Tech Stack, Security Boundaries & `WHAT FRONTEND MUST NOT DO`

### Stack & Runtime (`cashton/package.json`, `cashton/next.config.ts`)
- **Runtime:** Next.js `16.4.6` (`cacheComponents: true`, `partialPrefetching: true`, `experimental.agentFeedback: true`), React `19.3.0`, Tailwind CSS `4.3.3`, TypeScript, Zod `4.6.7`.
- **Database & Auth:** Prisma `7.10.1` (`@prisma/adapter-pg`), `@supabase/ssr` `0.12.7`, `@supabase/supabase-js` `2.119.0`.
- **Security Headers (`next.config.ts`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, and HSTS in production.

### Environment Split
- **Public (`NEXT_PUBLIC_*` only):** `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
- **Server-Only Secrets & Operational Flags (NEVER expose to frontend):** `DATABASE_URL`, `PAYOUT_ENCRYPTION_KEY`, `PAYOUT_ENCRYPTION_KEY_V2`, `PAYOUT_ENCRYPTION_ACTIVE_KEY_VERSION`, `PAYOUT_INDEX_HMAC_KEY`, `PAYOUT_WEBHOOK_SECRET`, `ENABLE_LEGACY_UPI_PAYOUTS`, `PAYOUT_DETAILS_COOLDOWN_HOURS`, `PAYOUT_SLA_HOURS`, `PAYOUT_SLA_HOLIDAYS`, `CRON_SECRET`, `RESEND_API_KEY`, `RESEND_API_BASE_URL`, `EMAIL_FROM`, `RESEND_FROM_EMAIL`, `ADMIN_ALERT_EMAILS`, `ADMIN_LARGE_WITHDRAWAL_THRESHOLD`, `CONVERSION_INGESTION_ENABLED_PROVIDERS`, `GENERIC_WEBHOOK_SECRET`, `ADMITAD_POSTBACK_SECRET`/`ADMITAD_WEBHOOK_SECRET`, `CUELINKS_POSTBACK_SECRET`/`CUELINKS_WEBHOOK_SECRET`, `FLIPKART_POLLING_ENABLED`, `FK_AFFILIATE_ID`, `FK_AFFILIATE_TOKEN`, `FLIPKART_API_BASE_URL`, `HOLD_BACK_DAYS_DEFAULT`, `HOLD_BACK_DAYS_<PROVIDER>`.

### Critical Rules — What Frontend Must NOT Implement Independently
1. **No Live Integration Yet:** Prepare UI components, types, and local mocks only. Do not connect live frontend workflows or run frontend-backend E2E integration until remaining backend phases and verification gates pass.
2. **No Direct Supabase Data Queries:** PostgREST `anon` and `authenticated` roles are locked by `RESTRICTIVE` deny-all RLS policies across all `16` public tables. Never call `supabase.from("...")` from browser code; all data goes exclusively through `/api/*`.
3. **Never Calculate Financial Totals Client-Side:** Never compute cashback rates, campaign caps, `ROUND_HALF_UP` rounding, hold-release dates, FIFO debt offsets, cooldown expiries, or wallet balances as truth in UI state.
4. **Never Bypass Outbound Click Tracking:** Never navigate directly to `deal.affiliateUrl`. Always execute `POST /api/deals/[slug]/click` and direct users to `/api/go/[clickId]`.
5. **Never Implement Client-Side Role/Privilege Enforcement:** Client role checks (`user.role`) are only for conditional menu visibility (`ADMIN`, `FINANCE`, `SUPER_ADMIN`); real RBAC runs exclusively in `requireAuth()`, `requireAdmin()`, `requireFinanceChecker()`, and `requirePayoutOps()`.
6. **Never Store or Decrypt Payout Secrets Client-Side:** Bank account numbers, PAN numbers, and deprecated UPI IDs are encrypted (`v1:...` / `v2:...` AES-256-GCM) and blind-indexed (`HMAC-SHA256`) server-side; browser/user endpoints only receive masked values (`accountNumberMasked`, `panMasked`, `upiIdMasked`). Bank transfer CSV exports are strictly server-generated for `ADMIN`/`FINANCE`/`SUPER_ADMIN`.
7. **Never Call `INTERNAL ONLY` Endpoints:** Browser code must never call `/api/cron/*` or `/api/webhooks/*` or store `CRON_SECRET` / webhook secrets.

---

## 3. Complete Backend Module Breakdown & Honest Readiness Status

| Module | Source Path | Classification & Test Scope | Key Rules & Notes |
| --- | --- | --- | --- |
| **Auth** | `src/modules/auth/auth.service.ts` | `IMPLEMENTED`, `TESTED` *(register/login/me/logout tested across `test-runner`, `2-integration`, `comprehensive-security`; Phase 9.1 welcome await `IN DEVELOPMENT`)* | Hardcodes `USER` role, normalizes Indian mobile to `+91XXXXXXXXXX`, returns `requiresEmailVerification`. Password reset & verification resend are `NOT IMPLEMENTED` (`GAP-06`). |
| **Users** | `src/modules/users/user.service.ts` | `IMPLEMENTED`, `TESTED` (`test-runner`, `2-integration`, `5-security`) | `GET` & `PATCH /api/users/profile` allow editing `name` and `mobileNumber` only (`email`/`role` immutable; `409` on duplicate mobile). |
| **Merchants** | `src/modules/merchants/merchant.service.ts` | `IMPLEMENTED`, `TESTED` *(public GETs, admin GET/POST/DELETE in `chaos-security`, `2-integration`, `test-phase5/6/7`; `PATCH /api/admin/merchants/[id]` HTTP route `NOT VERIFIED`)* | Public routes filter `isActive: true` and match `id` or `slug`. Admin `DELETE` soft-deactivates (`isActive = false`). |
| **Deals & Coupons** | `src/modules/deals/`, `src/modules/coupons/` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36, `7-chaos`) | Public reads enforce active offer + active merchant + valid `startDate`/`endDate`. `dealPrice <= originalPrice`. Neither model stores cashback % rates (`GAP-07`). Coupon click/usage tracking is `NOT IMPLEMENTED` (`GAP-08`). |
| **Affiliate Clicks & Redirects** | `src/modules/affiliate-clicks/` | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33) | Generates `clk_<48-hex>`, expands `{tid}`/`{clickId}`/`{subid}`, validates redirect URL against SSRF (`http`/`https`, blocks private/loopback/metadata IPs), `TRACKED -> REDIRECTED` (`307`). Process-local IP rate limiter (`60/min`) has scaling limitation. |
| **Campaign Engine** | `src/modules/campaigns/campaign.service.ts` | `IMPLEMENTED`, `TESTED` (`test-phase7.mjs` 31/31) | 4-level hierarchy (`Deal -> Merchant -> Network -> Global`, `priority DESC`), Decimal `ROUND_HALF_UP`, budget/order/user caps under `FOR UPDATE`, immutable `campaignSnapshot`. Public rate hint endpoint is `NOT IMPLEMENTED` (`GAP-07`). |
| **Conversions & Ingestion** | `src/modules/conversions/` | `IMPLEMENTED`, `TESTED` (`test-phase6` 41/41, `test-conversion-validation` 13/13) \| Webhooks/Polling `INTERNAL ONLY` | Kill-switch `CONVERSION_INGESTION_ENABLED_PROVIDERS` (`503` when disabled), 1MB limit (`413`), adapters for `GENERIC`, `CUELINKS`, `ADMITAD` (`PARTIALLY TESTED` / disabled by default), plus `FLIPKART` polling cron (`FLIPKART_POLLING_ENABLED`). Fallback cashback share = `70%` of commission if no campaign matches. Note `AdminConversionsQuerySchema` omits `NEEDS_CAMPAIGN_RULE`. |
| **Cashback & Hold-Back** | `src/modules/cashback/`, `src/modules/wallet/hold-back.service.ts` | `INTERNAL ONLY` & `IN DEVELOPMENT` *(DB logic `TESTED` in Phase 8.1; Phase 9.1 hold-release email `IN DEVELOPMENT`; user `GET /api/cashbacks` `NOT IMPLEMENTED`)* | `CONFIRMED` cashback enters `heldBalance` (default 30 days, env-overridable) after FIFO `OPEN` debt offset; cron `/api/cron/hold-release` moves matured holds to `availableBalance`. |
| **Wallet & Debts** | `src/modules/wallet/{wallet,debt}.service.ts` | `wallet/summary`: `IMPLEMENTED`, `TESTED` \| `withdrawals`, `admin/debts*`: `IMPLEMENTED`, `PARTIALLY TESTED` \| `/dispute`, `/api/wallet`: `IMPLEMENTED`, `NOT VERIFIED` | Tracks `availableBalance`, `heldBalance`, `debtBalance`, `totalPaidOut` + append-only `WalletTransaction` ledger. Reversal drains `held -> available -> CashbackDebt`. User `GET /api/wallet/debts` and `GET /api/wallet/transactions` are `NOT IMPLEMENTED`. |
| **Payouts** | `src/modules/payout/payout.service.ts`, `payout-csv.service.ts`, `payout-sla.service.ts`, `payout.config.ts` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service, 2-actor maker-checker, blind indexes, CSV formula neutralization, SLA business-hours & DB concurrency verified via `test-payout-redesign.mjs` 11/11 & `8-withdrawal-payout.mjs` 33/33 on production Postgres; new HTTP wrappers unisolated)* | **Bank-transfer-only** (`UPI` blocked with `400 LEGACY_UPI_DISABLED` unless `ENABLE_LEGACY_UPI_PAYOUTS="true"`). Requires full name + email + mobile + Bank Account + IFSC + individual PAN (`4th char === 'P'`), AES-256-GCM v1/v2 encrypted with fail-closed keys + HMAC-SHA256 blind indexes (`409 DUPLICATE_ACCOUNT` on duplicate PAN or same bank+account). Save resets to `PENDING`, starts 24h cooldown (`409 COOLDOWN_ACTIVE`), and blocks `409` while payout is active. Withdrawals (`INR 250–1,000,000`) start at `PENDING_VERIFICATION`; Admin Maker verifies/approves -> `APPROVED`; `requirePayoutOps` exports Excel-safe CSV (`PayoutExportLog` audit, `409 REEXPORT_CONFIRMATION_REQUIRED` unless `force: true`); `FINANCE`/`SUPER_ADMIN` Checker confirms (`{ utr }` -> `CONFIRMED`) or fails (`FAILED`), with 2-actor rule (`approvedByAdminId !== confirmedByAdminId`) strictly enforced even for `SUPER_ADMIN`. `/reject` requires `ADMIN`/`SUPER_ADMIN` (`FINANCE` forbidden). Live disbursement SDKs (`GAP-11`) remain `NOT IMPLEMENTED`. |
| **Notifications & Retries** | `src/lib/notifications/` | `INTERNAL ONLY`, `PARTIALLY TESTED` / `IN DEVELOPMENT` (`test-phase9-notifications` 8/8 on live Supabase; `/api/admin/notifications/test` & `/api/cron/payout-sla` verified manually pre-redesign; HTTP test script absent) | Post-commit Resend email delivery, partial unique `SENT` dedupe index, recipient masking, retry cron (`/api/cron/retry-notifications`), and IST business-hour SLA cron (`/api/cron/payout-sla`, `ADMIN_ALERT_PAYOUT_SLA_BREACH`). In-app inbox & admin log/requeue routes are `NOT IMPLEMENTED` (`GAP-09`). |

---

## 4. Database Schema, Relationships & Serialization Rules (`cashton/prisma/schema.prisma`)

```mermaid
erDiagram
    User ||--o| Wallet : owns
    User ||--o| PayoutDetails : configures
    User ||--o{ AffiliateClick : generates
    User ||--o{ Cashback : earns
    User ||--o{ Payout : requests
    User ||--o{ CashbackDebt : owes
    User ||--o{ PayoutExportLog : exports
    User ||--o{ NotificationLog : receives

    Merchant ||--o{ Deal : hosts
    Merchant ||--o{ Coupon : offers
    Merchant ||--o{ Campaign : targets
    Deal ||--o{ AffiliateClick : tracks
    Deal ||--o{ Campaign : targets

    AffiliateClick ||--o| Conversion : attributes
    Campaign ||--o{ Conversion : calculates
    Conversion ||--o| Cashback : produces

    Wallet ||--o{ WalletTransaction : records
    Wallet ||--o{ CashbackDebt : tracks
    Wallet ||--o{ Payout : funds
    Cashback ||--o{ WalletTransaction : ledger_ref
    Payout ||--o{ WalletTransaction : ledger_ref
    CashbackDebt ||--o{ WalletTransaction : ledger_ref
```

### All 15 Prisma Models & Exact Visibility

| Model | Key Fields | Sensitive / Internal Constraints & JSON Serialization |
| --- | --- | --- |
| `User` | `id`, `authUserId`, `email`, `name`, `mobileNumber`, `role` | Exposed sanitized via `/api/auth/me` & `/api/users/profile` (`role`: `USER \| ADMIN \| FINANCE \| SUPER_ADMIN`). |
| `Merchant` | `id`, `name`, `slug`, `description`, `websiteUrl`, `logoUrl`, `isActive` | Public APIs filter `isActive: true`. |
| `Deal` | `id`, `merchantId`, `title`, `slug`, `description`, `imageUrl`, `originalPrice`, `dealPrice`, `affiliateUrl`, `startDate`, `endDate`, `isActive` | `originalPrice`/`dealPrice` serialize as Decimal strings or `null`. **Frontend must not use `affiliateUrl` directly.** |
| `Coupon` | `id`, `merchantId`, `title`, `code`, `description`, `discountType`, `discountValue`, `minimumPurchase`, `maximumDiscount`, `usageLimit`, `startDate`, `endDate`, `isActive` | Decimal fields serialize as strings. `usageLimit` is not currently decremented (`GAP-08`). |
| `AffiliateClick` | `id`, `clickId` (`clk_...`), `userId?`, `dealId`, `merchantId`, `clickedAt`, `source`, `landingDestination`, `status` | Admin-only read endpoints; user-facing click history does not exist. |
| `Campaign` | `id`, `name`, `merchantId?`, `dealId?`, `network?`, `shareType`, `userShareValue`, `maxCashbackPerOrder?`, `maxCashbackPerUser?`, `maxCampaignBudget?`, `minOrderAmount?`, `startDate?`, `endDate?`, `isActive`, `priority`, `createdByAdminId?` | Admin CRUD only; Decimal fields serialize as strings. |
| `Conversion` | `id`, `provider`, `externalTransactionId`, `affiliateClickId?`, `userId?`, `merchantId?`, `dealId?`, `cashbackId?`, `campaignId?`, `shareType?`, `userShareValue?`, `orderAmount`, `commissionAmount`, `cashbackAmount`, `currency`, `status`, `convertedAt`, `rawPayload?`, `campaignSnapshot?`, `reconciliationNotes?` | Admin-only read/reconcile (`orderAmount`, `commissionAmount`, `cashbackAmount` formatted `.toFixed(2)`). |
| `Cashback` | `id`, `userId`, `merchantId?`, `amount`, `status`, `externalReferenceId?`, `description?`, `confirmedAt?`, `rejectedAt?`, `rejectionReason?`, `heldAmount`, `heldUntil?`, `holdReleased`, `reversedAt?`, `reversedAmount`, `reversalReason?` | Currently exposed only inside Admin conversion detail and aggregated totals in `/api/wallet/summary` (`GAP-02`). |
| `Wallet` | `id`, `userId`, `balance`, `availableBalance`, `heldBalance`, `debtBalance` | `/api/wallet/summary` returns `availableBalance`, `heldBalance`, `debtBalance`, `totalPaidOut` formatted `.toFixed(2)`. |
| `WalletTransaction` | `id`, `walletId`, `amount`, `type`, `category`, `cashbackId?`, `payoutId?`, `debtId?`, `idempotencyKey?`, `description` | Top 20 returned in `summary.recentTransactions` (`amount` `.toFixed(2)`). Full paginated list is `NOT IMPLEMENTED` (`GAP-04`). |
| `CashbackDebt` | `id`, `walletId`, `userId`, `amount`, `remainingAmount`, `status`, `idempotencyKey`, `originatingCashbackId?`, `originatingConversionId?`, `reason?`, `resolvedByAdminId?`, `resolvedAt?`, `notes?` | Admin list/resolve exist (`PARTIALLY TESTED`); user `/dispute` exists (`NOT VERIFIED`); user debt list is `NOT IMPLEMENTED` (`GAP-03`). |
| `PayoutDetails` | `id`, `userId`, `payoutMethod`, `accountHolderName?`, `encryptedAccountNumber?`, `bankAccountHash?`, `accountNumberLast4?`, `ifscCode?`, `bankName?`, `encryptedPan?`, `panHash?`, `panLast4?`, `upiId?` (encrypted), `encryptionKeyVersion`, `status`, `rejectionReasonCode?`, `rejectionReasonDetails?`, `verifiedByAdminId?`, `verifiedAt?`, `bankDetailsUpdatedAt?` | Ciphertext (`encryptedAccountNumber`, `encryptedPan`, `upiId`) and blind indexes (`bankAccountHash`, `panHash`) are **never** exposed in API responses; only masked fields (`accountNumberMasked`, `panMasked`, `upiIdMasked`) + `*Last4` are serialized. |
| `Payout` | `id`, `userId`, `walletId`, `amount`, `status`, `payoutMethod`, `destinationMasked`, `panLast4?`, `provider`, `providerReference?`, `utr?`, `idempotencyKey?`, `failureReason?`, `rejectionReasonCode?`, `processedByAdminId?`, `processedAt?`, `verifiedByAdminId?`, `verifiedAt?`, `approvedByAdminId?`, `approvedAt?`, `confirmedByAdminId?`, `confirmedAt?`, `exportedAt?`, `exportedByAdminId?`, `exportBatchId?`, `exportCount` | Defaults to `status: "PENDING_VERIFICATION"`. `listPayouts`/`getPayoutById` format `amount` `.toFixed(2)` & include `panMasked`; mutation endpoints return Prisma `Decimal` string `amount`. DB constraints enforce UTR non-empty on `CONFIRMED` and `approvedByAdminId <> confirmedByAdminId`. |
| `PayoutExportLog` | `id`, `batchCode`, `exportedByAdminId`, `payoutIds`, `rowCount`, `totalAmount`, `fileChecksum`, `notes?`, `createdAt` | Immutable server audit log per bank-transfer CSV export (`POST /api/admin/payouts/export`). Exposed via HTTP headers (`X-Export-Batch-Id`, `X-Export-Log-Id`, `X-Export-Checksum`, etc.). |
| `NotificationLog` | `id`, `userId?`, `type`, `recipient`, `referenceId`, `status`, `attemptCount`, `lastAttemptAt?`, `nextRetryAt?`, `claimedAt?`, `claimedBy?`, `providerMessageId?`, `errorCode?`, `errorMessage?`, `sentAt` | `INTERNAL ONLY` audit & retry queue (`PROCESSING`, `PERMANENT_FAILURE`, `CASHBACK_HOLD_RELEASED` Phase 9.1; `ADMIN_ALERT_PAYOUT_SLA_BREACH` Phase 13). |

---

## 5. All 16 Prisma Enums & State Transition Rules

```typescript
export type UserRole = "USER" | "ADMIN" | "FINANCE" | "SUPER_ADMIN";
export type PayoutMethod = "BANK" | "UPI"; // UPI deprecated & blocked by default (ENABLE_LEGACY_UPI_PAYOUTS="false")
export type PayoutStatus =
  | "PENDING_VERIFICATION"
  | "UNDER_VERIFICATION"
  | "VERIFIED"
  | "APPROVED"
  | "CONFIRMED"
  | "FAILED"
  | "REJECTED"
  | "PENDING"     // legacy compatibility
  | "PROCESSING"  // legacy compatibility
  | "PAID";       // legacy compatibility
export type PayoutRejectionReason =
  | "INVALID_IFSC"
  | "NAME_MISMATCH"
  | "ACCOUNT_NOT_FOUND"
  | "PAN_INVALID"
  | "PAN_NAME_MISMATCH"
  | "DUPLICATE_ACCOUNT"
  | "SUSPICIOUS_ACTIVITY"
  | "BANK_TRANSFER_REJECTED"
  | "COOLDOWN_ACTIVE"
  | "OTHER";
export type PayoutVerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type CashbackStatus = "PENDING" | "APPROVED" | "CONFIRMED" | "REJECTED" | "REVERSED";
export type DiscountType = "PERCENTAGE" | "FIXED";
export type ClickStatus = "TRACKED" | "REDIRECTED" | "FAILED";
export type WalletTransactionType = "CREDIT" | "DEBIT" | "REVERSAL" | "ADJUSTMENT";
export type WalletTransactionCategory =
  | "CASHBACK" | "PAYOUT" | "ADMIN_ADJUSTMENT" | "BONUS"
  | "CASHBACK_HELD" | "HOLD_RELEASED"
  | "REVERSAL_FROM_HELD" | "REVERSAL_FROM_AVAILABLE"
  | "DEBT_CREATED" | "DEBT_RECOVERED" | "DEBT_WRITTEN_OFF"
  | "PAYOUT_REFUND";
export type CashbackDebtStatus = "OPEN" | "UNDER_REVIEW" | "DISPUTED" | "RECOVERED" | "WRITTEN_OFF";
export type AffiliateProvider = "FLIPKART" | "CUELINKS" | "ADMITAD" | "EARNKARO" | "GENERIC";
export type CampaignShareType = "PERCENTAGE" | "FIXED";
export type ConversionStatus =
  | "PENDING" | "APPROVED" | "CONFIRMED" | "REJECTED"
  | "REVERSED" | "UNMATCHED" | "NEEDS_CAMPAIGN_RULE";
export type NotificationType =
  | "WELCOME" | "CASHBACK_CONFIRMED" | "CASHBACK_REJECTED" | "CASHBACK_REVERSED" | "CASHBACK_HOLD_RELEASED"
  | "DEBT_CREATED" | "DEBT_RESOLVED"
  | "WITHDRAWAL_REQUESTED" | "WITHDRAWAL_APPROVED" | "WITHDRAWAL_REJECTED"
  | "WITHDRAWAL_COMPLETED" | "WITHDRAWAL_FAILED"
  | "ADMIN_ALERT_LARGE_WITHDRAWAL" | "ADMIN_ALERT_DEBT_CREATED"
  | "ADMIN_ALERT_UNMATCHED_CONVERSION" | "ADMIN_ALERT_NEEDS_CAMPAIGN_RULE"
  | "ADMIN_ALERT_PAYOUT_SLA_BREACH" | "ADMIN_ALERT_TEST";
export type NotificationStatus = "SENT" | "FAILED" | "PROCESSING" | "PERMANENT_FAILURE";
```

### State Machines Enforced by Backend Services
- **Cashback:** `PENDING -> APPROVED | REJECTED`; `APPROVED -> CONFIRMED | REJECTED`; `CONFIRMED -> REVERSED`. (`REJECTED`, `REVERSED` terminal.)
- **Conversion:** `PENDING -> APPROVED | CONFIRMED | REJECTED`; `APPROVED -> CONFIRMED | REJECTED`; `CONFIRMED -> REVERSED`; `UNMATCHED -> PENDING | APPROVED | CONFIRMED | REJECTED`; `NEEDS_CAMPAIGN_RULE -> PENDING | APPROVED | CONFIRMED | REJECTED`.
- **Payout (Bank-Transfer-Only Lifecycle + 2-Actor Maker-Checker):**
  - Primary chain: `PENDING_VERIFICATION -> UNDER_VERIFICATION | VERIFIED | REJECTED`; `UNDER_VERIFICATION -> VERIFIED | REJECTED`; `VERIFIED -> APPROVED | REJECTED`; `APPROVED -> CONFIRMED | FAILED | REJECTED`.
  - Legacy compatibility transitions: `PENDING -> UNDER_VERIFICATION | VERIFIED | PROCESSING | REJECTED`; `PROCESSING -> PAID | CONFIRMED | FAILED | REJECTED`.
  - Terminal states: `CONFIRMED`, `PAID`, `FAILED`, `REJECTED`.
  - **Segregation of Duties (2-Actor Maker-Checker):**
    - Admin Maker (`ADMIN` / `SUPER_ADMIN`): may run `start-verification`, `verify`, `approve`, and `reject` (a single admin may verify and approve the same payout).
    - Finance Checker (`FINANCE` / `SUPER_ADMIN`): may run `confirm`, `complete`, and `fail`; **cannot** run `reject` (`requireAdmin()` only).
    - **Strict distinctness:** `approvedByAdminId !== confirmedByAdminId` is enforced at API, service, and DB `CHECK` constraint level across **all** roles including `SUPER_ADMIN` (`403 MAKER_CHECKER_VIOLATION`).
    - Self-action (`ownerUserId === actorAdminId`) is forbidden on every KYC and payout transition (`403 SELF_ACTION_FORBIDDEN`).
- **CashbackDebt:** `OPEN -> DISPUTED` (user dispute); `OPEN | UNDER_REVIEW | DISPUTED -> WRITTEN_OFF | RECOVERED`; `DISPUTED | UNDER_REVIEW -> OPEN` (`UNFREEZE`).

---

## 6. Authentication, Payload Envelope Conventions & Frontend Prep Boundaries

### Cookie Auth & Envelope Quirks
- Session cookies are managed server-side by `@supabase/ssr` and refreshed automatically by `cashton/proxy.ts`.
- Notice top-level JSON wrapper keys differ slightly by module (verified in handlers):
  - Catalog & Admin lists (`merchants`, `deals`, `coupons`, `campaigns`, `clicks`, `conversions`): `{ success: true, <resourceKey>: [...], pagination }`
  - Wallet withdrawals, Admin payouts, Admin debts: `{ success: true, message?, data: { payouts|debts, pagination } | <singleObj> }`
  - Summaries (`wallet/summary`, `admin/*/summary`): `{ success: true, summary }`
  - Errors: `{ success: false, message: string, code?: string, errors?: Record<string, string[]> }`
- Note `existing` `cashton/app/dashboard/page.tsx` currently lags behind the backend wallet model (`heldBalance`, `debtBalance`, and 8 ledger categories are omitted in its local TypeScript interface).

### What Frontend Team Can Safely Do Now vs Wait On

| Safe to Prepare Independently Now | Blocked Until Explicit Owner Approval |
| --- | --- |
| Design component hierarchy, navigation, Tailwind design system, and route map using [FRONTEND_API_MAPPING.md](./FRONTEND_API_MAPPING.md). | Wiring live `fetch()` calls from frontend pages/components to production or staging APIs. |
| Define TypeScript DTO interfaces & synthetic mock fixtures matching [API_ENDPOINT_REFERENCE.md](./API_ENDPOINT_REFERENCE.md) & [API_EXAMPLES.md](./API_EXAMPLES.md). | Running automated frontend-backend E2E integration tests. |
| Review missing journeys in [FRONTEND_INTEGRATION_GAPS.md](./FRONTEND_INTEGRATION_GAPS.md) (`GAP-02`–`GAP-09`) and raise UX requirements for backend approval. | Relying on any `PROPOSED`, `NOT IMPLEMENTED`, `NOT VERIFIED`, or `IN DEVELOPMENT` route as final or ready. |
