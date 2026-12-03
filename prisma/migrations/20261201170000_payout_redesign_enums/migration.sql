-- ==============================================================================
-- Migration A: Payout Redesign Additive Enums
-- Safe sequential step prior to referencing new enum values in defaults/CHECKs.
-- ==============================================================================

ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'FINANCE';

ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'PENDING_VERIFICATION';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'UNDER_VERIFICATION';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'VERIFIED';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'APPROVED';
ALTER TYPE "PayoutStatus" ADD VALUE IF NOT EXISTS 'CONFIRMED';

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'ADMIN_ALERT_PAYOUT_SLA_BREACH';

DO $$ BEGIN
    CREATE TYPE "PayoutRejectionReason" AS ENUM (
        'INVALID_IFSC',
        'NAME_MISMATCH',
        'ACCOUNT_NOT_FOUND',
        'PAN_INVALID',
        'PAN_NAME_MISMATCH',
        'DUPLICATE_ACCOUNT',
        'SUSPICIOUS_ACTIVITY',
        'BANK_TRANSFER_REJECTED',
        'COOLDOWN_ACTIVE',
        'OTHER'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;
