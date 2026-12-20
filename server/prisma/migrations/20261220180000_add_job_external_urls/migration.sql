-- AlterTable
ALTER TABLE "Job" ALTER COLUMN "applyUrl" SET DEFAULT '',
ADD COLUMN "applicationUrl" TEXT,
ADD COLUMN "sourceUrl" TEXT,
ADD COLUMN "sourcePlatform" TEXT;
