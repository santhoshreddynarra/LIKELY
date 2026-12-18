-- AlterTable
ALTER TABLE "StudentProfile" ALTER COLUMN "collegeName" DROP NOT NULL,
ALTER COLUMN "degree" DROP NOT NULL,
ALTER COLUMN "branch" DROP NOT NULL,
ALTER COLUMN "graduationYear" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "onboardingCompleted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "onboardingCompletedAt" TIMESTAMP(3),
ADD COLUMN     "onboardingStep" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "UserPreference" ADD COLUMN     "preferredRoles" TEXT[] DEFAULT ARRAY[]::TEXT[];
