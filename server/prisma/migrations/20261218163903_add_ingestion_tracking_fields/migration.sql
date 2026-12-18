-- CreateEnum
CREATE TYPE "SourceHealthStatus" AS ENUM ('UNKNOWN', 'HEALTHY', 'DEGRADED', 'FAILING');

-- AlterEnum
ALTER TYPE "JobHistoryAction" ADD VALUE 'MARKED_POSSIBLY_CLOSED';

-- AlterEnum
ALTER TYPE "JobStatus" ADD VALUE 'POSSIBLY_CLOSED';

-- AlterTable
ALTER TABLE "FetchRun" ADD COLUMN     "durationMs" INTEGER,
ADD COLUMN     "itemsMarkedClosed" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "itemsSkipped" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Job" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "contentHash" TEXT,
ADD COLUMN     "lastSeenAt" TIMESTAMP(3),
ADD COLUMN     "missingRunCount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "JobSource" ADD COLUMN     "adapterType" TEXT NOT NULL DEFAULT 'generic',
ADD COLUMN     "config" JSONB,
ADD COLUMN     "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "healthStatus" "SourceHealthStatus" NOT NULL DEFAULT 'UNKNOWN',
ADD COLUMN     "lastErrorMessage" TEXT,
ADD COLUMN     "lastSuccessAt" TIMESTAMP(3),
ADD COLUMN     "rateLimitMs" INTEGER NOT NULL DEFAULT 1000,
ADD COLUMN     "respectRobotsTxt" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "Job_canonicalUrl_idx" ON "Job"("canonicalUrl");
