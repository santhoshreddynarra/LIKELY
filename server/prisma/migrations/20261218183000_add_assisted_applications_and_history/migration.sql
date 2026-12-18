-- AlterEnum
BEGIN;
CREATE TYPE "ApplicationStatus_new" AS ENUM ('INTERESTED', 'SAVED', 'APPLIED', 'ONLINE_ASSESSMENT', 'INTERVIEW', 'SELECTED', 'REJECTED', 'WITHDRAWN');
ALTER TABLE "public"."Application" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Application" ALTER COLUMN "status" TYPE "ApplicationStatus_new" USING (
  CASE "status"::text
    WHEN 'REVIEWING' THEN 'INTERESTED'
    WHEN 'READY_TO_SUBMIT' THEN 'SAVED'
    WHEN 'SUBMITTED' THEN 'APPLIED'
    WHEN 'INTERVIEWING' THEN 'INTERVIEW'
    WHEN 'OFFERED' THEN 'SELECTED'
    ELSE "status"::text
  END::"ApplicationStatus_new"
);
ALTER TYPE "ApplicationStatus" RENAME TO "ApplicationStatus_old";
ALTER TYPE "ApplicationStatus_new" RENAME TO "ApplicationStatus";
DROP TYPE "public"."ApplicationStatus_old";
ALTER TABLE "Application" ALTER COLUMN "status" SET DEFAULT 'INTERESTED';
COMMIT;

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "allAnswersApproved" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autofillPayload" JSONB,
ADD COLUMN     "draftAnswers" JSONB,
ADD COLUMN     "extractedQuestions" JSONB,
ADD COLUMN     "portalCompatibilityNote" TEXT,
ADD COLUMN     "portalOpenedAt" TIMESTAMP(3),
ADD COLUMN     "portalSupportLevel" TEXT NOT NULL DEFAULT 'MANUAL_ASSISTED',
ADD COLUMN     "recommendedResumeId" TEXT,
ADD COLUMN     "statusUpdatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ALTER COLUMN "status" SET DEFAULT 'INTERESTED';

-- CreateTable
CREATE TABLE "ApplicationHistory" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "previousStatus" "ApplicationStatus",
    "nextStatus" "ApplicationStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "note" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ApplicationHistory_applicationId_createdAt_idx" ON "ApplicationHistory"("applicationId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "ApplicationHistory_userId_createdAt_idx" ON "ApplicationHistory"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Application_userId_updatedAt_idx" ON "Application"("userId", "updatedAt" DESC);

-- AddForeignKey
ALTER TABLE "ApplicationHistory" ADD CONSTRAINT "ApplicationHistory_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApplicationHistory" ADD CONSTRAINT "ApplicationHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
