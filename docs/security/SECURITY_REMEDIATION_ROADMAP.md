# CashTon — Security & Financial Remediation Roadmap

**Policy Gate:** No application code, Prisma schema, migration SQL, or production database changes are executed during this audit. All remediations below require explicit **project-owner approval** before scheduling into a post-audit Remediation & Hardening sprint (prior to Gate 3 production migration/deployment).

---

## Summary Priority Matrix

| Priority | IDs | Theme | Production Gate Requirement |
| :---: | :--- | :--- | :--- |
| **P0 (Blocker)** | `AUD-01`, `AUD-02` | Wallet summary `CONFIRMED` accounting bug + `/complete` duplicate-UTR crash & weak UTR schema | **Must fix before deploy** |
| **P1 (High)** | `AUD-03` – `AUD-12` | SLA clock reset & working hours, CSV `="digits"` vs XLSX bank-portal safety, re-export lock, Maker-Checker/Verifier-Approver separation, Bank/PAN duplicate blind index, encryption key versioning/fallback removal, bulk UTR reconciliation, `hold-release` vs reversal lock order, update legacy `8-withdrawal-payout.mjs` suite | **Fix `AUD-03`, `AUD-05`–`AUD-09`, `AUD-11`, `AUD-12` before launch; schedule `AUD-04`/`AUD-10` before scaling** |
| **P2 (Medium)** | `AUD-13` – `AUD-21` | Origin CSRF guard, CSP header, webhook GET secret mitigation, XFF/Redis click rate limit, auth route rate limits, pre-claim `NotificationLog`, `/approve` message fix, Decimal Zod output, `NEEDS_CAMPAIGN_RULE` query enum | **Fix in Hardening Sprint** |
| **P3 (Low)** | `AUD-22` – `AUD-26` | 12-byte GCM IV for v2, standardized `rejectPayout` attribution, `register()` transaction wrapper, online `npm audit`, Supabase Pro password-leak protection | **Backlog / Ops Readiness** |

---

## Detailed Remediation Workpackages

### Workpackage 1 — P0 Critical Production Blockers

1. **Fix `getWalletSummary()` `CONFIRMED` Payout Aggregation (`AUD-01`)**
   - **Target:** `src/modules/wallet/wallet.service.ts:87-94`
   - **Action:** Update `where: { userId, status: { in: ["PAID", "CONFIRMED"] } }`. Grep codebase for any other `"PAID"`-only payout status filters.
   - **Complexity:** Low (1 file, <10 lines) | **Risk Reduction:** Eliminates false `0.00` paid-out wallet summaries for all bank-transfer users.

2. **Harden or Deprecate Legacy `/complete` & `completePayout()` (`AUD-02`)**
   - **Target:** `src/modules/payout/payout.service.ts:1087-1132`, `src/lib/validations/payout.schema.ts:237-245`, `app/api/admin/payouts/[id]/complete/route.ts`
   - **Action:** Validate `providerReference` against strict `utrSchema` when `payout.status === "APPROVED"` (or reject `APPROVED` payouts via `/complete` directing operators strictly to `/confirm`), AND wrap `tx.payout.update` in `P2002` catch returning `409 DUPLICATE_UTR`.
   - **Complexity:** Low | **Risk Reduction:** Eliminates HTTP 500 crashes and junk `"N/A"` UTR entries bypassing `CONFIRMED` quality rules.

---

### Workpackage 2 — P1 High-Priority Payout, Concurrency & Key Hardening

3. **Fix Payout SLA Clock & Business-Hours Evaluation (`AUD-03`, `AUD-04`)**
   - **Target:** `src/modules/payout/payout-sla.service.ts`, `vercel.json`, `src/modules/payout/payout.config.ts`, `src/lib/notifications/notification.service.ts:962`
   - **Action:**
     - Replace `updatedAt` with `createdAt` (end-to-end SLA) + dedicated stage timestamps (`verifiedAt`, `approvedAt`). Never allow `exportApprovedPayoutsCsv()` to reset the SLA timer.
     - Implement IST working-hours / weekend / holiday-aware age helper (`calculateWorkingHoursElapsed`).
     - Paginate/loop past the 100-row query limit (`while` batch cursor) and upgrade cron cadence (e.g., hourly `0 * * * *`) with escalation keys (`:48h`, `:72h`).
   - **Complexity:** Medium | **Dependencies:** Business confirmation of IST office hours & holiday calendar.

4. **Upgrade Bank Export Format (Native XLSX + Strict Raw Bank CSV) & Guard Re-Exports (`AUD-05`, `AUD-06`)**
   - **Target:** `src/modules/payout/payout-csv.service.ts`, `src/modules/payout/payout.service.ts:857-1008`, `src/lib/validations/payout.schema.ts:275-282`, `app/api/admin/payouts/export/route.ts`
   - **Action:**
     - Introduce explicit `format: "xlsx" | "bank_csv"` (replacing `="digits"` formula hacks in `.csv`). Use explicit text cell formatting (`'@'`) in `.xlsx` for Excel/Sheets/LibreOffice preservation of leading zeros without formula expressions, and emit strict raw whitelisted ASCII columns for `bank_csv` bank portal uploads.
     - Default `onlyUnexported: true`; reject re-export of previously exported rows unless `allowReexport: true` + non-empty `reason` + `FINANCE`/`SUPER_ADMIN` role, returning warning header `X-Export-Contains-Reexports`.
   - **Complexity:** Medium | **Dependencies:** Approve adding vetted `exceljs` (or `xlsx` pinned clean version) dependency if `.xlsx` selected; confirm target bank portal spec (HDFC/ICICI/Axis/RazorpayX).

5. **Strengthen Segregation of Duties & RBAC Boundaries (`AUD-07`)**
   - **Target:** `src/modules/payout/payout.service.ts:735-841,1211-1255`, `src/lib/auth/rbac.ts`, `app/api/admin/payouts/[id]/reject/route.ts`
   - **Action:**
     - Prevent same admin from acting as both Verifier and Maker-Approver (`if (payout.verifiedByAdminId === adminId) throw 403`) or enforce threshold-gated dual ops verification.
     - Review `SUPER_ADMIN` privilege on `/confirm` vs requiring dedicated `FINANCE` role check (`requireFinanceOnly`) or mandatory secondary audit alert whenever `SUPER_ADMIN` overrides `FINANCE`.
     - Restrict `FINANCE` from calling `/reject` on pre-approval `PENDING_VERIFICATION` / `UNDER_VERIFICATION` / `VERIFIED` records.
   - **Complexity:** Low–Medium | **Dependencies:** Ops staffing confirmation (≥2 `ADMIN`s + ≥1 `FINANCE`).

6. **Enforce Cross-Account Bank Account & PAN Uniqueness (`AUD-08`)**
   - **Target:** `prisma/schema.prisma`, new migration, `src/lib/security/encryption.ts`, `src/modules/payout/payout.service.ts:194-310`
   - **Action:** Add `panHash` and `bankAccountIfscHash` HMAC-SHA256 blind-index columns (keyed by dedicated env secret) with unique index or explicit duplicate-account block (`409 DUPLICATE_ACCOUNT`) when different `userId`s submit the same PAN or bank account + IFSC.
   - **Complexity:** Medium (requires additive migration + backfill check).

7. **Harden Encryption Key Lifecycle, Remove Static Fallback & Support Rotation (`AUD-09`, `AUD-22`)**
   - **Target:** `src/lib/security/encryption.ts`
   - **Action:** Remove static string / `DATABASE_URL` key derivation fallback; add versioned ciphertext envelope (`v2:<12-byte-iv>:<tag>:<cipher>`) with multi-key decryption ring (`PAYOUT_ENCRYPTION_KEYS_JSON` or `_V1`/`_V2`) + HKDF domain separation (Bank vs PAN vs BlindIndex) and documented offline/KMS recovery escrow.
   - **Complexity:** Medium.

8. **Canonical Lock Ordering (`Wallet` -> `Cashback`) Across Financial Transactions (`AUD-11`)**
   - **Target:** `src/modules/wallet/hold-back.service.ts:45-103`, `src/modules/wallet/debt.service.ts:442-511`
   - **Action:** Always acquire `Wallet FOR UPDATE` before `Cashback FOR UPDATE`, and re-read `Cashback.heldAmount` only after acquiring both row locks. Add DB `CHECK` constraints guaranteeing non-negative `Wallet` balances and `Cashback.heldAmount >= 0`.
   - **Complexity:** Medium (critical concurrency fix + additive migration).

9. **Bulk Bank Reconciliation & Cooldown UX Prevention (`AUD-10`)** + **Update Legacy Payout Suite (`AUD-12`)**
   - **Target:** New `POST /api/admin/payouts/reconcile-batch` route + service; `createWithdrawalRequest()` (`payout.service.ts:435-640`); `scripts/qa-audit/8-withdrawal-payout.mjs`
   - **Action:** Block withdrawal creation with `409 COOLDOWN_ACTIVE` + `cooldownEndsAt` during active cooldown; implement `FINANCE`-only batch UTR reconciliation endpoint; update `8-withdrawal-payout.mjs` all 33 regression scenarios for bank-transfer workflow and rerun in full.
   - **Complexity:** Medium–High.

---

### Workpackage 3 — P2/P3 Platform Defense-in-Depth

- **`AUD-13` (Origin CSRF guard):** Validate `Origin`/`Referer` against `NEXT_PUBLIC_APP_URL` in `proxy.ts` for authenticated cookie mutating requests.
- **`AUD-14` (CSP Header):** Add baseline `Content-Security-Policy` in `next.config.ts`.
- **`AUD-15` (Affiliate Webhook GET Secrets):** Migrate Cuelinks/Admitad callbacks to `POST` header secrets where supported and redact query strings from HTTP logs.
- **`AUD-16` / `AUD-17` (Rate Limiting & Password Reset):** Use trusted proxy IP headers + Redis/Upstash backing for click & auth (`/login`, `/register`) endpoints; implement `/api/auth/forgot-password`.
- **`AUD-18` (Notification Pre-Claim):** Claim a short-lived `PROCESSING` row before calling Resend in `dispatchIdempotentNotification()`.
- **`AUD-19`, `AUD-20`, `AUD-21`, `AUD-23`, `AUD-24`, `AUD-25`, `AUD-26`:** Fix `/approve` response text (`"APPROVED"`), keep Zod monetary strings exact until `Prisma.Decimal`, add `NEEDS_CAMPAIGN_RULE` to `AdminConversionsQuerySchema`, wrap `register()` upserts in `$transaction`, run `npm audit` online in CI, and enable Supabase Pro leaked-password protection prior to public scale.
