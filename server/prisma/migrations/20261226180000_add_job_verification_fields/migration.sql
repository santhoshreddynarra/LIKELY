-- Add non-destructive verification tracking fields to Job
ALTER TABLE "Job"
  ADD COLUMN "lastVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "verificationStatus" TEXT NOT NULL DEFAULT 'INDEXED';
