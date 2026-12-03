-- ==============================================================================
-- Migration: Blind Indexes for PAN & Bank Account + Encryption Key Versioning
-- Scope: Remediates AUD-08 (cross-account PAN/bank uniqueness) and
--        AUD-09 (key-version prefixing + rotation tracking).
-- No new public tables created; PayoutDetails RLS + deny_all_postgrest_roles
-- policy from 20261125120000_lock_down_public_postgrest_rls stays enforced.
-- ==============================================================================

-- 1. Add HMAC blind-index columns and row key-version audit/index tracker
ALTER TABLE "PayoutDetails"
    ADD COLUMN IF NOT EXISTS "bankAccountHash" TEXT,
    ADD COLUMN IF NOT EXISTS "panHash" TEXT,
    ADD COLUMN IF NOT EXISTS "encryptionKeyVersion" TEXT NOT NULL DEFAULT 'v1';

-- 2. Enforce cross-user uniqueness (Postgres allows multiple NULLs for legacy/UPI rows)
CREATE UNIQUE INDEX IF NOT EXISTS "PayoutDetails_bankAccountHash_key"
    ON "PayoutDetails"("bankAccountHash");

CREATE UNIQUE INDEX IF NOT EXISTS "PayoutDetails_panHash_key"
    ON "PayoutDetails"("panHash");

CREATE INDEX IF NOT EXISTS "PayoutDetails_encryptionKeyVersion_idx"
    ON "PayoutDetails"("encryptionKeyVersion");

-- 3. Idempotent backfill: attach explicit 'v1:' version marker to any existing
--    unprefixed 3-part AES-256-GCM hex ciphertexts (iv16:tag16:cipher)
UPDATE "PayoutDetails"
SET "encryptedAccountNumber" = 'v1:' || "encryptedAccountNumber"
WHERE "encryptedAccountNumber" IS NOT NULL
  AND "encryptedAccountNumber" ~ '^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}:([0-9a-fA-F]{2})+$';

UPDATE "PayoutDetails"
SET "encryptedPan" = 'v1:' || "encryptedPan"
WHERE "encryptedPan" IS NOT NULL
  AND "encryptedPan" ~ '^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}:([0-9a-fA-F]{2})+$';

UPDATE "PayoutDetails"
SET "upiId" = 'v1:' || "upiId"
WHERE "upiId" IS NOT NULL
  AND "upiId" ~ '^[0-9a-fA-F]{32}:[0-9a-fA-F]{32}:([0-9a-fA-F]{2})+$';
