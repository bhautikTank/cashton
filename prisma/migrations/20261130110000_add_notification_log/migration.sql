-- Migration: Add NotificationLog audit & idempotency table for Phase 9 transactional email & admin alerts
-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM (
  'WELCOME',
  'CASHBACK_CONFIRMED',
  'CASHBACK_REJECTED',
  'CASHBACK_REVERSED',
  'DEBT_CREATED',
  'DEBT_RESOLVED',
  'WITHDRAWAL_REQUESTED',
  'WITHDRAWAL_APPROVED',
  'WITHDRAWAL_REJECTED',
  'WITHDRAWAL_COMPLETED',
  'WITHDRAWAL_FAILED',
  'ADMIN_ALERT_LARGE_WITHDRAWAL',
  'ADMIN_ALERT_DEBT_CREATED',
  'ADMIN_ALERT_UNMATCHED_CONVERSION',
  'ADMIN_ALERT_NEEDS_CAMPAIGN_RULE',
  'ADMIN_ALERT_TEST'
);

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('SENT', 'FAILED');

-- CreateTable
CREATE TABLE "NotificationLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "type" "NotificationType" NOT NULL,
    "referenceId" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "NotificationStatus" NOT NULL,
    "providerMessageId" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotificationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NotificationLog_userId_type_referenceId_status_idx" ON "NotificationLog"("userId", "type", "referenceId", "status");

-- CreateIndex
CREATE INDEX "NotificationLog_referenceId_idx" ON "NotificationLog"("referenceId");

-- CreateIndex
CREATE INDEX "NotificationLog_type_sentAt_idx" ON "NotificationLog"("type", "sentAt");

-- CreateIndex
CREATE INDEX "NotificationLog_status_idx" ON "NotificationLog"("status");

-- Partial unique index enforces at most one SENT notification per (userId/admin, type, referenceId)
-- while allowing multiple FAILED rows in the audit trail before a successful retry.
CREATE UNIQUE INDEX "NotificationLog_sent_idempotency_idx"
  ON "NotificationLog" ((COALESCE("userId", '__ADMIN__')), "type", "referenceId")
  WHERE "status" = 'SENT';

-- AddForeignKey
ALTER TABLE "NotificationLog" ADD CONSTRAINT "NotificationLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Standing RLS Lockdown (AGENTS.md Database Migration Checklist):
-- Never expose NotificationLog (recipients, subjects, operational alerts) to PostgREST anon/authenticated roles.
ALTER TABLE "public"."NotificationLog" ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname IN ('anon', 'authenticated')) THEN
    REVOKE ALL ON TABLE "public"."NotificationLog" FROM anon, authenticated;
    DROP POLICY IF EXISTS "deny_all_postgrest_roles" ON "public"."NotificationLog";
    CREATE POLICY "deny_all_postgrest_roles"
      ON "public"."NotificationLog"
      AS RESTRICTIVE
      FOR ALL
      TO anon, authenticated
      USING (false)
      WITH CHECK (false);
  END IF;
END $$;
