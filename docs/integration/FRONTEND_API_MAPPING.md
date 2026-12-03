# Frontend-to-API Screen Mapping (`FRONTEND_API_MAPPING.md`)

> **PRE-INTEGRATION PREPARATION ONLY — DO NOT INTEGRATE YET**  
> This mapping shows how planned CashTon screens align with currently `IMPLEMENTED` backend endpoints vs `NOT IMPLEMENTED` / `PROPOSED` future gaps. **No frontend-to-backend integration is authorized yet**; use this strictly to design frontend routes, TypeScript interfaces, and UI states cleanly while backend development and verification finish.

---

## Audit of Existing Frontend Files (`cashton/app/`)

*(For reference only — do not modify frontend files under this pre-integration pass.)*

| Existing File | Current Implementation | Observations / Drift |
| --- | --- | --- |
| `app/page.tsx` | Default Next.js starter landing page linking to `/dashboard` | Placeholder starter UI (`IN DEVELOPMENT`). |
| `app/dashboard/page.tsx` | Client component (`563` lines) calling `GET /api/users/profile`, `GET /api/wallet/summary`, `GET /api/users/payout-details`, `POST /api/users/payout-details` | Outdated local TypeScript interface omits `heldBalance`, `debtBalance`, 8 `WalletTransactionCategory` values (`CASHBACK_HELD`, `HOLD_RELEASED`, `REVERSAL_FROM_HELD`, `REVERSAL_FROM_AVAILABLE`, `DEBT_CREATED`, `DEBT_RECOVERED`, `DEBT_WRITTEN_OFF`, `PAYOUT_REFUND`), mandatory `pan`/`panMasked`/`bankDetailsUpdatedAt` on `PayoutDetails`, and the bank-only `PayoutStatus` workflow (`PENDING_VERIFICATION`, `UNDER_VERIFICATION`, `VERIFIED`, `APPROVED`, `CONFIRMED`). |
| `app/wallet/page.tsx` | Renders `<DashboardPage />` | Minimal wrapper (`IN DEVELOPMENT`). |
| `app/layout.tsx` | Root Next.js layout with Geist fonts & Tailwind CSS v4 | Minimal shell (`IN DEVELOPMENT`). |

---

## A. Public Marketing & Catalog Screens

| Planned Screen / Action | Currently Implemented API(s) | Verification Status | Missing / Future Dependency |
| --- | --- | --- | --- |
| Home / Featured Storefront | `GET /api/merchants`, `GET /api/deals`, `GET /api/coupons` | `IMPLEMENTED`, `TESTED` *(HTTP catalog suites)* | `GAP-07`: Public cashback rate badges (`NOT IMPLEMENTED`, `PROPOSED`) |
| Merchants Directory | `GET /api/merchants` (`page`, `limit`, `search`) | `IMPLEMENTED`, `TESTED` | — |
| Merchant Detail Page | `GET /api/merchants/[id]`, `GET /api/deals?merchant=...`, `GET /api/coupons?merchant=...` | `IMPLEMENTED`, `TESTED` | — |
| Deals Listing | `GET /api/deals` (`page`, `limit`, `search`, `merchantId`, `merchant`, `sortBy`, `sortOrder`) | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) | `GAP-07`: Cashback % hints (`NOT IMPLEMENTED`, `PROPOSED`) |
| Deal Detail Page | `GET /api/deals/[slug]` *(slug-only lookup)* | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) | — |
| "Shop & Earn" Outbound Click | `POST /api/deals/[slug]/click` -> navigate to `redirectUrl` (`/api/go/[clickId]`) | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33) | — |
| Coupons Directory & Detail | `GET /api/coupons`, `GET /api/coupons/[id]` *(UUID or `code`)* | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) | `GAP-08`: Coupon copy/usage tracking (`NOT IMPLEMENTED`, `PROPOSED`) |
| System DB Status | `GET /api/health/db` | `IMPLEMENTED`, `TESTED` | — |

---

## B. Authentication & Account Recovery Screens

| Planned Screen / Action | Currently Implemented API(s) | Verification Status | Missing / Future Dependency |
| --- | --- | --- | --- |
| Sign Up / Register | `POST /api/auth/register` | `IMPLEMENTED`, `TESTED` *(Phase 9.1 welcome await `IN DEVELOPMENT` locally)* | Respect `requiresEmailVerification` flag |
| Sign In | `POST /api/auth/login` | `IMPLEMENTED`, `TESTED` | — |
| Sign Out | `POST /api/auth/logout` | `IMPLEMENTED`, `TESTED` | — |
| Auth Guard / Session Check | `GET /api/auth/me` | `IMPLEMENTED`, `TESTED` | — |
| Forgot / Reset Password | *None* | `NOT IMPLEMENTED`, `PLANNED` | `GAP-06`: `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` (`PROPOSED`) |
| Email Verification Resend / PKCE Callback | *None* | `NOT IMPLEMENTED`, `PLANNED` | `GAP-06`: `/api/auth/resend-verification`, `/auth/callback` (`PROPOSED`) |

---

## C. Authenticated User Dashboard & Wallet Screens

| Planned Screen / Action | Currently Implemented API(s) | Verification Status | Missing / Future Dependency |
| --- | --- | --- | --- |
| Wallet Balance & Cashback Summary | `GET /api/wallet/summary` *(alias `GET /api/wallet`)* | `summary`: `IMPLEMENTED`, `PARTIALLY TESTED` *(local `CONFIRMED \| PAID` `totalPaidOut` update)* \| `/api/wallet`: `IMPLEMENTED`, `NOT VERIFIED` | — |
| Recent Wallet Activity (Top 20) | `GET /api/wallet/summary` (`summary.recentTransactions`) | `IMPLEMENTED`, `TESTED` | `GAP-04`: Full paginated ledger `GET /api/wallet/transactions` (`NOT IMPLEMENTED`, `PROPOSED`) |
| My Cashback Earnings History | *None* *(service `getUserCashbacks` exists internally)* | `NOT IMPLEMENTED`, `PLANNED` | `GAP-02`: `GET /api/cashbacks` (`PROPOSED`) |
| Profile Settings | `GET /api/users/profile`, `PATCH /api/users/profile` | `IMPLEMENTED`, `TESTED` | Required (`name`, `email`, `mobileNumber`) before withdrawal (`400 PROFILE_INCOMPLETE`) |
| Payout Settings (Bank Transfer + PAN) | `GET /api/users/payout-details`, `POST` / `PATCH /api/users/payout-details` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service, PAN/bank blind-index duplicate check & `LEGACY_UPI_DISABLED` tested; HTTP wrapper unisolated)* | UPI deprecated/blocked by default; 24h cooldown (`COOLDOWN_ACTIVE`) after edits |
| Request Withdrawal | `POST /api/wallet/withdrawals` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(33 DB/service concurrency tests + `test-payout-redesign.mjs` 11/11; HTTP wrapper unisolated)* | Enforces verified Bank+PAN, complete profile, cooldown elapsed, `debtBalance = 0` |
| Withdrawal History | `GET /api/wallet/withdrawals` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service `listPayouts` tested)* | — |
| Single Withdrawal Receipt | *None* *(service `getPayoutById` exists internally)* | `NOT IMPLEMENTED`, `PLANNED` | `GAP-05`: `GET /api/wallet/withdrawals/[id]` (`PROPOSED`) |
| My Cashback Debts & Dispute | Dispute only: `POST /api/wallet/debts/[id]/dispute` | `IMPLEMENTED`, `NOT VERIFIED` *(mock unit tests only; HTTP route unverified)* | `GAP-03`: List user debts `GET /api/wallet/debts` (`NOT IMPLEMENTED`, `PROPOSED`) |
| In-App Notifications Inbox | *None* *(emails are `INTERNAL ONLY`)* | `NOT IMPLEMENTED`, `PLANNED` | No user notification inbox endpoint exists |

---

## D. Admin Panel Screens (`PLANNED` UI — Phase 11 / Admin APIs Built)

| Planned Admin Screen | Currently Implemented API(s) | Verification Status | Missing / Future Dependency |
| --- | --- | --- | --- |
| Admin Role Check | `GET /api/admin/check` | `IMPLEMENTED`, `TESTED` | — |
| Merchants CRUD | `GET, POST /api/admin/merchants`, `PATCH, DELETE /api/admin/merchants/[id]` | `GET/POST/DELETE`: `TESTED` \| `PATCH`: `NOT VERIFIED` | — |
| Deals CRUD | `GET, POST /api/admin/deals`, `GET, PATCH, DELETE /api/admin/deals/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) | — |
| Coupons CRUD | `GET, POST /api/admin/coupons`, `GET, PATCH, DELETE /api/admin/coupons/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase4.mjs` 36/36) | — |
| Campaigns CRUD | `GET, POST /api/admin/campaigns`, `GET, PATCH, DELETE /api/admin/campaigns/[id]` | `IMPLEMENTED`, `TESTED` (`test-phase7.mjs` 31/31) | — |
| Click Analytics & Charts | `GET /api/admin/affiliate-clicks`, `GET /api/admin/affiliate-clicks/summary` | `IMPLEMENTED`, `TESTED` (`test-phase5.mjs` 33/33) | — |
| Conversions List, Summary, Detail & Reconcile | `GET /api/admin/conversions`, `/summary`, `/[id]`, `POST /[id]/reconcile` | `IMPLEMENTED`, `TESTED` (`test-phase6.mjs` 41/41) | `GAP-09`: `NEEDS_CAMPAIGN_RULE` filter enum omission in `AdminConversionsQuerySchema` |
| User Payout Details KYC Verification Queue | `GET /api/admin/payout-details`, `POST /api/admin/payout-details/[id]/{verify,reject}` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service tested in `test-payout-redesign.mjs`; HTTP wrappers unisolated)* | Previously `GAP-01` — backend implemented locally (`ADMIN`/`SUPER_ADMIN` only; no self-verify) |
| Admin Payout Queue & Bank CSV Export (`ADMIN`, `FINANCE`, `SUPER_ADMIN`) | `GET /api/admin/payouts`, `GET /api/admin/payouts/[id]`, `POST /api/admin/payouts/export`, `POST /api/admin/payouts/[id]/{start-verification,verify,approve,confirm,complete,fail,reject}` | `IN DEVELOPMENT`, `PARTIALLY TESTED` *(service logic, CSV export & 2-actor maker-checker verified in `8-withdrawal-payout` & `test-payout-redesign`; HTTP routes unisolated)* | Split RBAC: `requireAdmin` (`start-verification`, `verify`, `approve`, `reject`), `requirePayoutOps` (`GET`, `export`), `requireFinanceChecker` (`confirm`, `complete`, `fail`) |
| Admin Debts Queue & Resolution | `GET /api/admin/debts`, `POST /api/admin/debts/[id]/resolve` | `IMPLEMENTED`, `PARTIALLY TESTED` *(HTTP RBAC in `5-security`, service in Phase 8.1)* | — |
| Test Email & Notification Ops | `POST /api/admin/notifications/test` | `IMPLEMENTED`, `NOT VERIFIED` *(no automated test script)* | `GAP-09`: `NotificationLog` viewer & `PERMANENT_FAILURE` requeue (`NOT IMPLEMENTED`, `PROPOSED`) |
