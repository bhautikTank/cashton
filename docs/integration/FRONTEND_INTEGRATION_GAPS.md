# CashTon Missing & Proposed APIs (`FRONTEND_INTEGRATION_GAPS.md`)

> **PRE-INTEGRATION PREPARATION ONLY — PROPOSED CONTRACTS NOT APPROVED**  
> Every API path and payload listed in this document is **`NOT IMPLEMENTED`** and **`PROPOSED`** for future backend phases. None of these routes exist in `cashton/app/api/`, and none are approved for frontend consumption until backend design approval, implementation, security review, and owner sign-off occur.

---

## Gap Inventory Summary

| Gap ID | Priority | Needed Feature | Current Backend State | Target Status | DB Migration Needed? |
| --- | --- | --- | --- | --- | --- |
| **GAP-01** | **P0 Blocker** | Admin `PayoutDetails` KYC Verification Queue & Verify/Reject APIs | Only user `GET/POST /api/users/payout-details` exist (`PayoutDetails` + `PayoutVerificationStatus` exist in DB) | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No *(optional audit fields only)* |
| **GAP-02** | **P1 High** | User Cashback History List (`GET /api/cashbacks`) | Service `getUserCashbacks` exists in `cashback.service.ts`; no HTTP route | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-03** | **P1 High** | User Debts List (`GET /api/wallet/debts`) | `POST /api/wallet/debts/[id]/dispute` exists, but user has no API to list their `CashbackDebt` IDs | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-04** | **P1 High** | Paginated Wallet Transactions (`GET /api/wallet/transactions`) | `/api/wallet/summary` returns max 20 rows (`take: 20`), no pagination/filters | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-05** | **P1 High** | Single Withdrawal Detail (`GET /api/wallet/withdrawals/[id]`) | Service `getPayoutById` exists with owner isolation; no HTTP route | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-06** | **P1 High** | Password Reset, Verification Resend & Auth PKCE Callback | Only `register`, `login`, `logout`, `me` exist in `app/api/auth/` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No *(uses Supabase Auth)* |
| **GAP-07** | **P2 Medium** | Public Cashback Rate Hint on Deals & Merchants | `Deal`/`Merchant` store no rate columns; rates live dynamically in `Campaign` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No *(computed server-side)* |
| **GAP-08** | **P2 Medium** | Coupon Click / Usage Tracking & Shared Rate Limiting | Deals have `/click`, Coupons do not (`usageLimit` unused); IP limiter is process-local `Map` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | Optional / Redis |
| **GAP-09** | **P2 Medium** | Admin Notification Logs / Requeue, Single Payout Detail & `NEEDS_CAMPAIGN_RULE` Query Fix | `NotificationLog` & `getPayoutById` are `INTERNAL ONLY` / unused via admin HTTP; conversion filter omits `NEEDS_CAMPAIGN_RULE` | `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` | No |
| **GAP-10** | **P2 Medium** | Uncommitted Phase 9.1 Sync & `app/dashboard/page.tsx` Schema Drift | Phase 9.1 exists locally (`IN DEVELOPMENT`); `dashboard/page.tsx` lacks `heldBalance`/`debtBalance` types | `IN DEVELOPMENT` | No *(20261130150000 applied)* |
| **GAP-11** | **P3 Future** | Automated Payout SDKs (`CASHFREE` / `RAZORPAYX`) & SMS Alerts | Webhook stub verifies HMAC callbacks only; withdrawals hardcode `provider: "MANUAL"`; SMS out of scope | `PLANNED`, `NOT IMPLEMENTED` | Maybe |

---

## Detailed Gap & Proposed Contract Specifications

### GAP-01 (`P0 Blocker`): Admin Payout Details Verification APIs
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED` *(requires backend approval)*
- **Why Needed:** `POST /api/wallet/withdrawals` requires `PayoutDetails.status === "VERIFIED"`, and `POST /api/users/payout-details` resets status to `"PENDING"` on every edit. No admin HTTP endpoint exists today to review or verify/reject `PayoutDetails` (documented limitation in `PROJECT_STATUS.md`).
- **Proposed Draft Contract:**
  - `GET /api/admin/payout-details?status=PENDING&page=1&limit=20` (`requireAdmin()`) -> returns masked `PayoutDetails` joined with `user { id, name, email }`.
  - `POST /api/admin/payout-details/[id]/verify` (`requireAdmin()`) -> transitions `PENDING -> VERIFIED`; forbids self-verification.
  - `POST /api/admin/payout-details/[id]/reject` (`requireAdmin()`, `{ reason }`) -> sets `REJECTED`.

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
- **Status:** `NOT IMPLEMENTED`, `PLANNED`, `PROPOSED`
- **Items Needed:**
  1. `GET /api/admin/notifications` & `POST /api/admin/notifications/[id]/requeue` (logged backlog from Phase 9.1 review for `PERMANENT_FAILURE` inspection/requeue).
  2. `GET /api/admin/payouts/[id]` (exposing `getPayoutById(..., true)` for single admin payout audit view).
  3. **Query Schema Fix:** `AdminConversionsQuerySchema` (`src/lib/validations/conversion.schema.ts`) omits `NEEDS_CAMPAIGN_RULE` from `ConversionStatusEnum`, even though Prisma `ConversionStatus` includes it.

---

### GAP-10 (`P2 Medium`): Local Phase 9.1 Uncommitted Code & Existing UI Drift
- **Status:** `IN DEVELOPMENT`
- **Details:**
  1. Phase 9.1 (`/api/cron/retry-notifications`, `CASHBACK_HOLD_RELEASED` dispatch, `PROCESSING`/`PERMANENT_FAILURE` notification statuses) exists in the local workspace (`git status`) and its DB migration (`20261130150000`) is applied, but it is not yet committed/deployed to `https://cashton.vercel.app` (`89b79a5`).
  2. Existing `cashton/app/dashboard/page.tsx` contains outdated `WalletSummary` types (missing `heldBalance`, `debtBalance`, and 8 ledger categories) and does not reflect `hold-back` or `debt` UX. *(Do not edit frontend code during this pre-integration phase.)*

---

### GAP-11 (`P3 Future`): Automated Disbursements & SMS Alerts
- **Status:** `PLANNED`, `NOT IMPLEMENTED`
- **Details:** Live `CASHFREE` / `RAZORPAYX` payout initiation SDKs are unimplemented (`provider` is `"MANUAL"`; only callback webhook stub exists as `INTERNAL ONLY`). SMS notifications are deferred/out of scope.
