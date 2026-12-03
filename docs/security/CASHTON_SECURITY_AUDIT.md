# CashTon — Comprehensive Backend Security & Financial Integrity Audit

**Audit Date:** 2026-12-01  
**Auditor Role:** Independent Senior Application Security Engineer, Backend Security Auditor, Database Security Engineer & Financial Systems Reviewer  
**Codebase Location:** `cashton/` (`Next.js 16.4.6`, `React 19.3.0`, `TypeScript 5`, `Prisma 7.10.1`, `Supabase Auth & PostgreSQL`, `Resend`, `Vercel`)  
**Repository State Audited:** Production baseline + Phase 9 notifications + uncommitted Step 2 bank-transfer payout redesign (migrations `20261201170000_payout_redesign_enums` and `20261201170100_payout_redesign_schema_and_rls` local only, **not yet applied to production**).

---

## 1. Executive Assessment & Production Readiness Verdict

### Verdict: **NOT READY FOR PRODUCTION DEPLOYMENT (P0/P1 Blockers Present)**

CashTon demonstrates mature defensive engineering across core database locking, atomic ledger mutations, PostgREST RLS lock-down, fail-closed cron/webhook verification, and PII redaction in notification logs. However, an independent source-level and runtime audit of the Step 2 bank-transfer payout redesign and surrounding financial subsystems uncovered **critical accounting, SLA, CSV interoperability, legacy endpoint parity, concurrency, and key-governance defects** that must be remediated before applying migrations or shipping to real users.

| Severity | Count | Summary of Highest-Risk Findings |
| :--- | :---: | :--- |
| **P0 (Critical)** | 2 | 1. `getWalletSummary()` excludes `CONFIRMED` payouts from `totalPaidOut` (`0.00` reported on settled bank transfers).<br>2. Unhandled Prisma `P2002` duplicate-UTR crash in `completePayout()` + loose legacy `/complete` validation path. |
| **P1 (High)** | 10 | 1. SLA clock checks `updatedAt` and resets whenever CSV export or stage updates occur (`PROBE_2` reproduced).<br>2. SLA ignores IST business hours/weekends/holidays, caps scans at 100 rows, and runs only once every 24h.<br>3. CSV `="digits"` formula literal fails strict bank bulk-upload portals and exhibits cross-spreadsheet formula risk.<br>4. Repeated CSV exports increment `exportCount` indefinitely without guardrails/reconciliation, creating manual double-payment exposure.<br>5. No Verifier-vs-Approver segregation (`ADMIN` can both verify and approve) & `SUPER_ADMIN` dual-role RBAC overlap; `FINANCE` can reject unapproved payouts.<br>6. Zero uniqueness checks for duplicate bank accounts or PANs across user accounts (`DUPLICATE_ACCOUNT` unused).<br>7. Non-production `getEncryptionKey()` derives deterministic SHA-256 key from `DATABASE_URL` / static literal; single key for Bank + PAN without key versioning/rotation/recovery escrow.<br>8. Missing bulk UTR/bank reconciliation endpoint and missing `COOLDOWN_ACTIVE` pre-check on withdrawal creation (debits wallet into a blocked state).<br>9. Potential `ABBA` lock-ordering inversion & stale read between `processEligibleHoldReleases()` (`Cashback` -> `Wallet`) and `executeMultiStageReversal()` (`Wallet` -> `Cashback`).<br>10. `scripts/qa-audit/8-withdrawal-payout.mjs` (33 legacy payout tests) is incompatible with bank-only/maker-checker redesign and was not updated or re-verified. |
| **P2 (Medium)** | 9 | CSRF `Origin` validation absent on cookie-auth mutating routes; `Content-Security-Policy` header missing; `Cuelinks`/`Admitad` webhook GET query secrets leak in proxy/Vercel logs; click rate limiter trusts spoofable `x-forwarded-for` in process-local memory; concurrent first-time `dispatchIdempotentNotification()` calls race before DB commit causing occasional duplicate emails; `approve/route.ts` still messages `"PROCESSING"`; Zod `withdrawalRequestSchema` coerces string amounts to JS `Number` before `Decimal`; `AdminConversionsQuerySchema` omits `NEEDS_CAMPAIGN_RULE`; missing `/api/auth/forgot-password` & `/login`/`/register` rate limits. |
| **P3 (Low / Operational)** | 5 | `AES-256-GCM` uses 16-byte IV instead of NIST 12-byte standard IV; `rejectPayout()` writes `processedByAdminId` leaving `confirmedByAdminId` null; non-transactional `register()` user+wallet upserts; offline `npm audit` could not inspect CVE advisories; Supabase Free-plan `auth_leaked_password_protection` & `supabase_admin` ACL constraints. |

---

## 2. Audit Methodology & Evidence Sources

This audit combined:
1. **Complete Static & Architectural Code Inspection:** Direct line-by-line review of `prisma/schema.prisma`, all Step 2 migrations (`20261201170000_*`, `20261201170100_*`), all `src/modules/payout/**`, `src/modules/wallet/**`, `src/modules/cashback/**`, `src/modules/conversions/**`, `src/modules/affiliate-clicks/**`, `src/modules/auth/**`, `src/lib/security/**`, `src/lib/auth/**`, `src/lib/notifications/**`, `src/lib/validations/**`, `app/api/**`, `next.config.ts`, `proxy.ts`, and `vercel.json`.
2. **Local Ephemeral Postgres Verification & Reproduction:**
   - Re-ran `node scripts/test-payout-redesign.mjs` -> `9/9 PASS [mode=LOCAL_PGLITE]`
   - Re-ran `node scripts/test-phase9-notifications.mjs` -> `8/8 PASS [mode=LOCAL_PGLITE]`
   - Executed TypeScript (`tsc --noEmit`) -> `0` errors; ESLint (`npm run lint`) -> `0` errors.
   - Executed two custom isolated PGlite audit probes (`PROBE_1` through `PROBE_6`) confirming `getWalletSummary()` missing `CONFIRMED` payout aggregation, `exportApprovedPayoutsCsv()` resetting the SLA `updatedAt` timer, `completePayout()` failing to catch duplicate-UTR constraint errors, duplicate PAN/bank verification across multiple users, same-admin verify+approve, `exportCount: 2` unbounded re-export, CSV `="digits"` quoting, `DATABASE_URL` SHA-256 fallback key derivation, and cooldown withdrawal creation vs 24h approval boundary.
3. **Production Safety Boundary:** Zero changes were made to application code, Prisma schemas, migrations, or packages. Zero queries or mutations were executed against production Supabase PostgreSQL.

---

## 3. Master Findings Summary Table

For full line-by-line analysis, exploitation scenarios, remediations, and test specs for payout & financial findings, see [PAYOUT_SECURITY_AUDIT.md](file:///Users/bhautik/Projects/astonMedia/CashTon.com/cashton/docs/security/PAYOUT_SECURITY_AUDIT.md) and [FINANCIAL_INTEGRITY_AUDIT.md](file:///Users/bhautik/Projects/astonMedia/CashTon.com/cashton/docs/security/FINANCIAL_INTEGRITY_AUDIT.md).

| ID | Title | Location | Severity | Category |
| :--- | :--- | :--- | :---: | :--- |
| **AUD-01** | `getWalletSummary()` omits `CONFIRMED` payouts from `totalPaidOut` | `src/modules/wallet/wallet.service.ts:88-94` | **P0** | Confirmed implementation defect |
| **AUD-02** | Legacy `completePayout()` crashes (HTTP 500) on duplicate UTR & lacks `utrSchema` | `src/modules/payout/payout.service.ts:1087-1132`, `app/api/admin/payouts/[id]/complete/route.ts:27` | **P0** | Confirmed implementation defect |
| **AUD-03** | SLA checks `updatedAt`, allowing CSV export & stage updates to silently reset the 48h clock | `src/modules/payout/payout-sla.service.ts:38-64` | **P1** | Confirmed implementation defect |
| **AUD-04** | SLA ignores working hours/weekends/holidays, caps at 100 rows, runs 1x/day | `src/modules/payout/payout-sla.service.ts:36-44`, `vercel.json:16-19` | **P1** | Confirmed implementation defect |
| **AUD-05** | CSV `="digits"` formula literal breaks bank bulk-upload portals & spreadsheet uniformity | `src/modules/payout/payout-csv.service.ts:41-51,82-90,95-100` | **P1** | Confirmed implementation defect |
| **AUD-06** | Unbounded CSV re-exports without reconciliation lock enable duplicate bank transfers | `src/modules/payout/payout.service.ts:857-983` | **P1** | Architectural improvement |
| **AUD-07** | No Verifier-vs-Approver separation, `SUPER_ADMIN` dual-gate risk, `FINANCE` over-broad `/reject` | `src/modules/payout/payout.service.ts:735-840`, `src/lib/auth/rbac.ts:63-127`, `app/api/admin/payouts/[id]/reject/route.ts:15` | **P1** | Confirmed implementation defect |
| **AUD-08** | Zero uniqueness check for duplicate Bank Account / PAN across user accounts | `prisma/schema.prisma:212-239`, `src/modules/payout/payout.service.ts:194-310` | **P1** | Confirmed implementation defect |
| **AUD-09** | Single unversioned encryption key, no rotation/escrow, deterministic non-prod `DATABASE_URL` fallback | `src/lib/security/encryption.ts:12-48,54-99` | **P1** | Confirmed implementation defect |
| **AUD-10** | Missing bulk UTR reconciliation endpoint & withdrawal creation allowed during 24h cooldown | `src/modules/payout/payout.service.ts:435-640,807-820` | **P1** | Architectural improvement |
| **AUD-11** | Potential `ABBA` lock inversion & stale cashback read (`hold-back` vs `debt` reversal) | `src/modules/wallet/hold-back.service.ts:47-87`, `src/modules/wallet/debt.service.ts:442-511` | **P1** | Potential vulnerability requiring further testing |
| **AUD-12** | Legacy 33-test payout suite (`8-withdrawal-payout.mjs`) outdated and unrun post-redesign | `scripts/qa-audit/8-withdrawal-payout.mjs:145-1200` | **P1** | Business/compliance dependency |
| **AUD-13** | Absence of `Origin`/`Referer` CSRF verification on cookie-authenticated POST/PATCH endpoints | `app/api/users/**`, `app/api/wallet/**`, `app/api/admin/**` | **P2** | Potential vulnerability requiring further testing |
| **AUD-14** | Missing `Content-Security-Policy` header in `next.config.ts` | `next.config.ts:10-42` | **P2** | Architectural improvement |
| **AUD-15** | GET affiliate webhook endpoints accept static secrets in query strings (`?secret=`) | `app/api/webhooks/admitad/route.ts:7-8`, `app/api/webhooks/cuelinks/route.ts:7-8`, adapters | **P2** | Potential vulnerability requiring further testing |
| **AUD-16** | Click endpoint rate limiter trusts spoofable `x-forwarded-for` in process-local memory | `app/api/deals/[slug]/click/route.ts:25-30`, `src/modules/affiliate-clicks/rate-limiter.ts:6-49` | **P2** | Potential vulnerability requiring further testing |
| **AUD-17** | No rate limiting or account lockout on `/api/auth/login` & `/register`; no `/forgot-password` flow | `app/api/auth/login/route.ts:5-36`, `app/api/auth/register/route.ts:5-36` | **P2** | Architectural improvement |
| **AUD-18** | Pre-insert Resend dispatch in `dispatchIdempotentNotification()` can double-send under concurrency | `src/lib/notifications/notification.service.ts:133-340` | **P2** | Potential vulnerability requiring further testing |
| **AUD-19** | `approve/route.ts` response message still claims `"transitioned to PROCESSING"` | `app/api/admin/payouts/[id]/approve/route.ts:62` | **P2** | Confirmed implementation defect |
| **AUD-20** | Zod `withdrawalRequestSchema` converts amount string to JS float before `Decimal`; `Number(debtCreated)` check | `src/lib/validations/payout.schema.ts:183`, `src/modules/conversions/conversion.service.ts:83` | **P2** | Architectural improvement |
| **AUD-21** | `AdminConversionsQuerySchema` omits `NEEDS_CAMPAIGN_RULE` enum filter | `src/lib/validations/conversion.schema.ts:11-18` | **P2** | Confirmed implementation defect |
| **AUD-22** | AES-GCM uses 16-byte IV instead of NIST 12-byte optimal IV | `src/lib/security/encryption.ts:4,57` | **P3** | Architectural improvement |
| **AUD-23** | `rejectPayout()` leaves `confirmedByAdminId` blank while populating `processedByAdminId` | `src/modules/payout/payout.service.ts:1245-1254` | **P3** | Architectural improvement |
| **AUD-24** | `register()` user upsert + wallet upsert not wrapped in single `prisma.$transaction` | `src/modules/auth/auth.service.ts:74-99` | **P3** | Architectural improvement |
| **AUD-25** | Dependency vulnerability check (`npm audit`) blocked by offline sandbox; needs CI scan | `package.json` | **P3** | Business/compliance dependency |
| **AUD-26** | Supabase Free-plan leaked-password check disabled & `supabase_admin` default ACL warning | `PROJECT_STATUS.md`, `AGENTS.md` | **P3** | Business/compliance dependency |

---

## 4. Wider Backend Application Security Audit (Non-Payout Systems)

### 4.1 Authentication, Session Handling & Registration
- **What exists:** Supabase cookie-based SSR auth (`@supabase/ssr`) revalidates JWTs via `supabase.auth.getUser()` on every request in `src/lib/supabase/proxy.ts:29` and `src/lib/auth/current-user.ts:6`, followed by server-side DB lookup of the Prisma `User` row (`src/lib/auth/rbac.ts:20-50`). `register()` strictly hardcodes `role: "USER"` (`src/modules/auth/auth.service.ts:81`) and validates Indian mobile format and email normalization via strict Zod `.strict()` schemas (`src/lib/validations/auth.schema.ts:4-40`).
- **Gaps identified:**
  - **AUD-17 (`P2` — Architectural improvement):** `POST /api/auth/login` (`app/api/auth/login/route.ts:5-36`) and `POST /api/auth/register` (`app/api/auth/register/route.ts:5-36`) enforce no IP/account rate limit or brute-force backoff at the CashTon API boundary (relying solely on Supabase defaults). Password reset (`/api/auth/forgot-password` / `/reset-password`) is unimplemented.
  - **AUD-24 (`P3` — Architectural improvement):** In `src/modules/auth/auth.service.ts:74-99`, `prisma.user.upsert` and `prisma.wallet.upsert` execute as two separate queries rather than one transaction (self-heals on retry/login, low severity).
  - **AUD-26 (`P3` — Business/compliance dependency):** Supabase Free plan disables `auth_leaked_password_protection` (HaveIBeenPwned check); requires Supabase Pro upgrade when going live with high-value accounts.

### 4.2 CSRF & HTTP Security Headers
- **AUD-13 (`P2` — Potential vulnerability requiring further testing):** Cookie-authenticated state-changing endpoints (`app/api/users/payout-details/route.ts:42`, `app/api/wallet/withdrawals/route.ts:13`, `app/api/users/profile/route.ts:52`, `app/api/wallet/debts/[id]/dispute/route.ts:6`, `app/api/admin/**`) rely solely on Supabase cookie `SameSite` defaults and `JSON` `Content-Type` assumptions. None of the handlers verify the `Origin` / `Referer` header or an explicit anti-CSRF token, and several handlers (e.g., `app/api/admin/payouts/[id]/verify/route.ts:9`, `start-verification/route.ts:9`, `notifications/test/route.ts:11`) accept body-less `POST` requests without validating `Content-Type`.
  - **Exploitation scenario:** If Supabase SSR sets `SameSite=Lax` (or a subdomain/CORS misconfiguration occurs), a malicious third-party form `POST` targeting bodyless routes like `/api/admin/payouts/<id>/verify` or `/api/admin/notifications/test` can trigger unintended actions from a logged-in admin browser session.
  - **Remediation:** Enforce strict `Origin` == allowed `NEXT_PUBLIC_APP_URL` host verification in `proxy.ts` / route middleware for all mutating methods (`POST`, `PUT`, `PATCH`, `DELETE`) on authenticated routes, excluding signed webhooks/cron endpoints.
- **AUD-14 (`P2` — Architectural improvement):** `next.config.ts:10-42` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and production `Strict-Transport-Security`, but omits a `Content-Security-Policy` (CSP) header. Adding a baseline `Content-Security-Policy` (with `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`) prevents XSS escalation if future UI components introduce rich HTML.

### 4.3 Affiliate Webhooks, Redirects & Rate Limiting
- **AUD-15 (`P2` — Potential vulnerability requiring further testing):**
  - `app/api/webhooks/admitad/route.ts:7-8` and `app/api/webhooks/cuelinks/route.ts:7-8` route `GET` requests to `handleWebhookRequest()`. Both `src/modules/conversions/adapters/admitad.adapter.ts:62-66` and `cuelinks.adapter.ts:63-66` authenticate via query parameter (`?secret=`, `?token=`, `?key=`). While `safeEqual()` prevents timing attacks, URL query secrets are routinely persisted in CDN, reverse-proxy, Vercel Edge access logs, and monitoring traces.
  - **Remediation:** Prefer `POST` with header/HMAC auth (`x-webhook-secret` / HMAC signature) whenever the affiliate network supports it; strip/redact query parameters from any HTTP request logging; rotate secrets quarterly; keep unverified providers disabled in `CONVERSION_INGESTION_ENABLED_PROVIDERS`.
- **AUD-16 (`P2` — Potential vulnerability requiring further testing):**
  - `app/api/deals/[slug]/click/route.ts:25-30` reads the leftmost IP from `request.headers.get("x-forwarded-for")` and passes it to an in-memory `Map` (`src/modules/affiliate-clicks/rate-limiter.ts:6-49`).
  - **What goes wrong:** Attackers can rotate spoofed `X-Forwarded-For` header values on every request (and serverless Vercel cold starts/horizontal instances do not share process memory), allowing click-flood spam (`AffiliateClick` DB bloat).
  - **Remediation:** Extract `request.headers.get("x-real-ip")` or Vercel's edge-injected IP rather than client-controllable leftmost `X-Forwarded-For`, and migrate to Redis/Upstash rate limiting for multi-instance production limits.
- **Verified Safe Controls in Clicks/Redirects:** `isSafeRedirectUrl()` (`src/modules/affiliate-clicks/click.service.ts:25-100`) strictly rejects non-HTTP(S) schemes, credentials in URLs, control chars, trailing dots, `localhost`/`.local`/`.internal`, RFC1918/link-local/CGNAT IPv4 ranges (`169.254.169.254`), and IPv6 bracket literals, and `generateSecureClickId()` uses 24 random CSPRNG bytes. `app/api/go/[clickId]/route.ts:24-33` sets `307`, `no-store`, `nosniff`, and `strict-origin-when-cross-origin`.

### 4.4 Notifications & PII Redaction Audit
- **Verified Safe Controls:**
  - `email.service.ts:49-54` `redactSensitiveText()` redacts email addresses (`[REDACTED_EMAIL]`), Resend keys (`[REDACTED_KEY]`), and Bearer tokens (`Bearer [REDACTED]`), and logs never emit plaintext emails, secrets, or bank/PAN data.
  - `templates.ts:133-140` `escapeHtml()` HTML-escapes all dynamic template variables before HTML body interpolation (`WELCOME`, cashback, debt, withdrawal, admin alert emails).
  - `retryFailedNotifications()` (`src/lib/notifications/notification.service.ts:406-652`) claims rows atomically with `FOR UPDATE SKIP LOCKED` outside Resend HTTP calls, recovers stale `PROCESSING` claims after `STALE_CLAIM_TIMEOUT_MS` (5 min), checks `claimedBy = workerId`, enforces exponential backoff + `Retry-After` honoring, and caps at 5 attempts.
  - All 3 cron routes (`/api/cron/hold-release`, `/api/cron/retry-notifications`, `/api/cron/payout-sla`) fail closed (`500`) if `CRON_SECRET` is missing and use `crypto.timingSafeEqual` on `Authorization: Bearer <token>`.
- **AUD-18 (`P2` — Potential vulnerability requiring further testing):**
  - **Location:** `src/lib/notifications/notification.service.ts:131-265, 312-340` (`dispatchIdempotentNotification()`).
  - **What it does:** Checks for existing `SENT`/`PROCESSING`/`FAILED` rows via `findMany`, calls Resend `send()` at line 260, and only afterwards inserts `NotificationLog` at line 312.
  - **What could go wrong:** Two concurrent dispatches for the same `(userId, type, referenceId)` before commit both observe no existing row, both invoke Resend `send()` (line 260), and then the second insert hits the partial unique index (`P2002` caught at line 334). While `NotificationLog` remains clean (`1` `SENT` row), two duplicate emails hit the user's inbox.
  - **Remediation:** Insert a short-lived `PROCESSING` row with `claimedAt`/`claimedBy` (guarded by a unique active-processing constraint or advisory lock per `(type, referenceId)`) **before** executing the external `fetch()` call to Resend.
- **Note (`AdminConversionsQuerySchema`):** `AUD-21 (`P2`)` — `src/lib/validations/conversion.schema.ts:11-18` omits `NEEDS_CAMPAIGN_RULE` even though `prisma/schema.prisma:128` has it, preventing admins from filtering conversions stuck in `NEEDS_CAMPAIGN_RULE`.

### 4.5 Infrastructure, Dependencies & Database Posture
- **AUD-25 (`P3`):** `npm audit --json` could not connect to `registry.npmjs.org` (`ENOTFOUND`) inside the offline sandbox; must be executed in CI / online shell before deployment.
- **Database RLS:** All existing tables + new `PayoutExportLog` enforce `ENABLE ROW LEVEL SECURITY`, revoke `anon`/`authenticated` privileges, and attach `RESTRICTIVE` `USING (false)` `deny_all_postgrest_roles` policies (`20261125120000_lock_down_public_postgrest_rls` & `20261201170100_payout_redesign_schema_and_rls:100-115`).
- **`/api/health/db/route.ts`:** Executes `SELECT 1` without leaking connection strings or stack traces (`lines 4-23`). Notice, however, `app/api/cron/hold-release/route.ts:63` returns `error: (err as Error).message` on 500 — should be scrubbed like `payout-sla/route.ts:63` (`"Failed to run..."`) to avoid raw Postgres driver text on unexpected errors.

---

## 5. Controls Verified as Strong

1. **Wallet Row-Locking & Atomic Balance Guards:** `debitWallet()` (`wallet.service.ts:319`), `creditCashbackToWallet()` (`wallet.service.ts:183`), and `restoreWalletForPayoutReversal()` (`wallet.service.ts:395`) all acquire explicit PostgreSQL `SELECT ... FOR UPDATE` locks on `"Wallet"` and guard idempotency cleanly.
2. **DB-Level Maker-Checker & UTR Constraints:** `20261201170100_payout_redesign_schema_and_rls/migration.sql:66-72` adds `Payout_maker_checker_distinct` and `Payout_confirmed_requires_utr` `CHECK` constraints plus partial-safe unique `"Payout_utr_key"` and `ON DELETE RESTRICT` admin foreign keys.
3. **Self-Action Block:** `assertNotSelfAction()` (`payout.service.ts:174-182`) blocks an admin from verifying, approving, confirming, failing, or rejecting their own payout or payout details (`403 SELF_ACTION_FORBIDDEN`).
4. **No Raw PAN/Account Leak in API Responses or Logs:** Non-export payout/profile endpoints return only masked account numbers (`maskAccountNumber`), masked PAN (`maskPan`), and last-4 digits (`formatSanitizedPayoutDetails`, `formatPayoutRecord`). Verified zero leaks in `test-payout-redesign.mjs` Test #9.
5. **Additive Two-Phase Enum Migration:** Splitting `ALTER TYPE ... ADD VALUE` (`20261201170000_payout_redesign_enums`) from default/CHECK consumption (`20261201170100_payout_redesign_schema_and_rls`) prevents PostgreSQL `55P04` deployment failures.
6. **Public Payout Webhook Isolation:** `verifyPayoutWebhookSignature()` (`src/lib/security/payout-signature.ts:38-44`) explicitly rejects `MANUAL` payouts (`403`), enforces timing-safe HMAC verification and optional 300s timestamp replay window, and fails closed (`503`) if `PAYOUT_WEBHOOK_SECRET` is unset.

---

## 6. Unverified / Out-of-Scope Areas Requiring Pre-Launch Checks

1. **Live Production Supabase Deployment & Post-Migration RLS Catalog Check:** Production DB was deliberately untouched; live `pg_class.relrowsecurity`, `pg_policies`, and constraint verification against Supabase remains pending Gate 3 approval.
2. **Vercel Preview / Production HTTP Headers & Edge Rate-Limiting:** Live TLS, HSTS, Vercel firewall/cron auth delivery, and Supabase cookie `SameSite`/`Secure`/`HttpOnly` attributes over HTTPS have not yet been inspected against a deployed Step 2 preview build.
3. **Dependency CVE Scan (`npm audit`):** Unverified offline; requires online execution.
4. **End-to-End Frontend / Admin UI Integration:** Frontend does not yet exist in-repo and was excluded from audit scope.
