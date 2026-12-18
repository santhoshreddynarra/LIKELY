-- CreateIndex
CREATE INDEX "Job_status_postedAt_idx" ON "Job"("status", "postedAt" DESC);

-- CreateIndex
CREATE INDEX "Job_status_location_idx" ON "Job"("status", "location");

-- CreateIndex
CREATE INDEX "Job_status_stipendMin_idx" ON "Job"("status", "stipendMin");

-- CreateIndex
CREATE INDEX "Job_eligibleGradYears_idx" ON "Job" USING GIN ("eligibleGradYears");

-- CreateIndex
CREATE INDEX "Job_eligibleBranches_idx" ON "Job" USING GIN ("eligibleBranches");

-- CreateIndex
CREATE INDEX "Job_eligibleDegrees_idx" ON "Job" USING GIN ("eligibleDegrees");

-- CreateIndex
CREATE INDEX "SavedJob_userId_createdAt_idx" ON "SavedJob"("userId", "createdAt" DESC);
