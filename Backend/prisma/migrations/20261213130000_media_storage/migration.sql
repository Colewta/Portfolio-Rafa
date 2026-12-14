-- AlterTable
ALTER TABLE "ProjectImage" ADD COLUMN "originalFormat" TEXT;
ALTER TABLE "ProjectImage" ADD COLUMN "originalSizeBytes" INTEGER;
ALTER TABLE "ProjectImage" ADD COLUMN "originalStorageKey" TEXT;
ALTER TABLE "ProjectImage" ADD COLUMN "processingProfile" TEXT;

-- CreateTable
CREATE TABLE "ProjectImageVariant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "imageId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    CONSTRAINT "ProjectImageVariant_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "ProjectImage" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MediaDeletion" (
    "storageKey" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE UNIQUE INDEX "ProjectImageVariant_storageKey_key" ON "ProjectImageVariant"("storageKey");
CREATE UNIQUE INDEX "ProjectImageVariant_imageId_kind_format_key" ON "ProjectImageVariant"("imageId", "kind", "format");
CREATE UNIQUE INDEX "ProjectImage_originalStorageKey_key" ON "ProjectImage"("originalStorageKey");
