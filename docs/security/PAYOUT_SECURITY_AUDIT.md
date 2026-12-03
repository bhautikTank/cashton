# CashTon — Bank-Transfer-Only Payout Security Audit

**Audit Scope:** Complete security, RBAC, maker-checker, encryption/key-management, cooldown, CSV export/injection, reconciliation, and SLA audit of the Step 2 bank-transfer-only payout redesign (`src/modules/payout/**`, `src/lib/security/encryption.ts`, `src/lib/auth/rbac.ts`, `src/lib/validations/payout.schema.ts`, `app/api/admin/payout*`, `app/api/users/payout-details/**`, `app/api/wallet/withdrawals/**`, `app/api/cron/payout-sla/**`, `prisma/schema.prisma`, Step 2 migrations).

---

## 1. End-to-End Role & RBAC Authorization Matrix

Every route derives identity strictly from server-side Supabase session verification (`supabase.auth.getUser()`) + Prisma `User.role` lookup (`src/lib/auth/rbac.ts:20-50,80-105`), never trusting request headers or payloads for user identity or roles.

| Route | Auth Guard (`rbac.ts`) | `USER` | `ADMIN` | `FINANCE` | `SUPER_ADMIN` | Audit Assessment |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `GET/POST /api/users/payout-details` | `requireAuth()` | Own | Own | Own | Own | Safe (self-scoped via `profile.id`). |
| `GET/POST /api/wallet/withdrawals` | `requireAuth()` | Own | Own | Own | Own | Safe (self-scoped via `profile.id`). |
| `GET /api/admin/payout-details` | `requireAdmin()` | 403 | Allow | 403 | Allow | Safe. Never returns raw encrypted acct/PAN. |
| `POST /api/admin/payout-details/[id]/verify` | `requireAdmin()` | 403 | Allow | 403 | Allow | Enforces `assertNotSelfAction` (`payout.service.ts:363`). |
| `POST /api/admin/payout-details/[id]/reject` | `requireAdmin()` | 403 | Allow | 403 | Allow | Enforces `assertNotSelfAction` (`payout.service.ts:413`). |
| `GET /api/admin/payouts` | `requirePayoutOps()` | 403 | Allow | Allow | Allow | Safe (masked summaries only). |
| `GET /api/admin/payouts/[id]` | `requirePayoutOps()` | 403 | Allow | Allow | Allow | Safe (masked summaries only). |
| `POST /api/admin/payouts/[id]/start-verification` | `requireAdmin()` | 403 | Allow | 403 | Allow | Self-action blocked (`payout.service.ts:719`). |
| `POST /api/admin/payouts/[id]/verify` | `requireAdmin()` | 403 | Allow | 403 | Allow | **Gap (AUD-07):** Same `ADMIN` can also `/approve`. |
| `POST /api/admin/payouts/[id]/approve` | `requireAdmin()` | 403 | Allow | 403 | Allow | **Gap (AUD-07, AUD-19):** Stale `"PROCESSING"` response text. |
| `POST /api/admin/payouts/export` | `requirePayoutOps()` | 403 | Allow | Allow | Allow | **Gap (AUD-06):** Any role can re-export unlimited times; plaintext CSV. |
| `POST /api/admin/payouts/[id]/confirm` | `requireFinanceChecker()` | 403 | 403 | Allow | Allow | **Gap (AUD-07):** `SUPER_ADMIN` can approve Payout A and confirm Payout B, or collaborate with secondary `SUPER_ADMIN`. |
| `POST /api/admin/payouts/[id]/complete` | `requireFinanceChecker()` | 403 | 403 | Allow | Allow | **Blocker (AUD-02):** Uncaught `P2002` HTTP 500; bypasses `utrSchema`. |
| `POST /api/admin/payouts/[id]/fail` | `requireFinanceChecker()` | 403 | 403 | Allow | Allow | `APPROVED -> FAILED` reversal safe & idempotent. |
| `POST /api/admin/payouts/[id]/reject` | `requirePayoutOps()` | 403 | Allow | Allow | Allow | **Gap (AUD-07):** `FINANCE` (checker) can reject unapproved ops payouts (`PENDING_VERIFICATION`/`UNDER_VERIFICATION`). |
| `POST/GET /api/cron/payout-sla` | `Bearer CRON_SECRET` | 401 | 401 | 401 | 401 | Timing-safe auth; fails closed if secret unset. |
| `POST /api/webhooks/payouts/[provider]` | HMAC + secret | 403 (MANUAL) | N/A | N/A | N/A | `MANUAL` payouts hard-blocked (`403`). |

---

## 2. State Machine & Transition Integrity

Defined in `VALID_PAYOUT_TRANSITIONS` (`src/modules/payout/payout.service.ts:62-73`):

```
[Bank-Transfer Flow]
PENDING_VERIFICATION ──▶ UNDER_VERIFICATION ──▶ VERIFIED ──▶ APPROVED ──▶ CONFIRMED (Terminal + UTR)
        │                        │                  │            │
        └─────────▶ REJECTED ◀───┴──────────────────┴────────────┼──▶ FAILED (Terminal + Wallet Refund)
                  (Terminal + Wallet Refund)                     └──▶ REJECTED (Terminal + Wallet Refund)

[Legacy Compatibility Preserved]
PENDING ──▶ UNDER_VERIFICATION | VERIFIED | PROCESSING | REJECTED
PROCESSING ──▶ PAID | CONFIRMED | FAILED | REJECTED
CONFIRMED / PAID / FAILED / REJECTED ──▶ [] (Strict terminal states)
```

All transitions acquire `SELECT id FROM "Payout" WHERE id = $1 FOR UPDATE` inside `prisma.$transaction(..., INTERACTIVE_TX_OPTIONS)` before checking and mutating state.

---

## 3. Detailed Security Findings (Payout Domain)

### [AUD-02] Legacy `completePayout()` Crashes with HTTP 500 on Duplicate UTR & Accepts Weak References
- **File & Lines:** `src/modules/payout/payout.service.ts:1087-1132`, `src/lib/validations/payout.schema.ts:237-245`, `app/api/admin/payouts/[id]/complete/route.ts:27-55`
- **Severity:** **P0 (Critical)** | **Category:** Confirmed implementation defect
- **What it does:** `POST /api/admin/payouts/[id]/complete` remains active for backward compatibility and validates input with `adminCompletePayoutSchema` (`providerReference: z.string().trim().min(3).max(128)`), then calls `completePayout()`, which writes `utr: providerReference.trim()`.
- **What could go wrong:**
  1. `completePayout()` has **no `try/catch` handling Prisma `P2002`** (unlike `confirmPayout()` at `payout.service.ts:1063-1071`). Submitting a duplicate UTR hits `"Payout_utr_key"` and surfaces as an unhandled HTTP `500` in `/complete/route.ts:50-55` (confirmed in `PROBE_3` where Prisma threw `P2002` inside `@prisma/client` without `PayoutServiceError`).
  2. `adminCompletePayoutSchema` allows arbitrary strings down to 3 characters with spaces/special symbols (e.g., `"ok "` or `"---"`), bypassing `utrSchema` (`/^[A-Za-z0-9\-_]+$/`, min 6 chars at `payout.schema.ts:222-227`) even when transitioning an `APPROVED` payout to `CONFIRMED` (`payout.service.ts:1116`).
- **Exploitation / failure scenario:** A finance operator accidentally uses `/complete` instead of `/confirm` with a previously reconciled UTR (causing an HTTP 500 outage and potential retry confusion) or confirms a bank payout with `"N/A"` (`length === 3`), satisfying the DB constraint `"length(btrim(utr)) > 0"` while leaving no valid bank UTR.
- **Recommended remediation:** Either deprecate/return `410 Gone` on `/complete` once legacy `PROCESSING` rows reach 0, OR validate `providerReference` with `utrSchema` when `payout.status === "APPROVED"` and catch `P2002` in `completePayout()` returning `409 DUPLICATE_UTR`.
- **Verification test required:** Attempt `POST /api/admin/payouts/[id]/complete` on an `APPROVED` payout with (a) `"N/A"` -> must reject `400`, and (b) an already-used UTR -> must return deterministic `409 DUPLICATE_UTR` (never `500`).

---

### [AUD-03] SLA Watchdog Uses `updatedAt` — CSV Export & Stage Transitions Silently Reset the Clock
- **File & Lines:** `src/modules/payout/payout-sla.service.ts:38-64`
- **Severity:** **P1 (High)** | **Category:** Confirmed implementation defect
- **What it does:** `checkAndAlertPayoutSlaBreaches()` queries open payouts using `where: { status: { in: SLA_WATCHED_STATUSES }, updatedAt: { lte: cutoff } }` and calculates `ageHours` from `payout.updatedAt`.
- **What could go wrong:** Prisma's `@updatedAt` (`prisma/schema.prisma:545`) automatically updates whenever **any column on `Payout` changes**.
  - Specifically, `exportApprovedPayoutsCsv()` (`payout.service.ts:975-983`) updates `exportedAt`, `exportedByAdminId`, `exportBatchId`, and `exportCount` on all exported rows.
  - **Local Reproduction (`PROBE_2_SLA_RESET`):** A payout backdated 72 hours (`createdAt` and `updatedAt` 72h old) was flagged as breached (`breachedBeforeExport: true`). Immediately after running `exportApprovedPayoutsCsv()`, `updatedAt` jumped to `now` (`2026-12-01T12:26:42.274Z`) and `checkAndAlertPayoutSlaBreaches()` returned `breachedAfterExport: false`!
- **Exploitation / failure scenario:** A neglected or stuck payout approved 5 days ago is re-exported once every 48h in routine batch runs; it **never triggers a single `ADMIN_ALERT_PAYOUT_SLA_BREACH`** while the user's withdrawal hangs indefinitely.
- **Recommended remediation:** Measure end-to-end SLA against `createdAt <= cutoff` (`24–48h` total SLA from user withdrawal request) AND track stage-specific SLAs (`verifiedAt`, `approvedAt`, `exportedAt`) independently of `updatedAt`. Do not mutate `slaClock` during export.
- **Verification test required:** Create an `APPROVED` payout with `createdAt` = `now - 49h`, run `exportApprovedPayoutsCsv()`, and verify `checkAndAlertPayoutSlaBreaches()` STILL detects and alerts the breach.

---

### [AUD-04] SLA Ignores Business Hours / Weekends / Holidays, Caps Scan at 100 Rows, Runs Once Daily
- **File & Lines:** `src/modules/payout/payout-sla.service.ts:36-44`, `vercel.json:16-19`, `src/modules/payout/payout.config.ts:24-33`
- **Severity:** **P1 (High)** | **Category:** Confirmed implementation defect
- **What it does:** Subtracts literal calendar milliseconds (`slaHours * 3600 * 1000`), executes `take: 100`, and runs once per 24 hours at `"0 5 * * *"` UTC (`10:30 IST`). Notice also `alertAdminPayoutSlaBreach()` sets `referenceId = payout-sla:${payoutId}:${status}` (`notification.service.ts:962`), which means once alerted for `APPROVED`, no follow-up escalation alert can ever be sent even if the payout stays stuck for 2 more weeks.
- **What could go wrong:**
  1. Requests submitted Friday evening trigger false-positive weekend SLA alerts on Sunday when Indian banks / ops teams operate Mon–Fri/Sat banking windows (and RTGS/NEFT holidays).
  2. Daily cron (`24h` interval) adds up to **24 hours of detection latency** beyond a 24h–48h SLA target.
  3. During a payout backlog (>100 open payouts), rows beyond the 100th record are silently dropped (`take: 100` without loop/pagination), and because `referenceId` is deduplicated across all time, if an alert is skipped/suppressed or needs escalation, no 72h critical escalation fires.
- **Recommended remediation:**
  - Implement an IST (`Asia/Kolkata`) working-hours calculator (configurable office hours + Indian bank/public holiday table) for stage SLA evaluation.
  - Increase cron frequency (e.g., hourly `0 * * * *` or every 2h `0 */2 * * *` on Pro Vercel, or chunked cursor scan removing the hard `100` cap) and add tiered escalation keys (`:24h`, `:48h`, `:72h`).
- **Verification test required:** Unit-test working-hours calculator across Friday 18:00 IST -> Monday 10:00 IST (yielding ~1–2 working hours elapsed rather than 64 calendar hours) and verify pagination handles >100 breached payouts.

---

### [AUD-05] CSV Export Wraps Identifiers in Formula Strings (`="digits"`), Breaking Bank Portals & Spreadsheet Uniformity
- **File & Lines:** `src/modules/payout/payout-csv.service.ts:41-51,82-90,95-100`
- **Severity:** **P1 (High)** | **Category:** Confirmed implementation defect
- **What it does:** `generatePayoutExportCsv()` calls `sanitizeCsvText()` (prefixing leading `=+\-@\t\r` with `'`) for free-text fields (`fullName`, `email`, `phone`, `bankName`), and calls `formatStrictExcelText()` on `bankAccountNumber`, `ifscCode`, and `pan`, returning `="${normalized}"`. `csv-stringify` with `quoted: true` serializes this into the file as `"=""0012345678901234"""` (verified in `PROBE_4_DETAILS`).
- **What could go wrong:**
  1. **Bank Portal Rejection (Primary Operational Failure):** Indian corporate banking bulk NEFT/RTGS upload utilities (HDFC ENet, ICICI Corporate Banking, Axis, RazorpayX) parse CSV columns literally and expect raw alphanumeric strings (`0012345678901234`, `HDFC0001234`). Passing `="0012345678901234"` causes either upload schema validation rejection OR ops teams manually editing and re-saving the file in Excel — which re-introduces float/scientific-notation truncation (`1.23E+15`, losing leading zeros!).
  2. **LibreOffice Calc / Google Sheets / Cross-Client Behavior:** Emitting a literal `=` formula wrapper is fragile across non-Microsoft CSV parsers, may prompt security/external-formula warnings, and mixes formula-escaped text columns (`="...`) with apostrophe-escaped free-text columns (`'+91...`, `'=cmd...` where Excel displays the literal apostrophe depending on import mode).
  3. **Delimiter/Whitespace edge cases:** While `sanitizeCsvText()` strips `\r\n` and trims before checking `FORMULA_PREFIX_REGEX`, zero-width characters or leading non-ASCII whitespace before `=` are not stripped prior to the regex check.
- **Recommended remediation:**
  - Separate **two explicit export formats** on `POST /api/admin/payouts/export` (`format: "xlsx" | "bank_csv"`):
    - **Ops Human-Review Format (Default):** Generate native `.xlsx` (via `exceljs` / vetted library) storing `Bank Account Number`, `IFSC Code`, `PAN` in explicit string-typed cells (`cell.type = String` / number format `'@'`) with zero formula expressions anywhere, preserving leading zeros in Excel, LibreOffice Calc, and Google Sheets without `="..."` hacks.
    - **Automated Bank Portal Format (`bank_csv`):** Raw RFC-4180 CSV with strict whitelist regex validation (no `="...` wrapper) intended strictly for machine ingestion, with bold warning header/UI guidance never to open & re-save in Excel.
- **Verification test required:** Export an account starting with `000` (18 digits) in `.xlsx` and `bank_csv`; verify zero formula wrappers (`=`) exist, leading zeros are preserved intact when parsed by `exceljs`/Excel, and `" =1+1"`, `"\t=1+1"`, `"+91..."`, and `"\u200B=cmd|..."` are neutralized safely.

---

### [AUD-06] Unbounded CSV Re-Exports Create Manual Double-Transfer Risk
- **File & Lines:** `src/modules/payout/payout.service.ts:857-983`, `app/api/admin/payouts/export/route.ts:10-50`
- **Severity:** **P1 (High)** | **Category:** Architectural improvement
- **What it does:** Allows any `ADMIN`, `FINANCE`, or `SUPER_ADMIN` (`requirePayoutOps()`) to export already-exported `APPROVED` payouts (`onlyUnexported: false`, or passing explicit `payoutIds`), incrementing `exportCount` (`PROBE_4` produced `exportCount: 2` across two `PayoutExportLog` batches) with no confirmation flag, warning header, or time/state lock.
- **What could go wrong:** Two operators export the same `APPROVED` payouts across overlapping batches (`EXP-1` and `EXP-2`), upload both files to the corporate bank portal, and disburse duplicate NEFT transfers from CashTon's company bank account before finance calls `/confirm`. By the time Finance receives one UTR, real funds have already left the bank twice!
- **Recommended remediation:**
  - Default `onlyUnexported: true` in `adminExportPayoutsSchema` (currently defaults to `false` at `payout.schema.ts:278`!).
  - Require explicit `allowReexport: true` + mandatory non-empty audit `reason` whenever any selected payout already has `exportedAt !== null`, restrict re-export strictly to `FINANCE` or `SUPER_ADMIN`, emit an `X-Export-Contains-Reexports` warning header + admin notification alert, and consider an `EXPORTED` sub-state or batch lock (`exportLockedUntil`).
- **Verification test required:** Exporting an already-exported payout without `allowReexport: true` + `reason` must return `409 PAYOUT_ALREADY_EXPORTED`; default empty-body export must only include unexported `APPROVED` rows.

---

### [AUD-07] Incomplete Segregation of Duties (Verifier == Approver Allowed; `SUPER_ADMIN` Dual-Role Overlap; `FINANCE` Can Reject Pre-Approval Payouts)
- **File & Lines:** `src/modules/payout/payout.service.ts:735-841,1211-1255`, `src/lib/auth/rbac.ts:63-127`, `app/api/admin/payouts/[id]/reject/route.ts:15`
- **Severity:** **P1 (High)** | **Category:** Confirmed implementation defect
- **What it does & what could go wrong:**
  1. **Verifier == Maker-Approver (`PROBE_4` verified):** `approvePayout()` (`payout.service.ts:769-841`) does **not** check `payout.verifiedByAdminId !== adminId`. One compromised `ADMIN` can verify `PayoutDetails`, verify the `Payout`, approve it, and export the plaintext CSV. (Ideally KYC details verification vs payout verification vs maker approval have strict separation or dual control on high-value withdrawals.)
  2. **`SUPER_ADMIN` Bypasses Strict Role Boundaries:** Both `isAdminRole()` (`rbac.ts:63-65`) and `isFinanceRole()` (`rbac.ts:70-72`) include `SUPER_ADMIN`. Although `Payout_maker_checker_distinct` prevents the *exact same* `user.id` from writing both `approvedByAdminId` and `confirmedByAdminId` on one payout, `SUPER_ADMIN` holds unchecked authority across KYC approval, payout approval, plaintext bank/PAN CSV export, settlement confirmation, and debt write-offs—or two `SUPER_ADMIN` accounts/sessions could mutually approve & confirm without involving `FINANCE`.
  3. **`FINANCE` Allowed to Call `/reject` on Pre-Approval Payouts:** `app/api/admin/payouts/[id]/reject/route.ts:15` uses `requirePayoutOps()`, allowing `FINANCE` to unilaterally reject `PENDING_VERIFICATION` or `UNDER_VERIFICATION` payouts before ops review.
  - **Remediation Update (Product Decision, 2026-12-02):**
    - Intentional **2-actor maker-checker** model kept (`verifiedByAdminId` may equal `approvedByAdminId` so one admin can verify & approve; `approvedByAdminId !== confirmedByAdminId` stays strictly enforced across `confirm`, `complete`, and `fail` for **all** roles including `SUPER_ADMIN`, matching DB `CHECK` constraint `Payout_maker_checker_distinct`).
    - Restrict `/reject` to `requireAdmin()`, ensuring `FINANCE` can only confirm or fail an `APPROVED` settlement.
- **Verification test required:** Verify same `ADMIN` attempting verify+approve fails (if dual-ops enabled) or verify `FINANCE` attempting `POST /api/admin/payouts/[id]/reject` on `PENDING_VERIFICATION` returns `403`.

---

### [AUD-08] Zero Uniqueness or Duplicate Detection on Bank Account Number & PAN Across Accounts
- **File & Lines:** `prisma/schema.prisma:212-239`, `src/modules/payout/payout.service.ts:194-310`
- **Severity:** **P1 (High)** | **Category:** Confirmed implementation defect
- **What it does:** `PayoutDetails` only creates a unique constraint on `userId` (`prisma/schema.prisma:214`). `encryptedAccountNumber` and `encryptedPan` use randomized IV AES-GCM encryption, and there is no deterministic HMAC blind index (`panHash`, `bankAccountHash`). `PROBE_4_DETAILS` verified two completely separate users (`u1`, `u2`) can save and get `VERIFIED` with the **exact same `accountNumber` and `pan`**!
- **What could go wrong:**
  1. Fraudsters/sybil farmers create multiple CashTon accounts (bypassing per-user cashback caps like `Campaign.maxCashbackPerUser`) and withdraw all accounts into the exact same PAN + bank account without triggering `DUPLICATE_ACCOUNT` detection.
  2. Tax / TDS compliance (India Section 194-O / PAN-level annual payout aggregation) becomes fragmented across duplicate user rows if two accounts share one PAN without linkage.
- **Recommended remediation:**
  - Add HMAC-SHA256 deterministic keyed blind-index columns `panHash` (`@unique` or indexed) and `bankAccountIfscHash` on `PayoutDetails` (computed with a dedicated `PAYOUT_INDEX_HMAC_KEY` over normalized `PAN` and `IFSC + ":" + accountNumber`).
  - Block duplicate PAN / Bank+IFSC across different `userId`s with `409 DUPLICATE_ACCOUNT` (or flag explicitly for mandatory `SUPER_ADMIN` review during KYC verification).
- **Verification test required:** User B saving User A's verified PAN or `IFSC + accountNumber` must return `409` or be rejected/flagged cleanly without leaking User A's PII.

---

### [AUD-09] Weak Dev Key Fallback, No Key Versioning / Rotation, Single Blast-Radius Key
- **File & Lines:** `src/lib/security/encryption.ts:4,12-48,54-99`
- **Severity:** **P1 (High)** | **Category:** Confirmed implementation defect (fallback/rotation) + P3 (IV length)
- **What it does:**
  1. **Fallback risk (`lines 21-29`):** Outside deployed envs (`isDeployedEnv` check on lines 14-19), if `PAYOUT_ENCRYPTION_KEY` is unset, `getEncryptionKey()` derives a deterministic key via `SHA-256(process.env.DATABASE_URL || "cashton-dev-local-secret-key-32")` (`PROBE_5_ENC` confirmed `fallbackMatchesDbUrlSha256: true`). If `NODE_ENV` or `VERCEL_ENV` is misconfigured on a custom preview/worker container, sensitive records could silently encrypt with `DATABASE_URL` or a static hardcoded literal!
  2. **Zero Key Versioning / Rotation (`lines 54-99`):** Ciphertext format is strictly `${iv}:${authTag}:${encrypted}` without a key version prefix (`v1:`). Rotating `PAYOUT_ENCRYPTION_KEY` after staff offboarding or suspected exposure breaks decryption for all existing `PayoutDetails` records and breaks CSV export (`decryptSensitive()` throws `'Unsupported state or unable to authenticate data'`).
  3. **Single Key Blast Radius & Recovery Risk:** Both Bank Account numbers and government Tax IDs (PAN) share one env var `PAYOUT_ENCRYPTION_KEY`. If lost in Vercel env settings without encrypted secret escrow, all stored bank/PAN KYC data is permanently unrecoverable.
  4. **IV Length (`AUD-22`, P3):** `IV_LENGTH = 16` (`encryption.ts:4`); NIST SP 800-38D recommends 12-byte (96-bit) IVs for AES-GCM to avoid extra GHASH computation.
- **Recommended remediation:**
  - Remove the static string fallback (`"cashton-dev-local-secret-key-32"`) and `DATABASE_URL` derivation; require explicit `PAYOUT_ENCRYPTION_KEY` (at least dedicated `DEV_ENCRYPTION_KEY` in `.env.local` via `test` scripts) in all environments except explicit `ALLOW_INSECURE_TEST_KEY=true`.
  - Prefix all new ciphertexts with `v2:<iv>:<authTag>:<cipher>` (and use 12-byte IV for `v2`), support `PAYOUT_ENCRYPTION_KEY_V1`/`_V2` keyring decryption + background re-encryption migration script, store separate HKDF subkeys for `bank_account` vs `pan` (and `blind_index`), and store recovery key in organization password vault / KMS (`AWS KMS` / `Vercel KMS` / encrypted offline escrow).
- **Verification test required:** Verify old `v1` 3-part ciphertexts decrypt seamlessly alongside `v2` 4-part ciphertexts after key rotation, and verify unset key throws even if `NODE_ENV=development` unless explicitly mocked.

---

### [AUD-10] Missing Bank Reconciliation Workflow & Early Cooldown UX Trap
- **File & Lines:** `src/modules/payout/payout.service.ts:435-640,807-820`, `app/api/admin/payouts/**`
- **Severity:** **P1 (High)** | **Category:** Architectural improvement
- **What it does & what could go wrong:**
  1. **No Bulk UTR Reconciliation:** Ops exports batches of up to 500 payouts (`payout.schema.ts:277`), yet Finance has **no bulk UTR upload / bank reverse-feed reconciliation endpoint** (`POST /api/admin/payouts/reconcile`). Settling 200 payouts requires 200 individual `POST /confirm` requests, increasing manual copy-paste UTR mistakes.
  2. **Withdrawal Creation Allowed During 24h Cooldown (`PROBE_6_COOLDOWN` verified):** `createWithdrawalRequest()` (`payout.service.ts:435-640`) debits the user's `availableBalance` immediately even if `bankDetailsUpdatedAt` is 1 second old, leaving funds trapped in `PENDING_VERIFICATION` until `approvePayout()` later rejects with `409 COOLDOWN_ACTIVE`. Ops must either wait 24h (and watch SLA alerts) or reject+refund manually.
- **Recommended remediation:**
  - Block `createWithdrawalRequest()` up front with `409 COOLDOWN_ACTIVE` (plus `cooldownEndsAt` timestamp) when `now < cooldownEndsAt`, OR explicitly surface `cooldownEndsAt` on the payout queue and exclude active cooldown windows from SLA breach countdowns. Retain the `approvePayout()` cooldown guard as defense-in-depth.
  - Add `POST /api/admin/payouts/reconcile-batch` (strictly `requireFinanceChecker()`, Zod-validated CSV/JSON rows matching `{ payoutId, batchCode, amount, utr, outcome }`, verifying maker-checker + exact amount match inside a single batch report).
- **Verification test required:** Submit batch reconciliation with 1 valid, 1 amount mismatch, 1 duplicate UTR, and 1 maker-checker violation; verify per-row isolation and accurate reporting.

---

### [AUD-19] Stale `/approve` Response Message Says `"transitioned to PROCESSING"`
- **File & Lines:** `app/api/admin/payouts/[id]/approve/route.ts:62`
- **Severity:** **P2 (Medium)** | **Category:** Confirmed implementation defect
- **What it does:** Always returns `"Payout ${payoutId} approved and transitioned to PROCESSING"`, even though `result.status` is now `"APPROVED"` for bank-transfer payouts (`payout.service.ts:786`).
- **Remediation:** Interpolate `${result.status}` dynamically (`Payout ${payoutId} approved and transitioned to ${result.status}`).

---

### [AUD-23] `rejectPayout()` Leaves `confirmedByAdminId` Blank & Rejects Repeated Calls Unlike `failPayout()`
- **File & Lines:** `src/modules/payout/payout.service.ts:1227-1255`
- **Severity:** **P3 (Low)** | **Category:** Architectural improvement
- **What it does:** `rejectPayout()` sets `processedByAdminId: adminId` while `failPayout()` sets both `confirmedByAdminId` and `processedByAdminId`; also `rejectPayout()` throws `400 ALREADY_REFUNDED` if a refund already exists, whereas `failPayout()` returns idempotent `{ isDuplicate: true }`. Standardizing audit fields (`rejectedByAdminId` or clear status ownership) improves forensic clarity.
