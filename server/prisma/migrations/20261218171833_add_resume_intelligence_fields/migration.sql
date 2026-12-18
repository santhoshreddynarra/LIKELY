/*
  Warnings:

  - Added the required column `storageKey` to the `Resume` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "ResumeParseStatus" AS ENUM ('PENDING', 'COMPLETED', 'NEEDS_REVIEW', 'SCANNED_PDF', 'FAILED');

-- AlterTable
ALTER TABLE "Resume" ADD COLUMN     "isReviewed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "parseError" TEXT,
ADD COLUMN     "parseStatus" "ResumeParseStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "parsedAt" TIMESTAMP(3),
ADD COLUMN     "parsedData" JSONB,
ADD COLUMN     "reviewedData" JSONB,
ADD COLUMN     "storageKey" TEXT NOT NULL,
ADD COLUMN     "storageProvider" TEXT NOT NULL DEFAULT 'local';

-- CreateIndex
CREATE INDEX "Resume_userId_createdAt_idx" ON "Resume"("userId", "createdAt" DESC);
