-- AlterTable
ALTER TABLE "User" ADD COLUMN "privacyPolicyVersion" TEXT,
ADD COLUMN "privacyConsentAt" TIMESTAMP(3),
ADD COLUMN "termsAcceptedAt" TIMESTAMP(3),
ADD COLUMN "aiProcessingConsent" BOOLEAN NOT NULL DEFAULT true;
