-- CreateIndex
CREATE UNIQUE INDEX "ProjectImage_single_cover_key" ON "ProjectImage"("projectId") WHERE "isCover" = true;
