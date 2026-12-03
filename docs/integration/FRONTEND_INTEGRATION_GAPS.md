# CashTon Missing & Proposed APIs (`FRONTEND_INTEGRATION_GAPS.md`)

> **PRE-INTEGRATION PREPARATION ONLY — PROPOSED CONTRACTS NOT APPROVED**  
> Every API path and payload marked `PROPOSED` in this document is **`NOT IMPLEMENTED`** for future backend phases and is not approved for frontend consumption until backend design approval, implementation, security review, and owner sign-off occur. (`GAP-01` and `GET /api/admin/payouts/[id]` were recently implemented in the local workspace as `IN DEVELOPMENT` and still require commit/deploy + HTTP verification.)

---

## Gap Inventory Summary

| Gap ID | Priority | Needed Feature | Current Backend State | Target Status | DB Migration Needed? |
| --- | --- | --- | --- | --- | --- |
| **GAP-01** | **P0 *(Implemented Locally)*** | Admin `PayoutDetails` KYC Verification Queue & Verify/Reject APIs | Implemented locally (`GET /api/admin/payout-details`, `POST .../verify`, `POST .../reject`) + bank/PAN schema & blind-index fields | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(pending commit/deploy & HTTP tests)* | Applied (`20261201170000`, `20261201170100`, `20261202110000`) |
| **GAP-02** | **P1 High** | User Cashback History List (`GET /api/cashbacks`) | Service `getUserCashbacks` exists in `cashback.service.ts`; no HTTP route | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-03** | **P1 High** | User Debts List (`GET /api/wallet/debts`) | `POST /api/wallet/debts/[id]/dispute` exists, but user has no API to list their `CashbackDebt` IDs | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-04** | **P1 High** | Paginated Wallet Transactions (`GET /api/wallet/transactions`) | `/api/wallet/summary` returns max 20 rows (`take: 20`), no pagination/filters | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-05** | **P1 High** | Single Withdrawal Detail (`GET /api/wallet/withdrawals/[id]`) | Service `getPayoutById` exists with owner isolation; no HTTP route | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-06** | **P1 High** | Password Reset, Verification Resend & Auth PKCE Callback | Only `register`, `login`, `logout`, `me` exist in `app/api/auth/` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No *(uses Supabase Auth)* |
| **GAP-07** | **P2 Medium** | Public Cashback Rate Hint on Deals & Merchants | `Deal`/`Merchant` store no rate columns; rates live dynamically in `Campaign` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No *(computed server-side)* |
| **GAP-08** | **P2 Medium** | Coupon Click / Usage Tracking & Shared Rate Limiting | Deals have `/click`, Coupons do not (`usageLimit` unused); IP limiter is process-local `Map` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | Optional / Redis |
| **GAP-09** | **P2 Medium** | Admin Notification Logs / Requeue & `NEEDS_CAMPAIGN_RULE` Query Fix | `GET /api/admin/payouts/[id]` now `IN DEVELOPMENT`; `NotificationLog` remains `INTERNAL ONLY`; conversion filter omits `NEEDS_CAMPAIGN_RULE` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-10** | **P2 Medium** | Local Phase 9.1 + Phase 13 Code Sync & `app/dashboard/page.tsx` Drift | Phase 9.1 + Phase 13 Bank-Transfer-Only Payout Redesign (`AUD-01`–`AUD-12`) exist locally (`IN DEVELOPMENT`); `dashboard/page.tsx` lacks `heldBalance`, `debtBalance`, `pan`, and new payout states | `IN DEVELOPMENT` | All `18` applied in prod Postgres |
| **GAP-11** | **P3 Future** | Automated Payout SDKs (`CASHFREE` / `RAZORPAYX`) & SMS Alerts | Webhook stub verifies HMAC callbacks only; withdrawals hardcode `provider: "MANUAL"`; SMS out of scope | `PLANNED`, `NOT IMPLEMENTED` | Maybe |

---

## Detailed Gap & Proposed Contract Specifications

### GAP-01 (`P0 — Implemented Locally, Pending Deploy/HTTP Tests`): Admin Payout Details Verification APIs
- **Status:** `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service logic verified in `test-payout-redesign.mjs` 11/11 on production Postgres; HTTP route wrappers awaiting commit/deploy & HTTP E2E)*
- **Implemented Locally (`cashton/app/api/admin/payout-details/`):**
  - `GET /api/admin/payout-details?status=PENDING&page=1&limit=20` (`requireAdmin()`) -> returns masked Bank + PAN `PayoutDetails` joined with `user { id, name, email, mobileNumber }` and `verifiedByAdmin`.
  - `POST /api/admin/payout-details/[id]/verify` (`requireAdmin()`) -> transitions `PENDING -> VERIFIED`; forbids self-verification (`403 SELF_ACTION_FORBIDDEN`) & disabled UPI (`400 LEGACY_UPI_DISABLED`), preserves `bankDetailsUpdatedAt` cooldown timer.
  - `POST /api/admin/payout-details/[id]/reject` (`requireAdmin()`, `{ reasonCode, reasonDetails? }`) -> sets `REJECTED` with structured `PayoutRejectionReason`.

---

### GAP-02 (`P1 High`): User Cashback History List Endpoint
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** `/api/wallet/summary` returns aggregate cashback totals (`pendingCashback`, `approvedCashback`, `confirmedCashback`) only. Users cannot inspect per-order cashback rows, merchant attribution, `heldUntil` dates, `heldAmount`, `reversedAmount`, or `rejectionReason`. (`getUserCashbacks()` exists in `src/modules/cashback/cashback.service.ts`.)
- **Proposed Draft Contract:**
  - `GET /api/cashbacks?status=PENDING&page=1&limit=20` (`requireAuth()`)
  - Proposed response: `{ success: true, cashbacks: [...], pagination }`.

---

### GAP-03 (`P1 High`): User Debts List Endpoint
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** `POST /api/wallet/debts/[id]/dispute` is `IMPLEMENTED`, and `/api/wallet/summary` exposes aggregate `debtBalance`, but there is no user API returning the list of `CashbackDebt` rows (`id`, `amount`, `remainingAmount`, `status`, `reason`).
- **Proposed Draft Contract:**
  - `GET /api/wallet/debts?status=OPEN&page=1&limit=20` (`requireAuth()`, strictly scoped to `profile.id`)
  - Proposed response: `{ success: true, data: { debts: [...], pagination } }`.

---

### GAP-04 (`P1 High`): Paginated Wallet Transactions Endpoint
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** `/api/wallet/summary` returns a fixed `take: 20` snapshot of recent transactions with no pagination, date filters, `type`, or `category` filters.
- **Proposed Draft Contract:**
  - `GET /api/wallet/transactions?page=1&limit=20&type=CREDIT&category=HOLD_RELEASED` (`requireAuth()`)
  - Proposed response: `{ success: true, data: { transactions: [...], pagination } }`.

---

### GAP-05 (`P1 High`): Single User Withdrawal Detail Endpoint
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** `getPayoutById(payoutId, userId, false)` is already implemented in `payout.service.ts`, yet only list `GET /api/wallet/withdrawals` is exposed.
- **Proposed Draft Contract:** `GET /api/wallet/withdrawals/[id]` (`requireAuth()`).

---

### GAP-06 (`P1 High`): Password Reset, Verification Resend & Auth Callback
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** Current `app/api/auth/` exposes only `register`, `login`, `logout`, and `me`. No password recovery, verification email resend, or PKCE `/auth/callback` route exists.
- **Proposed Draft Contract:**
  - `POST /api/auth/forgot-password` (`{ email }`) -> always generic `200` to avoid email enumeration
  - `POST /api/auth/reset-password` (`{ password }`)
  - `POST /api/auth/resend-verification` (`{ email }`)
  - `GET /auth/callback` (`code` -> `exchangeCodeForSession`)

---

### GAP-07 (`P2 Medium`): Public Active Cashback Rate Hint on Deals & Merchants
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** Neither `Merchant` nor `Deal` stores cashback percentage/fixed reward metadata (rates live in `Campaign`). Storefront UI cards cannot currently show `"Up to X% Cashback"` from public APIs.
- **Proposed Draft Contract:** Server-computed read-only `activeCampaignPreview?: { shareType, userShareValue, maxCashbackPerOrder, minOrderAmount }` on `GET /api/merchants` and `GET /api/deals` (never exposing `maxCampaignBudget`).

---

### GAP-08 (`P2 Medium`): Coupon Click Tracking & Distributed Rate Limiting
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED`
- **Why Needed:** Coupons have `usageLimit` in Prisma, but no click/redemption API increments usage. Additionally, `src/modules/affiliate-clicks/rate-limiter.ts` uses an in-memory `Map` (does not persist or coordinate across Vercel serverless instances; documented limitation in `PROJECT_STATUS.md`).

---

### GAP-09 (`P2 Medium`): Admin Operational Endpoints & Query Filter Fix
- **Status:** Partially resolved (`GET /api/admin/payouts/[id]` now `IN DEVELOPMENT`); remaining items `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED`:
- **Items Needed:**
  1. `GET /api/admin/notifications` & `POST /api/admin/notifications/[id]/requeue` (logged backlog from Phase 9.1 review for `PERMANENT_FAILURE` inspection/requeue).
  2. **Query Schema Fix:** `AdminConversionsQuerySchema` (`src/lib/validations/conversion.schema.ts`) omits `NEEDS_CAMPAIGN_RULE` from `ConversionStatusEnum`, even though Prisma `ConversionStatus` includes it.
  *(Note: `GET /api/admin/payouts/[id]` was implemented locally under `requirePayoutOps()` in Phase 13.)*

---

### GAP-10 (`P2 Medium`): Local Uncommitted Phase 9.1 & Phase 13 Code + Existing UI Drift
- **Status:** `IN DEVELOPMENT`
- **Details:**
  1. Phase 9.1 (`/api/cron/retry-notifications`, `CASHBACK_HOLD_RELEASED` dispatch) and Phase 13 Bank-Transfer-Only Payout Redesign + Security Remediation (`AUD-01`–`AUD-12`, `/api/admin/payout-details*`, `/api/admin/payouts/{export,[id]/{start-verification,verify,approve,confirm,fail,reject}}`, `/api/cron/payout-sla`) exist in the local workspace and all `18` DB migrations are applied in production Supabase Postgres, while code commit/push/Vercel deploy awaits approval.
  2. Existing `cashton/app/dashboard/page.tsx` contains outdated `WalletSummary`, `PayoutDetails`, and `PayoutStatus` types (missing `heldBalance`, `debtBalance`, 8 ledger categories, `pan`/`panMasked`, and the bank-only approval chain). *(Do not edit frontend code during this pre-integration phase.)*

---

### GAP-11 (`P3 Future`): Automated Disbursements & SMS Alerts
- **Status:** `PLANNED`, `NOT IMPLEMENTED`
- **Details:** Live `CASHFREE` / `RAZORPAYX` payout initiation SDKs are unimplemented (`provider` is `"MANUAL"`; only callback webhook stub exists as `INTERNAL ONLY`). SMS notifications are deferred/out of scope.
