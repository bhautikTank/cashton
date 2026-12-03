# CashTon Pre-Integration Preparation & Future Verification Checklist (`FRONTEND_INTEGRATION_CHECKLIST.md`)

> **CRITICAL NOTICE — PRE-INTEGRATION PREPARATION ONLY**  
> Part I lists architectural and UI preparation tasks the frontend team can safely complete **independently (offline / against local TypeScript types and mock data)** without connecting to the CashTon backend.  
> Part II lists backend completion, security testing, and owner approval gates that **must pass before live frontend-backend integration starts**. Do NOT check off or run live frontend-backend integration tests until explicitly authorized.

---

## Part I: Safe Independent Frontend Architecture Preparation (Allowed Today)

- [ ] **Environment Hygiene Setup:** Ensure frontend code only references `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Confirm zero server env vars or Prisma/crypto imports exist in client code.
- [ ] **No Direct Supabase Data Queries:** Design the frontend data layer so **all** CashTon application data uses `/api/*` endpoints (never `supabase.from("...")`, which is deny-alled by Postgres RLS).
- [ ] **Typed Client & Money Formatters (Mock/Design Only):**
  - [ ] Prepare an `apiFetch` error-handling interface parsing `{ success: false, message, code?, errors? }` with `credentials: "include"`.
  - [ ] Prepare `formatINR(value: string | number | null | undefined)` helper safely handling Prisma `Decimal` string serialization across `Deal`, `Coupon`, `Campaign`, `Wallet`, `Conversion`, and `Payout` DTOs.
  - [ ] Model both envelope conventions (`merchants|deals|coupons|campaigns|conversions|clicks` vs `data: { payouts|debts, pagination }`).
- [ ] **UI Component Design (Without Wiring Live Backend):**
  - [ ] **Auth Screens:** Register (Indian mobile format hint, `requiresEmailVerification` branch), Login, Logout, Auth Guard (`/api/auth/me`). Leave Forgot/Reset Password marked `PLANNED` (`GAP-06`).
  - [ ] **Catalog & Redirect UX:** Merchants/Deals/Coupons directories designed so outbound deal buttons trigger a two-step async click handler rather than linking directly to `deal.affiliateUrl`.
  - [ ] **Wallet & Ledger UI:** Four-bucket balance layout (`availableBalance`, `heldBalance`, `debtBalance`, `totalPaidOut` summing `PAID | CONFIRMED`) + badge/icon mapping for all **12** `WalletTransactionCategory` enum values (fixing existing `app/dashboard/page.tsx` type drift in design specs).
  - [ ] **Payout & Withdrawal UX (Bank-Transfer-Only):** Bank Account + IFSC + mandatory individual PAN form (no UPI option), masked display only (`accountNumberMasked`, `panMasked`), save-resets-to-`PENDING` + 24h cooldown notice (`COOLDOWN_ACTIVE`), `409 ACTIVE_PAYOUT_BLOCKS_DETAILS_UPDATE` edit lock state, complete-profile prerequisite (`PROFILE_INCOMPLETE`), full 5-stage payout status badges (`PENDING_VERIFICATION` -> `CONFIRMED`/`FAILED`/`REJECTED`), and client `idempotencyKey` (`wd_<uuid>`) generation strategy.
  - [ ] **Placeholder States for Missing APIs:** Design non-blocking empty/pending UI states for `GAP-02` (Cashback History), `GAP-03` (User Debt List), `GAP-04` (Full Transactions), `GAP-05` (Single User Withdrawal Detail), and `GAP-06` (Password Reset / Auth Recovery).

---

## Part II: Gated Pre-Integration Backend & Verification Milestones (Blocked Until Explicit Approval)

Do **not** begin connecting frontend pages to live backend endpoints until these backend gates are completed and approved by the project owner:

### Gate A — Deployment Sync & Pending HTTP Verification
- [ ] Review, commit, push, and deploy uncommitted local **Phase 9.1** (`/api/cron/retry-notifications`, `CASHBACK_HOLD_RELEASED`) + **Phase 13 Bank-Transfer-Only Payout Redesign & Security Remediation (`AUD-01`–`AUD-12`)**, then run post-deploy live endpoint confirmations (`/api/cron/payout-sla`, `/api/cron/hold-release`, `/api/cron/retry-notifications`, `/api/admin/notifications/test`).
- [ ] Run automated HTTP E2E / OWASP / chaos verification (`2-integration-contracts.mjs`, `5-security-penetration-owasp.mjs`, `7-chaos-resilience-edge-cases.mjs` + new payout HTTP specs) covering routes currently `PARTIALLY TESTED` or `NOT VERIFIED`:
  - [ ] `POST / PATCH /api/users/payout-details` HTTP route (`BANK` + `PAN`, `400 LEGACY_UPI_DISABLED`, `409 DUPLICATE_ACCOUNT`, `409 ACTIVE_PAYOUT_BLOCKS_DETAILS_UPDATE`)
  - [ ] `GET, POST /api/wallet/withdrawals` HTTP route E2E & error codes (`400`, `409 COOLDOWN_ACTIVE`, `200`, `201`)
  - [ ] `GET /api/admin/payout-details`, `POST /api/admin/payout-details/[id]/{verify,reject}` HTTP E2E & RBAC
  - [ ] `GET /api/admin/payouts`, `GET /api/admin/payouts/[id]`, `POST /api/admin/payouts/export` (CSV attachment + headers + `409 REEXPORT_CONFIRMATION_REQUIRED`), `POST /api/admin/payouts/[id]/{start-verification,verify,approve,confirm,complete,fail,reject}` HTTP E2E (`FINANCE` RBAC on `/confirm`/`/fail` vs `403` on `/reject`, `403 MAKER_CHECKER_VIOLATION` across all roles including `SUPER_ADMIN`, `409 DUPLICATE_UTR`, `PAYOUT_REFUND`)
  - [ ] `POST /api/wallet/debts/[id]/dispute` live DB/HTTP verification
  - [ ] `GET /api/admin/debts`, `POST /api/admin/debts/[id]/resolve` HTTP E2E
  - [ ] `PATCH /api/admin/merchants/[id]`, `POST /api/admin/notifications/test`, `GET /api/wallet`

### Gate B — Missing Backend APIs (`GAP-02` -> `GAP-09`) Design Approval & Implementation
- [x] **P0 Backend Implementation (`GAP-01` & Admin Payout Detail):** Implemented locally in Phase 13 (`IN DEVELOPMENT`, DB/service tested via `test-payout-redesign.mjs` 11/11; HTTP E2E & deployment tracked in Gate A).
- [ ] **P1 User Journeys (`GAP-02`–`GAP-06`):** Approve & implement User Cashbacks list (`GET /api/cashbacks`), User Debts list (`GET /api/wallet/debts`), Paginated Transactions, Single Withdrawal Detail, and Password Reset / Auth Callback routes.
- [ ] **P2 Query/Ops Fixes (`GAP-07`–`GAP-09`):** Fix `NEEDS_CAMPAIGN_RULE` omission in `AdminConversionsQuerySchema`, implement `NotificationLog` viewer/requeue if required, and decide on public cashback preview hints & distributed Redis rate limiting.

### Gate C — Final Security Assessment & Explicit Owner Authorization
- [ ] Re-run consolidated QA & security audit suite + build verification (`tsc --noEmit`, `npm run lint`, `npx next build --webpack`).
- [ ] Project owner explicitly grants authorization to transition from **Pre-Integration Preparation** to **Frontend-Backend Integration**.
