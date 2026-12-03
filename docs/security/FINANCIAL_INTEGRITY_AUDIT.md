# CashTon — Financial Integrity, Wallet Ledger & Database Security Audit

**Audit Scope:** `Wallet`, `WalletTransaction`, `Cashback`, `CashbackDebt`, `Conversion`, `Payout`, `PayoutDetails`, `PayoutExportLog`, PostgreSQL RLS policies, DB constraints, and concurrency/lock ordering across all financial modules (`src/modules/wallet/**`, `src/modules/payout/**`, `src/modules/cashback/**`, `src/modules/conversions/**`, `prisma/schema.prisma`, `prisma/migrations/**`).

---

## 1. End-to-End Financial Money Flow & Debit Timing

CashTon implements an **upfront request-time wallet debit model** with **compensating refund credits** on cancellation/settlement failure:

1. **Cashback Confirmed (`creditCashbackToWallet`, `wallet.service.ts:154-290`):**
   - Acquires `FOR UPDATE` on `Wallet` -> auto-offsets oldest `OPEN` `CashbackDebt` rows (`offsetDebtsWithCashback`) -> credits remainder to `Wallet.heldBalance` and `Wallet.balance` (`WalletTransaction` `CREDIT / CASHBACK`).
2. **Hold Released (`processEligibleHoldReleases`, `hold-back.service.ts:22-132`):**
   - Moves matured `heldAmount` from `Wallet.heldBalance` to `Wallet.availableBalance` (`WalletTransaction` `ADJUSTMENT / HOLD_RELEASED`), `Wallet.balance` unchanged.
3. **Withdrawal Requested (`createWithdrawalRequest`, `payout.service.ts:435-640`):**
   - Acquires `FOR UPDATE` on `Wallet` -> rejects if `debtBalance > 0` or `availableBalance < amount` -> calls `debitWallet()` decrementing `Wallet.availableBalance` and `Wallet.balance` immediately (`WalletTransaction` `DEBIT / PAYOUT`, linked via `payoutId`).
4. **Settlement Confirmed (`confirmPayout`, `payout.service.ts:1014-1082`):**
   - Transitions `APPROVED -> CONFIRMED` with mandatory unique `utr`. No secondary debit occurs (avoiding double-debit).
5. **Rejection / Settlement Failure (`rejectPayout` / `failPayout`, `payout.service.ts:1149-1265`):**
   - Calls `restoreWalletForPayoutReversal()` (`wallet.service.ts:381-437`), acquiring `Wallet FOR UPDATE`, verifying zero prior `PAYOUT_REFUND` for that `payoutId`, and atomically crediting back `availableBalance` and `balance` (`CREDIT / PAYOUT_REFUND`).

### Ledger Invariant Verification
Under single-workflow execution, the core accounting invariant holds:
$$\text{Wallet.availableBalance} + \text{Wallet.heldBalance} = \sum \text{CREDITS} - \sum \text{DEBITS/REVERSALS}$$
*Exceptions & defects impacting financial reporting or concurrent edge cases are documented below.*

---

## 2. Detailed Financial Integrity Findings

### [AUD-01] `getWalletSummary()` Omits `CONFIRMED` Payouts from `totalPaidOut`
- **File & Lines:** `src/modules/wallet/wallet.service.ts:87-94,119-121,135`
- **Severity:** **P0 (Critical)** | **Category:** Confirmed implementation defect
- **What it does:** Computes `paidPayoutAgg` via:
  ```ts
  prisma.payout.aggregate({
    where: { userId, status: "PAID" },
    _sum: { amount: true },
  })
  ```
- **What could go wrong:** In the bank-transfer-only workflow (`Step 2`), payouts settle into terminal status **`CONFIRMED`** (`confirmPayout` at `payout.service.ts:1053`), NOT `"PAID"`. Consequently, every settled bank transfer is completely omitted from `GET /api/wallet` and `GET /api/wallet/summary` `totalPaidOut`!
- **Verified Reproduction (`PROBE_1_WALLET_SUMMARY`):** A user starting with `₹1000.00` available balance had a `₹400.00` payout fully confirmed (`status = CONFIRMED`, `availableBalance = "600.00"`), and `getWalletSummary()` reported `totalPaidOut: "0.00"`!
- **Exploitation / failure scenario:** Users whose bank payouts succeeded see `"0.00"` total paid out despite their wallet balance dropping by `₹400+`, causing panic support tickets, perceived missing money, and reconciliation mismatches across dashboards and frontend balance displays.
- **Recommended remediation:** Change line 91 to `status: { in: ["PAID", "CONFIRMED"] }`, and audit all analytics/reporting queries across the codebase for stale `"PAID"`-only filters.
- **Verification test required:** After confirming a `₹400.00` bank payout (`status = CONFIRMED`), assert `GET /api/wallet/summary` returns `totalPaidOut === "400.00"` and `availableBalance === "600.00"`.

---

### [AUD-11] Potential Lock-Ordering Inversion (`ABBA` Deadlock Risk) & Stale Cashback Read Between Hold-Release and Cashback Reversal
- **File & Lines:**
  - `src/modules/wallet/hold-back.service.ts:47-87` (`processEligibleHoldReleases`)
  - `src/modules/wallet/debt.service.ts:442-511` (`executeMultiStageReversal`)
- **Severity:** **P1 (High)** | **Category:** Potential vulnerability requiring further testing
- **What it does:**
  - `processEligibleHoldReleases()` locks **`Cashback` (`FOR UPDATE`, line 47)**, then updates **`Wallet` (`line 72`)** without locking `Wallet` first, then updates `Cashback` (`line 81`).
  - Conversely, `executeMultiStageReversal()` reads `Cashback` **without any row lock (`line 442`)**, then locks **`Wallet` (`FOR UPDATE`, line 456)**, updates **`Wallet` (`line 501`)**, and updates `Cashback` (`line 508`).
- **What could go wrong:**
  1. **Lock-ordering inversion (`ABBA` deadlock):** If hold-release cron runs concurrently with an affiliate cashback reversal webhook for the same user/cashback, Transaction A holds `Cashback` row lock and waits for `Wallet` update lock, while Transaction B holds `Wallet` `FOR UPDATE` lock and waits to update `Cashback`. Postgres aborts one transaction with deadlock (`40P01`).
  2. **Stale `cashback.heldAmount` read (`debt.service.ts:442,499`):** Because `executeMultiStageReversal()` fetches `cashback` *before* acquiring `Wallet FOR UPDATE` (and never locks `Cashback FOR UPDATE` before `Wallet`), if `hold-back.service.ts` releases `heldAmount` -> `availableBalance` right before reversal executes `min(remaining, cashback.heldAmount, lockedWallet.heldBalance)`, `executeMultiStageReversal()` still sees old `cashback.heldAmount > 0` while `lockedWallet.heldBalance == 0`, causing `fromHeld = 0` and jumping to `Stage 2` — OR worse, if another held cashback existed in `Wallet.heldBalance`, `fromHeld` drains another cashback's `heldBalance` and then `tx.cashback.update({ data: { heldAmount: { decrement: fromHeld } } })` pushes `cashback.heldAmount` negative!
- **Exploitation / failure scenario:** Concurrent execution of `/api/cron/hold-release` and an incoming reversal callback/reconciliation for a user holding multiple confirmed cashbacks produces either a `40P01` deadlock failure or a corrupted negative `Cashback.heldAmount`!
- **Recommended remediation:** Standardize **strict canonical lock order** across ALL multi-model wallet transactions: **always acquire `SELECT id FROM "Wallet" WHERE id = $1 FOR UPDATE` FIRST**, then lock `"Cashback"` (`SELECT id FROM "Cashback" WHERE id = $1 FOR UPDATE`), and re-fetch both records *after* locks are acquired.
- **Verification test required:** Run a concurrent `Promise.allSettled` race test firing `processEligibleHoldReleases()` and `executeMultiStageReversal()` on the same cashback (both with 1 cashback and 2 simultaneous held cashbacks), asserting 0 deadlocks (`40P01`), 0 negative balances/heldAmounts, and exact wallet-to-ledger invariant preservation.

---

### [AUD-20] Numeric Precision Risks (`string -> Number` Conversion in Zod & Float Checks)
- **File & Lines:** `src/lib/validations/payout.schema.ts:183`, `src/modules/conversions/conversion.service.ts:83`, `src/modules/cashback/cashback.service.ts:170`
- **Severity:** **P2 (Medium)** | **Category:** Architectural improvement
- **What it does:** All database monetary columns correctly use `Decimal(10, 2)` and services use `Prisma.Decimal`. However:
  1. `withdrawalRequestSchema` parses `amount` strings cleanly, then transforms `"string"` -> JS `number` (`Number(val.trim())` at line 183) before handing it to `new Prisma.Decimal(params.input.amount)`. While INR payouts capped at `₹1,000,000.00` fit safely in IEEE-754 53-bit significands, any future limit increase or integer-paise extension risks precision drift.
  2. `conversion.service.ts:83` and `cashback.service.ts:170` check `Number(debtCreated) > 0` rather than `new Prisma.Decimal(debtCreated).greaterThan(0)`.
- **Recommended remediation:** Keep `withdrawalRequestSchema` outputting trimmed decimal string (or `Decimal`), and replace `Number(...) > 0` comparisons with `Decimal.greaterThan(0)`.

---

## 3. Database Schema, Constraints, Indexes & Supabase RLS Audit

### 3.1 Constraints & Foreign Keys Review
| Object | Constraint / Index | Status | Audit Note |
| :--- | :--- | :---: | :--- |
| `Payout` | `Payout_maker_checker_distinct` (`CHECK`) | Verified | Intentionally enforces 2-actor Maker-Checker (`approvedByAdminId <> confirmedByAdminId`) at DB level (`20261201170100:67-68`) with no `SUPER_ADMIN` exemption; single admin is intentionally allowed to both verify and approve before Finance Checker confirmation. |
| `Payout` | `Payout_confirmed_requires_utr` (`CHECK`) | Verified | Blocks `CONFIRMED` with null/blank `utr` (`20261201170100:71-72`). Does not prevent `'N/A'` via legacy `/complete`. |
| `Payout` | `Payout_utr_key` (`UNIQUE`) | Verified | Prevents same UTR confirming two payouts. NULLs remain non-conflicting in Postgres. |
| `Payout` / `PayoutDetails` | Admin FKs `ON DELETE RESTRICT` | Verified | Preserves financial audit trails; admin accounts cannot be hard-deleted if referenced. |
| `PayoutExportLog` | `PayoutExportLog_rowCount_positive`, `_totalAmount_positive` | Verified | Prevents empty/negative export log rows. |
| `PayoutExportLog` | RLS + `deny_all_postgrest_roles` (`RESTRICTIVE`) | Verified | Matches standing `AGENTS.md` rule (`20261201170100:100-115`). |
| `NotificationLog` | Partial unique index `(userId/ADMIN, type, referenceId) WHERE status='SENT'` | Verified | Preserved across Step 2; note live prod catalog still awaits verification at Step 3. |

### 3.2 Missing DB-Level Financial & Anti-Abuse Invariants
1. **Negative Balance Guard (`CHECK` constraints missing on `Wallet` & `Cashback.heldAmount`):** Application logic checks balances under `FOR UPDATE`, but DB `Wallet` columns (`balance`, `availableBalance`, `heldBalance`, `debtBalance`) and `Cashback.heldAmount` currently lack `CHECK (>= 0)` DB-level safety nets (`prisma/schema.prisma:274-291`). Adding `CHECK ("availableBalance" >= 0 AND "heldBalance" >= 0 AND "debtBalance" >= 0)` provides DB-enforced defense-in-depth against future code regressions.
2. **Missing Unique Blind-Index Columns on `PayoutDetails` (`AUD-08`):** Add `panHash` and `bankAccountIfscHash` indexes/constraints to prevent multi-account withdrawal laundering to identical bank/PAN credentials.
3. **Decimal(10, 2) Ceiling Note:** `Decimal(10, 2)` caps single balances/amounts at `99,999,999.99`. Fine for INR platform launch, though large cumulative campaign budgets (`Campaign.maxCampaignBudget`) should be monitored.
