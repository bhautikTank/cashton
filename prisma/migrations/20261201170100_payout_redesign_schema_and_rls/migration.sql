-- ==============================================================================
-- Migration B: Bank-Transfer-Only Payout Redesign, Maker-Checker, PAN, Export Log & RLS
-- Note: PayoutDetails.verifiedByAdminId uses ON DELETE RESTRICT (matching all Payout admin FKs).
-- ==============================================================================

-- 1. Extend PayoutDetails (additive PAN, verification audit, structured rejection, cooldown timestamp)
ALTER TABLE "PayoutDetails"
    ALTER COLUMN "payoutMethod" SET DEFAULT 'BANK',
    ADD COLUMN IF NOT EXISTS "encryptedPan" TEXT,
    ADD COLUMN IF NOT EXISTS "panLast4" TEXT,
    ADD COLUMN IF NOT EXISTS "rejectionReasonCode" "PayoutRejectionReason",
    ADD COLUMN IF NOT EXISTS "rejectionReasonDetails" TEXT,
    ADD COLUMN IF NOT EXISTS "verifiedByAdminId" TEXT,
    ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "bankDetailsUpdatedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "PayoutDetails_status_idx" ON "PayoutDetails"("status");
CREATE INDEX IF NOT EXISTS "PayoutDetails_verifiedByAdminId_idx" ON "PayoutDetails"("verifiedByAdminId");

ALTER TABLE "PayoutDetails" DROP CONSTRAINT IF EXISTS "PayoutDetails_verifiedByAdminId_fkey";
ALTER TABLE "PayoutDetails" ADD CONSTRAINT "PayoutDetails_verifiedByAdminId_fkey"
    FOREIGN KEY ("verifiedByAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 2. Extend Payout (defaults, PAN snapshot, UTR, maker-checker, export tracking)
ALTER TABLE "Payout"
    ALTER COLUMN "status" SET DEFAULT 'PENDING_VERIFICATION',
    ALTER COLUMN "payoutMethod" SET DEFAULT 'BANK',
    ADD COLUMN IF NOT EXISTS "panLast4" TEXT,
    ADD COLUMN IF NOT EXISTS "utr" TEXT,
    ADD COLUMN IF NOT EXISTS "rejectionReasonCode" "PayoutRejectionReason",
    ADD COLUMN IF NOT EXISTS "verifiedByAdminId" TEXT,
    ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "approvedByAdminId" TEXT,
    ADD COLUMN IF NOT EXISTS "approvedAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "confirmedByAdminId" TEXT,
    ADD COLUMN IF NOT EXISTS "confirmedAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "exportedAt" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "exportedByAdminId" TEXT,
    ADD COLUMN IF NOT EXISTS "exportBatchId" TEXT,
    ADD COLUMN IF NOT EXISTS "exportCount" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS "Payout_utr_key" ON "Payout"("utr");
CREATE INDEX IF NOT EXISTS "Payout_verifiedByAdminId_idx" ON "Payout"("verifiedByAdminId");
CREATE INDEX IF NOT EXISTS "Payout_approvedByAdminId_idx" ON "Payout"("approvedByAdminId");
CREATE INDEX IF NOT EXISTS "Payout_confirmedByAdminId_idx" ON "Payout"("confirmedByAdminId");
CREATE INDEX IF NOT EXISTS "Payout_exportedByAdminId_idx" ON "Payout"("exportedByAdminId");
CREATE INDEX IF NOT EXISTS "Payout_exportBatchId_idx" ON "Payout"("exportBatchId");

ALTER TABLE "Payout" DROP CONSTRAINT IF EXISTS "Payout_verifiedByAdminId_fkey";
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_verifiedByAdminId_fkey"
    FOREIGN KEY ("verifiedByAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payout" DROP CONSTRAINT IF EXISTS "Payout_approvedByAdminId_fkey";
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_approvedByAdminId_fkey"
    FOREIGN KEY ("approvedByAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payout" DROP CONSTRAINT IF EXISTS "Payout_confirmedByAdminId_fkey";
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_confirmedByAdminId_fkey"
    FOREIGN KEY ("confirmedByAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Payout" DROP CONSTRAINT IF EXISTS "Payout_exportedByAdminId_fkey";
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_exportedByAdminId_fkey"
    FOREIGN KEY ("exportedByAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Enforce DB-level 2-Actor Maker-Checker (intentional design: a single admin may verify and approve
-- the same payout, while approvedByAdminId <> confirmedByAdminId is strictly enforced for ALL roles
-- including SUPER_ADMIN) & Mandatory UTR on CONFIRMED
ALTER TABLE "Payout" DROP CONSTRAINT IF EXISTS "Payout_maker_checker_distinct";
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_maker_checker_distinct"
    CHECK ("approvedByAdminId" IS NULL OR "confirmedByAdminId" IS NULL OR "approvedByAdminId" <> "confirmedByAdminId");

ALTER TABLE "Payout" DROP CONSTRAINT IF EXISTS "Payout_confirmed_requires_utr";
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_confirmed_requires_utr"
    CHECK ("status" <> 'CONFIRMED' OR ("utr" IS NOT NULL AND length(btrim("utr")) > 0));

-- 3. Create PayoutExportLog Table
CREATE TABLE IF NOT EXISTS "PayoutExportLog" (
    "id" TEXT NOT NULL,
    "batchCode" TEXT NOT NULL,
    "exportedByAdminId" TEXT NOT NULL,
    "payoutIds" TEXT[] NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "totalAmount" DECIMAL(10,2) NOT NULL,
    "fileChecksum" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutExportLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PayoutExportLog_rowCount_positive" CHECK ("rowCount" > 0),
    CONSTRAINT "PayoutExportLog_totalAmount_positive" CHECK ("totalAmount" > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS "PayoutExportLog_batchCode_key" ON "PayoutExportLog"("batchCode");
CREATE INDEX IF NOT EXISTS "PayoutExportLog_exportedByAdminId_idx" ON "PayoutExportLog"("exportedByAdminId");
CREATE INDEX IF NOT EXISTS "PayoutExportLog_createdAt_idx" ON "PayoutExportLog"("createdAt");

ALTER TABLE "PayoutExportLog" DROP CONSTRAINT IF EXISTS "PayoutExportLog_exportedByAdminId_fkey";
ALTER TABLE "PayoutExportLog" ADD CONSTRAINT "PayoutExportLog_exportedByAdminId_fkey"
    FOREIGN KEY ("exportedByAdminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 4. Lock down new public table with RLS + deny-all RESTRICTIVE policy (standing requirement)
ALTER TABLE "public"."PayoutExportLog" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) THEN
        REVOKE ALL ON TABLE "public"."PayoutExportLog" FROM anon, authenticated;
        DROP POLICY IF EXISTS "deny_all_postgrest_roles" ON "public"."PayoutExportLog";
        CREATE POLICY "deny_all_postgrest_roles"
            ON "public"."PayoutExportLog"
            AS RESTRICTIVE
            FOR ALL
            TO anon, authenticated
            USING (false)
            WITH CHECK (false);
    END IF;
END $$;
