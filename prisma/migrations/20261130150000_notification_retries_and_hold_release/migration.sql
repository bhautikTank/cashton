-- Additive, non-destructive migration for Phase 9 completion:
-- 1. Add CASHBACK_HOLD_RELEASED notification type
-- 2. Add PROCESSING and PERMANENT_FAILURE notification statuses
-- 3. Extend NotificationLog with retry/claim metadata and non-secret template payload
--
-- Note: NotificationLog already has ENABLE ROW LEVEL SECURITY, zero anon/authenticated
-- grants, and the RESTRICTIVE deny_all_postgrest_roles policy from migration
-- 20261130110000_add_notification_log. No new public table is created.

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'CASHBACK_HOLD_RELEASED';

-- AlterEnum
ALTER TYPE "NotificationStatus" ADD VALUE 'PROCESSING';
ALTER TYPE "NotificationStatus" ADD VALUE 'PERMANENT_FAILURE';

-- AlterTable
ALTER TABLE "NotificationLog"
  ADD COLUMN "payload" JSONB,
  ADD COLUMN "attemptCount" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "lastAttemptAt" TIMESTAMP(3),
  ADD COLUMN "nextRetryAt" TIMESTAMP(3),
  ADD COLUMN "claimedAt" TIMESTAMP(3),
  ADD COLUMN "claimedBy" TEXT,
  ADD COLUMN "errorCode" TEXT;

-- CreateIndex
CREATE INDEX "NotificationLog_status_nextRetryAt_claimedAt_idx"
  ON "NotificationLog"("status", "nextRetryAt", "claimedAt");
