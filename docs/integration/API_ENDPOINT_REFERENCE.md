# CashTon API Endpoint Reference (`API_ENDPOINT_REFERENCE.md`)

> **PRE-INTEGRATION PREPARATION ONLY — DO NOT INTEGRATE YET**  
> This document describes the backend APIs currently present in the CashTon repository (`cashton/app/api/**`) for frontend architecture study and planning. **This is NOT an approval to begin frontend-backend integration.** Several endpoints are `PARTIALLY TESTED`, `NOT VERIFIED`, `IN DEVELOPMENT`, or `INTERNAL ONLY`, and remaining backend phases, security audits, and owner sign-off must finish before integration starts.

**Repository Source Verified:** `cashton/app/api/**/route.ts`, `cashton/src/lib/validations/*.ts`, `cashton/src/modules/**`, `cashton/src/lib/auth/rbac.ts`  
**Deployed Production Snapshot (`main` `89b79a5`):** `https://cashton.vercel.app`  
**Local Uncommitted Changes Present (`IN DEVELOPMENT`, pending commit/push/deploy approval):** Phase 9.1 (`retry-notifications` cron & `CASHBACK_HOLD_RELEASED` emails) + Phase 13 Bank-Transfer-Only Payout Redesign & Security Audit Remediation (`AUD-01`–`AUD-12`; `18` migrations applied to production Postgres, `test-payout-redesign.mjs` `11/11` & `8-withdrawal-payout.mjs` `33/33` verified)  
**Auth Transport:** HttpOnly Supabase SSR cookies (`@supabase/ssr`, refreshed by `cashton/proxy.ts`)

---

## Documentation Status Labels

Every endpoint in this reference uses the standardized status labels below:

| Label | Definition |
| --- | --- |
| `IMPLEMENTED` | Route handler and backing service exist in source code. |
| `TESTED` | Has supporting automated test coverage (exact script and scope cited). |
| `PARTIALLY TESTED` | Only partial behavior verified (e.g., service logic or RBAC `401`/`403` tested, HTTP happy path or live external call unverified). |
| `NOT VERIFIED` | Implementation exists in source code, but automated HTTP verification evidence is insufficient/absent. |
| `IN DEVELOPMENT` | Present locally in uncommitted workspace or awaiting final release/deployment. |
| `PLANNED` | Intended for a future phase. |
| `NOT IMPLEMENTED` | No route handler implementation exists in source code. |
| `INTERNAL ONLY` | Cron or external webhook endpoint; never exposed to or called by frontend UI. |
| `PROPOSED` | Suggested future API contract only — **not approved**. |

---

## Part I: Implemented Frontend-Facing & Admin APIs (`50` Route Files)

### Quick Overview Table

| Endpoint (`route.ts`) | Methods | Auth | Status & Test Scope |
| --- | --- | --- | --- |
| `/api/health/db` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`chaos-security-tester.mjs`, `comprehensive-security-audit.mjs`, `7-chaos`) |
| `/api/auth/register` | `POST` | Public | `IMPLEMENTED`, `TESTED` (`test-runner`, `2-integration-contracts`, `test-phase9-notifications.mjs`) — *local Phase 9.1 welcome await `IN DEVELOPMENT`* |
| `/api/auth/login` | `POST` | Public | `IMPLEMENTED`, `TESTED` (`test-runner`, `chaos-security-tester`, `2-integration-contracts`, `5-security`) |
| `/api/auth/logout` | `POST` | Cookie | `IMPLEMENTED`, `TESTED` (`comprehensive-security-audit.mjs`) |
| `/api/auth/me` | `GET` | `requireAuth` | `IMPLEMENTED`, `TESTED` (`chaos-security-tester`, `comprehensive-security-audit`, `2-integration-contracts`) |
| `/api/users/profile` | `GET`, `PATCH` | `requireAuth` | `IMPLEMENTED`, `TESTED` (`test-runner`, `2-integration-contracts`, `5-security`, `7-chaos`) |
| `/api/users/payout-details` | `GET`, `POST`, `PATCH` | `requireAuth` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service logic, BANK+PAN, `400 LEGACY_UPI_DISABLED`, blind-index duplicate `409`, cooldown verified in `test-payout-redesign.mjs` 11/11 & `8-withdrawal-payout.mjs` 33/33; HTTP route wrapper updated locally & unisolated post-redesign)* |
| `/api/wallet` | `GET` | `requireAuth` | `IMPLEMENTED`, `NOT VERIFIED` *(delegates directly to `/api/wallet/summary` handler; alias itself not HTTP-tested)* |
| `/api/wallet/summary` | `GET` | `requireAuth` | `IMPLEMENTED`, `PARTIALLY TESTED` *(`totalPaidOut` updated locally for `PAID \| CONFIRMED` payouts; legacy route tested in `test-runner`, `2-integration-contracts`)* |
| `/api/wallet/withdrawals` | `GET`, `POST` | `requireAuth` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(`createWithdrawalRequest`/`listPayouts` & bank-only/PAN/cooldown/concurrency tested in `8-withdrawal-payout.mjs` 33/33 + `test-payout-redesign.mjs` 11/11; standalone HTTP route wrapper unisolated)* |
| `/api/wallet/debts/[id]/dispute` | `POST` | `requireAuth` | `IMPLEMENTED`, `NOT VERIFIED` *(mock debt freeze logic tested in `test-part-b-wallet-debt.mjs`; live DB/HTTP `/dispute` route has no automated HTTP test)* |
| `/api/merchants` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`chaos-security-tester`, `comprehensive-security-audit`) |
| `/api/merchants/[id]` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`chaos-security-tester.mjs`) |
| `/api/deals` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36, `7-chaos`) |
| `/api/deals/[slug]` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) |
| `/api/deals/[slug]/click` | `POST` | Optional Auth | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33, `test-phase6`, `test-phase7`) |
| `/api/go/[clickId]` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33, `comprehensive-security-audit`) |
| `/api/coupons` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36, `7-chaos`) |
| `/api/coupons/[id]` | `GET` | Public | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) |
| `/api/admin/check` | `GET` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`chaos-security-tester`, `comprehensive-security-audit`, `5-security`) |
| `/api/admin/merchants` | `GET`, `POST` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`chaos-security-tester`, `2-integration-contracts`, `5-security`, `test-phase5/6/7`) |
| `/api/admin/merchants/[id]` | `PATCH`, `DELETE` | `requireAdmin` | `IMPLEMENTED`, `PARTIALLY TESTED` *(`DELETE` deactivation tested in `chaos-security-tester.mjs`; `PATCH` route unverified by script)* |
| `/api/admin/deals` | `GET`, `POST` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs`, `2-integration-contracts`, `5-security`) |
| `/api/admin/deals/[id]` | `GET`, `PATCH`, `DELETE` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) |
| `/api/admin/coupons` | `GET`, `POST` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36, `5-security`) |
| `/api/admin/coupons/[id]` | `GET`, `PATCH`, `DELETE` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) |
| `/api/admin/campaigns` | `GET`, `POST` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase7.mjs` 31/31, `2-integration-contracts`, `5-security`) |
| `/api/admin/campaigns/[id]` | `GET`, `PATCH`, `DELETE` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase7.mjs` 31/31) |
| `/api/admin/affiliate-clicks` | `GET` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33, `5-security`) |
| `/api/admin/affiliate-clicks/summary` | `GET` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33, `5-security`) |
| `/api/admin/conversions` | `GET` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase6.mjs` 41/41, `5-security`) |
| `/api/admin/conversions/summary` | `GET` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase6.mjs` 41/41) |
| `/api/admin/conversions/[id]` | `GET` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase6.mjs` 41/41) |
| `/api/admin/conversions/[id]/reconcile` | `POST` | `requireAdmin` | `IMPLEMENTED`, `TESTED` (`test-phase6.mjs` 41/41) |
| `/api/admin/debts` | `GET` | `requireAdmin` | `IMPLEMENTED`, `PARTIALLY TESTED` *(HTTP RBAC `401`/`403` tested in `5-security`; DB service `listDebts` tested in Phase 8.1; HTTP query happy-path unverified)* |
| `/api/admin/debts/[id]/resolve` | `POST` | `requireAdmin` | `IMPLEMENTED`, `PARTIALLY TESTED` *(HTTP RBAC tested in `5-security`; service `resolveDebt` tested in Phase 8.1; HTTP happy-path unverified)* |
| `/api/admin/payout-details` | `GET` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `listPayoutDetailsForAdmin` tested in `test-payout-redesign.mjs`; HTTP wrapper unisolated)* |
| `/api/admin/payout-details/[id]/verify` | `POST` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `verifyPayoutDetails` + self-action/UPI guard tested in `test-payout-redesign.mjs`; HTTP wrapper unisolated)* |
| `/api/admin/payout-details/[id]/reject` | `POST` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `rejectPayoutDetails` tested in `test-payout-redesign.mjs`; HTTP wrapper unisolated)* |
| `/api/admin/payouts` | `GET` | `requirePayoutOps` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(`ADMIN \| FINANCE \| SUPER_ADMIN`; service `listPayouts` in `test-payout-redesign.mjs`/`8-withdrawal`; HTTP RBAC unverified for `FINANCE`)* |
| `/api/admin/payouts/[id]` | `GET` | `requirePayoutOps` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `getPayoutById` tested; HTTP wrapper unisolated)* |
| `/api/admin/payouts/[id]/start-verification` | `POST` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `startPayoutVerification` tested; HTTP wrapper unisolated)* |
| `/api/admin/payouts/[id]/verify` | `POST` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `verifyPayout` tested; HTTP wrapper unisolated)* |
| `/api/admin/payouts/[id]/approve` | `POST` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `approvePayout` + cooldown check tested in `8-withdrawal` & `test-payout-redesign.mjs`; HTTP wrapper unisolated)* |
| `/api/admin/payouts/export` | `POST` | `requirePayoutOps` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(CSV formula neutralization, `PayoutExportLog`, `409 REEXPORT_CONFIRMATION_REQUIRED` tested via `exportApprovedPayoutsCsv`; HTTP route unisolated)* |
| `/api/admin/payouts/[id]/confirm` | `POST` | `requireFinanceChecker` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(`FINANCE \| SUPER_ADMIN`; 2-actor maker-checker & unique UTR tested in `test-payout-redesign.mjs` & `8-withdrawal`; HTTP route unisolated)* |
| `/api/admin/payouts/[id]/complete` | `POST` | `requireFinanceChecker` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(legacy alias enforcing 2-actor maker-checker & unique UTR; HTTP route unisolated)* |
| `/api/admin/payouts/[id]/fail` | `POST` | `requireFinanceChecker` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `failPayout` + 2-actor check + idempotent `PAYOUT_REFUND` tested; HTTP route unisolated)* |
| `/api/admin/payouts/[id]/reject` | `POST` | `requireAdmin` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(`ADMIN \| SUPER_ADMIN` only — `FINANCE` forbidden `403`; service `rejectPayout` + `PAYOUT_REFUND` tested in `8-withdrawal`; HTTP route unisolated)* |
| `/api/admin/notifications/test` | `POST` | `requireAdmin` | `IMPLEMENTED`, `NOT VERIFIED` *(verified manually via live Resend deploy pre-redesign; no automated HTTP script)* |

---

### Detailed Implemented Frontend-Facing Contracts

#### 1. System

##### `GET /api/health/db` — `IMPLEMENTED`, `TESTED` *(HTTP connectivity check)*
- **Auth:** Public.
- **200 Response:** `{ "success": true, "message": "Database connected successfully" }`
- **500 Response:** `{ "success": false, "message": "Database connection failed" }`

#### 2. Authentication (`/api/auth/*`)

##### `POST /api/auth/register` — `IMPLEMENTED`, `TESTED` *(HTTP + Auth + DB; Phase 9.1 awaited welcome log locally `IN DEVELOPMENT`)*
- **Auth:** Public. Hardcodes `role: "USER"`.
- **Body (`registerSchema` `.strict()`):**
  - `name`: string (trimmed, 2–80 chars)
  - `email`: string (email, max 254, lowercased)
  - `mobileNumber`: string (Indian 10-digit `[6-9]\d{9}`, optional `+91`/`91`/`0` + spaces/dashes; normalized `+91XXXXXXXXXX`)
  - `password`: string (8–72 chars)
- **201 Response:**
  ```json
  {
    "success": true,
    "status": 201,
    "message": "Registration successful. Please check your email to verify your account.",
    "requiresEmailVerification": true,
    "user": { "id": "uuid", "authUserId": "uuid", "email": "...", "name": "...", "mobileNumber": "+91...", "role": "USER" }
  }
  ```
- **Errors:** `400` (`errors` field map), `409` (email or mobile already exists), `500`.

##### `POST /api/auth/login` — `IMPLEMENTED`, `TESTED`
- **Auth:** Public (sets HttpOnly Supabase cookies).
- **Body (`loginSchema` `.strict()`):** `{ email: string (<=254), password: string (1..72) }`.
- **200 Response:** `{ success: true, status: 200, message: "Login successful", user: { id, authUserId, email, name, mobileNumber, role } }`
- **Errors:** `400`, `401` (invalid credentials). Self-heals missing DB `User` or `Wallet` on login.

##### `POST /api/auth/logout` — `IMPLEMENTED`, `TESTED`
- **Auth:** Cookie session. **Body:** None.
- **200 Response:** `{ success: true, status: 200, message: "Logged out successfully" }` (`500` on Supabase error).

##### `GET /api/auth/me` — `IMPLEMENTED`, `TESTED`
- **Auth:** `requireAuth()` (`401` if missing session or DB profile).
- **200 Response:** `{ success: true, user: { id, authUserId, email, name, role, emailConfirmedAt } }`

#### 3. Public Catalog & Click Redirects

##### `GET /api/merchants` — `IMPLEMENTED`, `TESTED`
- **Query (`merchantQuerySchema`):** `page` (`>=1`, default `1`), `limit` (`1..100`, default `20`), `search?` (`<=100`). Filters `isActive: true` only.
- **200 Response:** `{ success: true, merchants: Merchant[], pagination: { page, limit, total, totalPages } }`

##### `GET /api/merchants/[id]` — `IMPLEMENTED`, `TESTED`
- **Path Param:** `id` (UUID or `slug`, only where `isActive: true`).
- **200 Response:** `{ success: true, merchant: Merchant }` (`400` invalid id, `404` not found/inactive).

##### `GET /api/deals` — `IMPLEMENTED`, `TESTED`
- **Query (`dealQuerySchema`):** `page` (`1`), `limit` (`1..100`, default `20`), `search?` (`<=100`), `merchantId?`, `merchant?` (slug), `sortBy` (`createdAt | dealPrice | endDate`, default `createdAt`), `sortOrder` (`asc | desc`, default `desc`). Note: public `isActive` query param is ignored (always active + date-valid + active merchant).
- **200 Response:** `{ success: true, deals: DealWithMerchant[], pagination }` (`originalPrice` & `dealPrice` serialize as Decimal strings or `null`).

##### `GET /api/deals/[slug]` — `IMPLEMENTED`, `TESTED`
- **Path Param:** `slug` (lowercased; `slug` lookup only, NOT UUID). Active & date-valid only.
- **200 Response:** `{ success: true, deal: DealWithMerchant }` (`404` if inactive/expired/missing).

##### `POST /api/deals/[slug]/click` — `IMPLEMENTED`, `TESTED`
- **Auth:** Public (`getCurrentUser()` attaches `userId` when authenticated; `null` for guests).
- **Path Param:** `slug` (accepts `Deal.slug` or UUID `Deal.id`).
- **Rate Limit:** In-memory `60` req / `60s` per client IP (`429`; process-local limitation documented in `PROJECT_STATUS.md`).
- **Body (`createClickBodySchema` `.strict()`, optional):** `{ source?: string (<=50, /^[a-zA-Z0-9_\-.:/ ]*$/) }`.
- **201 Response:** `{ success: true, clickId: "clk_<48-hex>", redirectUrl: "/api/go/clk_..." }`
- **Errors:** `400` (`DEAL_INACTIVE`, `MERCHANT_INACTIVE`, `DEAL_NOT_STARTED`, `DEAL_EXPIRED`, `INVALID_DESTINATION`), `404` (`DEAL_NOT_FOUND`), `429`.

##### `GET /api/go/[clickId]` — `IMPLEMENTED`, `TESTED`
- **Path Param:** `clickId` matching `/^clk_[a-zA-Z0-9_-]{20,64}$/`.
- **Responses:**
  - `307 Temporary Redirect` to SSRF-validated destination URL with `Cache-Control: no-store, no-cache, must-revalidate, proxy-revalidate`, `Pragma: no-cache`, `Expires: 0`, `X-Content-Type-Options: nosniff`. Transitions `TRACKED -> REDIRECTED` (idempotent on repeat visits).
  - `400` (`INVALID_CLICK_ID`, `INVALID_DESTINATION`), `404` (`CLICK_NOT_FOUND`), `410 Gone` (`OFFER_INELIGIBLE` if offer expired/disabled).

##### `GET /api/coupons` — `IMPLEMENTED`, `TESTED`
- **Query (`couponQuerySchema`):** `page`, `limit`, `search?`, `merchantId?`, `merchant?`, `discountType?` (`PERCENTAGE | FIXED`), `sortBy` (`createdAt | discountValue | endDate`), `sortOrder`. Active & date-valid only.
- **200 Response:** `{ success: true, coupons: CouponWithMerchant[], pagination }`

##### `GET /api/coupons/[id]` — `IMPLEMENTED`, `TESTED`
- **Path Param:** `id` (matches `Coupon.id` or case-insensitive `Coupon.code`). Active & date-valid only.
- **200 Response:** `{ success: true, coupon: CouponWithMerchant }` (`404` if missing/inactive/expired).

#### 4. User Profile & Payout Details (`/api/users/*`)

##### `GET /api/users/profile` — `IMPLEMENTED`, `TESTED`
- **Auth:** `requireAuth()`.
- **200 Response:** `{ success: true, profile: { id, email, name, mobileNumber, role, createdAt, updatedAt } }` (`404` if missing).

##### `PATCH /api/users/profile` — `IMPLEMENTED`, `TESTED`
- **Auth:** `requireAuth()`.
- **Body (`updateProfileSchema` `.strict()`, non-empty object required):** `{ name?: string (2..80), mobileNumber?: string (Indian mobile -> +91XXXXXXXXXX) }`.
- **200 Response:** `{ success: true, message: "Profile updated successfully", profile }`
- **Errors:** `400` (empty body or Zod error), `404`, `409` (`mobileNumber` conflict).

##### `GET /api/users/payout-details` — `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service & blind-index masking tested in `test-payout-redesign.mjs` 11/11; HTTP wrapper unisolated)*
- **Auth:** `requireAuth()`.
- **200 Response:** `{ success: true, payoutDetails: SanitizedPayoutDetails | null }`
  - `SanitizedPayoutDetails`: `{ id, userId?, payoutMethod ("BANK"|"UPI"), accountHolderName, accountNumberMasked, accountNumberLast4, ifscCode, bankName, panMasked, panLast4, upiId (masked), upiIdMasked, status ("PENDING"|"VERIFIED"|"REJECTED"), rejectionReasonCode, rejectionReasonDetails, verifiedByAdminId, verifiedAt, bankDetailsUpdatedAt, createdAt, updatedAt }`.
  - **Security:** Ciphertext (`encryptedAccountNumber`, `encryptedPan`, `upiId`) and blind hashes (`bankAccountHash`, `panHash`) are never exposed.

##### `POST /api/users/payout-details` (and `PATCH /api/users/payout-details` alias) — `IN DEVELOPMENT`, `PARTIALLY TESTED`
- **Auth:** `requireAuth()`.
- **Body (`payoutDetailsSchema` `.strict()`):**
  - `payoutMethod`: `"BANK" | "UPI"` (defaults to `"BANK"`; `"UPI"` is **rejected** with `400 LEGACY_UPI_DISABLED` unless `ENABLE_LEGACY_UPI_PAYOUTS="true"`).
  - `BANK` requires: `accountHolderName` (2..100), `accountNumber` (9–18 digits), `ifscCode` (`/^[A-Z]{4}0[A-Z0-9]{6}$/`), `pan` (`panSchema`: `/^[A-Z]{5}\d{4}[A-Z]$/` with 4th character `'P'` for individual PAN), optional `bankName` (<=100).
  - `UPI` *(deprecated, disabled by default)*: `upiId` (`/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/`), optional `accountHolderName`.
- **Rules:** AES-256-GCM encrypts account number & PAN (`v1`/`v2` versioned); computes HMAC-SHA256 blind indexes (`panHash`, Option-A `bankAccountHash` on 4-char IFSC bank code + account number) blocking cross-user duplicates (`409 DUPLICATE_ACCOUNT`); resets `status = "PENDING"`, clears prior verification/rejection metadata, updates `bankDetailsUpdatedAt` (starts 24h cooldown); blocks (`409 ACTIVE_PAYOUT_BLOCKS_DETAILS_UPDATE`) while any withdrawal is `PENDING`, `PROCESSING`, `PENDING_VERIFICATION`, `UNDER_VERIFICATION`, `VERIFIED`, or `APPROVED`.
- **200 Response:** `{ success: true, message: "Payout details saved successfully", payoutDetails: SanitizedPayoutDetails }`

#### 5. Wallet, Withdrawals & Debt Disputes (`/api/wallet/*`)

##### `GET /api/wallet` (`NOT VERIFIED` alias) & `GET /api/wallet/summary` (`PARTIALLY TESTED`) — `IMPLEMENTED`
- **Auth:** `requireAuth()`. (`app/api/wallet/route.ts` re-exports `GET` from `summary/route.ts`.)
- **200 Response:**
  ```json
  {
    "success": true,
    "summary": {
      "totalTracked": "0.00",
      "pendingCashback": "0.00",
      "approvedCashback": "0.00",
      "confirmedCashback": "0.00",
      "availableBalance": "0.00",
      "heldBalance": "0.00",
      "debtBalance": "0.00",
      "totalPaidOut": "0.00",
      "currency": "INR",
      "recentTransactions": [
        { "id": "uuid", "amount": "0.00", "type": "CREDIT", "category": "CASHBACK", "description": "...", "createdAt": "..." }
      ]
    }
  }
  ```
- **Notes:** `totalPaidOut` sums payouts in terminal `"PAID"` or `"CONFIRMED"` state (plus unlinked legacy `PAYOUT` debits). `recentTransactions` returns up to 20 newest rows only.

##### `GET /api/wallet/withdrawals` — `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `listPayouts` tested in `8-withdrawal-payout.mjs` & `test-payout-redesign.mjs`; HTTP route not isolated)*
- **Auth:** `requireAuth()` (always scoped to authenticated user's `profile.id`).
- **Query (`payoutQuerySchema`):** `status?` (`PENDING|PROCESSING|PAID|FAILED|REJECTED|PENDING_VERIFICATION|UNDER_VERIFICATION|VERIFIED|APPROVED|CONFIRMED`), `page` (`1`), `limit` (`1..100`, default `20`).
- **200 Response:** `{ success: true, data: { payouts: SanitizedPayoutRecord[], pagination: { total, page, limit, totalPages } } }` (`amount` formatted `.toFixed(2)`, includes `panMasked`, `panLast4`, `utr`, audit timestamps).

##### `POST /api/wallet/withdrawals` — `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service & concurrency tested across 33 DB scenarios + `test-payout-redesign.mjs` 11/11; HTTP wrapper not isolated)*
- **Auth:** `requireAuth()`.
- **Body (`withdrawalRequestSchema` `.strict()`):** `{ amount: number|string (250.00..1000000.00, <=2 decimals), payoutMethod?: "BANK"|"UPI", idempotencyKey: string (8..128 chars) }`.
- **Guards:** Rejects `"UPI"` (`400 LEGACY_UPI_DISABLED`) when legacy UPI flag is off; requires complete user `name`+`email`+`mobileNumber` (`400 PROFILE_INCOMPLETE`), verified bank+PAN `PayoutDetails` (`400 PAYOUT_DETAILS_MISSING` / `PAYOUT_DETAILS_NOT_VERIFIED` / `PAYOUT_DETAILS_INCOMPLETE`), elapsed bank-update cooldown (`409 COOLDOWN_ACTIVE`), `debtBalance === 0.00` (`400 OUTSTANDING_DEBT_BLOCKS_WITHDRAWAL`), and `availableBalance >= amount` (`400 INSUFFICIENT_BALANCE`) under `SELECT FOR UPDATE`. Always sets `provider: "MANUAL"` and initial `status: "PENDING_VERIFICATION"`.
- **Responses:** `201` `{ success: true, message: "Withdrawal request created successfully", data: PayoutWithTransactions }` | `200` (idempotent replay) | `400` (`LEGACY_UPI_DISABLED`, `PROFILE_INCOMPLETE`, `PAYOUT_DETAILS_MISSING`, `PAYOUT_DETAILS_NOT_VERIFIED`, `PAYOUT_DETAILS_INCOMPLETE`, `PAYOUT_METHOD_MISMATCH`, `OUTSTANDING_DEBT_BLOCKS_WITHDRAWAL`, `INSUFFICIENT_BALANCE`, `BELOW_MINIMUM_THRESHOLD`, `EXCEEDS_MAXIMUM_THRESHOLD`) | `409` (`COOLDOWN_ACTIVE`, `IDEMPOTENCY_KEY_COLLISION`, `IDEMPOTENCY_PAYLOAD_MISMATCH`).

##### `POST /api/wallet/debts/[id]/dispute` — `IMPLEMENTED`, `NOT VERIFIED` *(mock debt freeze unit-tested in Part B; HTTP/DB route not verified by script)*
- **Auth:** `requireAuth()` (checks `debt.userId === profile.id`).
- **Path Param:** `id` (`CashbackDebt` UUID). **Body (`disputeDebtSchema`):** `{ reason: string (5..500 chars) }`.
- **200 Response:** `{ success: true, message: "Debt <id> marked as DISPUTED and frozen from recovery", data: { id, status: "DISPUTED", remainingAmount, reason } }` (`400` on validation failure, unauthorized owner, missing debt, or non-`OPEN` status).

#### 6. Admin Operations (`/api/admin/*`)

> Admin routes enforce role-based guards: `requireAdmin()` (`ADMIN \| SUPER_ADMIN`), `requireFinanceChecker()` (`FINANCE \| SUPER_ADMIN`), or `requirePayoutOps()` (`ADMIN \| FINANCE \| SUPER_ADMIN`), returning `401` if unauthenticated and `403` otherwise.

| Method & Path | Status & Verification Scope | Request / Query | Response Shape |
| --- | --- | --- | --- |
| `GET /api/admin/check` | `IMPLEMENTED`, `TESTED` (`chaos`, `5-security`) | None (`requireAdmin`) | `200`: `{ success: true, message, user: { id, email, name, role } }` |
| `POST /api/admin/notifications/test` | `IMPLEMENTED`, `NOT VERIFIED` *(manually verified on Resend pre-redesign; no automated script)* | None (`requireAdmin`) | `200`/`502`: `{ success, delivered, recipients, notificationLogId, providerMessageId, error }` |
| `GET /api/admin/merchants` | `IMPLEMENTED`, `TESTED` | `page, limit, search, isActive, sortBy (name\|createdAt\|updatedAt), sortOrder` | `200`: `{ success: true, merchants, pagination }` |
| `POST /api/admin/merchants` | `IMPLEMENTED`, `TESTED` | `createMerchantSchema` (`name, slug, description?, websiteUrl?, logoUrl?, isActive?`) | `201`: `{ success: true, message, merchant }` (`409` dup slug) |
| `PATCH /api/admin/merchants/[id]` | `IMPLEMENTED`, `NOT VERIFIED` | `updateMerchantSchema` (non-empty) | `200`: `{ success: true, message, merchant }` (`404`, `409`) |
| `DELETE /api/admin/merchants/[id]` | `IMPLEMENTED`, `TESTED` (`chaos-security-tester`) | Soft-deactivate (`isActive = false`) | `200`: `{ success: true, message, merchant }` |
| `GET /api/admin/deals` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | `dealQuerySchema` (includes `isActive`) | `200`: `{ success: true, deals, pagination }` |
| `POST /api/admin/deals` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | `createDealSchema` | `201`: `{ success: true, message, deal }` (`404`, `409`) |
| `GET /api/admin/deals/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | UUID `id` | `200`: `{ success: true, deal }` (`404`) |
| `PATCH /api/admin/deals/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | `updateDealSchema` (non-empty) | `200`: `{ success: true, message, deal }` |
| `DELETE /api/admin/deals/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | Soft-deactivate (`isActive = false`) | `200`: `{ success: true, message, deal }` |
| `GET /api/admin/coupons` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | `couponQuerySchema` | `200`: `{ success: true, coupons, pagination }` |
| `POST /api/admin/coupons` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | `createCouponSchema` | `201`: `{ success: true, message, coupon }` (`404`, `409`) |
| `GET /api/admin/coupons/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | UUID `id` | `200`: `{ success: true, coupon }` (`404`) |
| `PATCH /api/admin/coupons/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | `updateCouponSchema` (non-empty) | `200`: `{ success: true, message, coupon }` |
| `DELETE /api/admin/coupons/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4`) | Soft-deactivate (`isActive = false`) | `200`: `{ success: true, message, coupon }` |
| `GET /api/admin/campaigns` | `IMPLEMENTED`, `TESTED` (`test-phase7`) | `campaignQuerySchema` | `200`: `{ success: true, campaigns, pagination }` |
| `POST /api/admin/campaigns` | `IMPLEMENTED`, `TESTED` (`test-phase7`) | `createCampaignSchema` | `201`: `{ success: true, message, campaign }` |
| `GET /api/admin/campaigns/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase7`) | UUID `id` | `200`: `{ success: true, campaign }` (`404`) |
| `PATCH /api/admin/campaigns/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase7`) | `updateCampaignSchema` (non-empty) | `200`: `{ success: true, message, campaign }` |
| `DELETE /api/admin/campaigns/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase7`) | Soft-deactivate if conversions > 0, else delete | `200`: `{ success: true, deleted, deactivated, message }` |
| `GET /api/admin/affiliate-clicks` | `IMPLEMENTED`, `TESTED` (`test-phase5`) | `adminClicksQuerySchema` | `200`: `{ success: true, clicks, pagination }` |
| `GET /api/admin/affiliate-clicks/summary` | `IMPLEMENTED`, `TESTED` (`test-phase5`) | `adminClicksSummaryQuerySchema` | `200`: `{ success: true, summary: { totalClicks, redirectedClicks, failedClicks, trackedClicks, clicksByMerchant, clicksByDeal, dailyClicks } }` |
| `GET /api/admin/conversions` | `IMPLEMENTED`, `TESTED` (`test-phase6`) | `AdminConversionsQuerySchema` *(omits `NEEDS_CAMPAIGN_RULE`)* | `200`: `{ success: true, conversions, pagination }` (amounts `.toFixed(2)`) |
| `GET /api/admin/conversions/summary` | `IMPLEMENTED`, `TESTED` (`test-phase6`) | `AdminConversionsSummaryQuerySchema` | `200`: `{ success: true, summary: { totalConversions, statusCounts, totals, byProvider } }` |
| `GET /api/admin/conversions/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase6`) | Path `id` | `200`: `{ success: true, conversion }` |
| `POST /api/admin/conversions/[id]/reconcile` | `IMPLEMENTED`, `TESTED` (`test-phase6`) | `ReconcileConversionSchema` | `200`: `{ success: true, message, conversion }` |
| `GET /api/admin/debts` | `IMPLEMENTED`, `PARTIALLY TESTED` *(RBAC `5-security`, service Phase 8.1)* | `listDebtsQuerySchema` | `200`: `{ success: true, data: { debts, pagination } }` |
| `POST /api/admin/debts/[id]/resolve` | `IMPLEMENTED`, `PARTIALLY TESTED` *(RBAC `5-security`, service Phase 8.1)* | `{ action: "WRITE_OFF"\|"UNFREEZE"\|"RECOVER_MANUAL", notes? }` | `200`: `{ success: true, message, data: { id, status, remainingAmount, writtenOffAmount?/recoveredAmount?, resolvedByAdminId, resolvedAt } }` |
| `GET /api/admin/payout-details` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service in `test-payout-redesign.mjs`)* | `requireAdmin`; `status? (PENDING\|VERIFIED\|REJECTED), page, limit` | `200`: `{ success: true, data: { payoutDetails, pagination } }` (masked bank/PAN + `user`) |
| `POST /api/admin/payout-details/[id]/verify` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service in `test-payout-redesign.mjs`)* | `requireAdmin`; None (`id` UUID) | `200`: `{ success: true, message, data: SanitizedPayoutDetails }` (`403 SELF_ACTION_FORBIDDEN`, `400 LEGACY_UPI_DISABLED`) |
| `POST /api/admin/payout-details/[id]/reject` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service in `test-payout-redesign.mjs`)* | `requireAdmin`; `{ reasonCode: PayoutRejectionReason, reasonDetails? }` | `200`: `{ success: true, message, data: SanitizedPayoutDetails }` |
| `GET /api/admin/payouts` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service in `8-withdrawal` & `test-payout-redesign`)* | `requirePayoutOps`; `payoutQuerySchema` | `200`: `{ success: true, data: { payouts, pagination } }` |
| `GET /api/admin/payouts/[id]` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `getPayoutById` tested)* | `requirePayoutOps`; UUID `id` | `200`: `{ success: true, data: PayoutDetailWithTransactions }` (`404`) |
| `POST /api/admin/payouts/[id]/start-verification` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `test-payout-redesign`)* | `requireAdmin`; None | `200`: `{ success: true, message, data: Payout }` (`UNDER_VERIFICATION`; `403 SELF_ACTION_FORBIDDEN`) |
| `POST /api/admin/payouts/[id]/verify` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `test-payout-redesign`)* | `requireAdmin`; None | `200`: `{ success: true, message, data: Payout }` (`VERIFIED`; checks `PayoutDetails.VERIFIED` & cooldown) |
| `POST /api/admin/payouts/[id]/approve` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `8-withdrawal` & `test-payout-redesign`)* | `requireAdmin`; Optional `{}` | `200`: `{ success: true, message, data: Payout }` (`data.status` = `"APPROVED"` or legacy `"PROCESSING"`; `409 COOLDOWN_ACTIVE`, `403 SELF_ACTION_FORBIDDEN`) |
| `POST /api/admin/payouts/export` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `test-payout-redesign`)* | `requirePayoutOps`; Optional `{ payoutIds?, onlyUnexported?, force?, notes? }` | `200`: UTF-8 BOM `text/csv` attachment + `X-Export-Batch-Id`, `X-Export-Log-Id`, `X-Export-Row-Count`, `X-Export-Total-Amount`, `X-Export-Checksum`, `X-Export-Forced-Reexport`, `X-Export-Reexported-Count` (`409 REEXPORT_CONFIRMATION_REQUIRED`) |
| `POST /api/admin/payouts/[id]/confirm` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `8-withdrawal` & `test-payout-redesign`)* | `requireFinanceChecker`; `{ utr (6..64 /^[A-Za-z0-9\-_]+$/) }` | `200`: `{ success: true, message, data: Payout }` (`CONFIRMED`; `403 MAKER_CHECKER_VIOLATION` if `approvedByAdminId === actorId`, `409 DUPLICATE_UTR`) |
| `POST /api/admin/payouts/[id]/complete` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `8-withdrawal`)* | `requireFinanceChecker`; `{ providerReference (6..64 /^[A-Za-z0-9\-_]+$/) }` | `200`: `{ success: true, message, data: Payout }` (legacy compat; enforces 2-actor rule & `409 DUPLICATE_UTR`) |
| `POST /api/admin/payouts/[id]/fail` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `test-payout-redesign`)* | `requireFinanceChecker`; `{ reason (3..500), reasonCode? }` | `200`: `{ success: true, message, isDuplicate, data: Payout }` (`FAILED` + atomic `PAYOUT_REFUND`; enforces 2-actor rule) |
| `POST /api/admin/payouts/[id]/reject` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `8-withdrawal` & `test-payout-redesign`)* | `requireAdmin`; `{ reason (3..500), reasonCode? }` | `200`: `{ success: true, message, data: Payout }` + atomic `PAYOUT_REFUND` (`FINANCE` blocked `403`) |

---

## Part II: `INTERNAL ONLY` Backend Operations (`8` Route Files — Never Call From Frontend)

| Method & Path | Status & Verification Scope | Auth / Gate | Purpose & Constraints |
| --- | --- | --- | --- |
| `GET, POST /api/cron/hold-release` | `INTERNAL ONLY`, `IN DEVELOPMENT`, `TESTED` *(concurrent release/reversal tested in `4-concurrency` & `test-payout-redesign`)* | `Authorization: Bearer <CRON_SECRET>` (`500` if unset, `401` invalid) | Releases matured `heldBalance` -> `availableBalance` + dispatches `CASHBACK_HOLD_RELEASED` (`0 2 * * *` UTC). |
| `GET, POST /api/cron/flipkart-reports` | `INTERNAL ONLY`, `IMPLEMENTED`, `PARTIALLY TESTED` *(auth tested in `test-phase6`/`5-security`; live Flipkart polling disabled unless `FLIPKART_POLLING_ENABLED === "true"`)* | `Bearer <CRON_SECRET>` + `FLIPKART_POLLING_ENABLED` | Polls Flipkart Affiliate Reports API (`0 3 * * *` UTC). Flipkart has no webhooks. |
| `GET, POST /api/cron/retry-notifications` | `INTERNAL ONLY`, `IN DEVELOPMENT`, `TESTED` (`test-phase9-notifications.mjs` `8/8`) | `Bearer <CRON_SECRET>` | Retries transient `FAILED` notifications (`FOR UPDATE SKIP LOCKED`, max 5 attempts -> `PERMANENT_FAILURE`, `0 4 * * *` UTC). |
| `GET, POST /api/cron/payout-sla` | `INTERNAL ONLY`, `IN DEVELOPMENT`, `PARTIALLY TESTED` *(IST business-hour & SLA scan logic tested in `test-payout-redesign.mjs`)* | `Bearer <CRON_SECRET>` | Scans open payouts against `PAYOUT_SLA_HOURS` (default `48` IST business hours excluding Sat/Sun + `PAYOUT_SLA_HOLIDAYS`) and sends idempotent `ADMIN_ALERT_PAYOUT_SLA_BREACH` (`0 5 * * *` UTC). |
| `GET, POST /api/webhooks/generic` | `INTERNAL ONLY`, `IMPLEMENTED`, `TESTED` (`test-phase6`, `test-phase7`, `test-conversion-validation`) | `CONVERSION_INGESTION_ENABLED_PROVIDERS` + HMAC-SHA256 / token vs `GENERIC_WEBHOOK_SECRET` | Ingests generic postbacks (`503 PROVIDER_DISABLED` when kill-switched off; `413` > 1MB). |
| `GET, POST /api/webhooks/admitad` | `INTERNAL ONLY`, `IMPLEMENTED`, `PARTIALLY TESTED` *(`test-phase6` / `test-conversion-validation`; disabled by default in kill-switch pending AM confirmation)* | `CONVERSION_INGESTION_ENABLED_PROVIDERS` + static `?secret`/`?token` vs `ADMITAD_POSTBACK_SECRET` | Ingests Admitad postbacks. |
| `GET, POST /api/webhooks/cuelinks` | `INTERNAL ONLY`, `IMPLEMENTED`, `TESTED` (`test-phase6`, `comprehensive-security-audit`, `test-conversion-validation`) | `CONVERSION_INGESTION_ENABLED_PROVIDERS` + static `?secret`/`?token` vs `CUELINKS_POSTBACK_SECRET` | Ingests Cuelinks postbacks (`503` when disabled). |
| `POST /api/webhooks/payouts/[provider]` | `INTERNAL ONLY`, `IMPLEMENTED` (stub), `PARTIALLY TESTED` *(signature + callback service tested in `8-withdrawal-payout.mjs`; HTTP route unverified)* | `x-webhook-signature` (HMAC-SHA256) + optional `x-webhook-timestamp` (±300s) vs `PAYOUT_WEBHOOK_SECRET` | Stub allowing `CASHFREE` & `RAZORPAYX` callbacks only (`MANUAL` rejected `403`). Outbound transfer SDKs are `NOT IMPLEMENTED` / `PLANNED`. |

> **Important Note on Unbuilt Affiliate Webhook Routes:** Despite `AffiliateProvider` enum containing `FLIPKART` and `EARNKARO`, there are **`NOT IMPLEMENTED`** webhook routes at `/api/webhooks/flipkart` (Flipkart uses scheduled polling instead) and `/api/webhooks/earnkaro`.

---

## Part III: Planned / Missing Frontend-Needed APIs (`NOT IMPLEMENTED` / `PROPOSED`)

Do **not** build frontend integration code assuming these paths are final or available. Full draft specifications (explicitly marked `PROPOSED`, requiring backend owner approval) are documented separately in [FRONTEND_INTEGRATION_GAPS.md](./FRONTEND_INTEGRATION_GAPS.md):
- User Cashbacks List (`GET /api/cashbacks`) — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- User Debts List (`GET /api/wallet/debts`) — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- Paginated Wallet Transactions (`GET /api/wallet/transactions`) — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- Single User Withdrawal Detail (`GET /api/wallet/withdrawals/[id]`) — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- Password Reset, Verification Email Resend & Auth Callback — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- Public Active Cashback Rate Preview & Coupon Tracking — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- Admin Notification Logs Viewer & `PERMANENT_FAILURE` Requeue + `AdminConversionsQuerySchema` `NEEDS_CAMPAIGN_RULE` fix — `NOT IMPLEMENTED` / `PLANNED` (`PROPOSED`)
- Outbound Automated Payout SDKs (`CASHFREE` / `RAZORPAYX`) & SMS Notifications — `PLANNED`, `NOT IMPLEMENTED`
