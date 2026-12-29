-- CreateTable
CREATE TABLE IF NOT EXISTS "DriveFileRecord" (
    "id" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileCategory" TEXT NOT NULL,
    "mimeType" TEXT,
    "fileSize" INTEGER NOT NULL,
    "classId" TEXT,
    "classCode" TEXT,
    "uploadedById" TEXT,
    "uploadedByName" TEXT,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "storageProvider" TEXT NOT NULL DEFAULT 'GOOGLE_DRIVE',
    "driveFileId" TEXT NOT NULL,
    "driveFolderId" TEXT,
    "driveFolderPath" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "partition" TEXT NOT NULL,
    "ownerScope" TEXT,
    "contentSha256" TEXT,
    "processingStatus" TEXT NOT NULL DEFAULT 'READY',
    "processingError" TEXT,
    "entityType" TEXT,
    "entityId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveFileRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriveFileRecord_driveFileId_key" ON "DriveFileRecord"("driveFileId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "DriveFileRecord_storageKey_key" ON "DriveFileRecord"("storageKey");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveFileRecord_classId_fileCategory_idx" ON "DriveFileRecord"("classId", "fileCategory");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveFileRecord_uploadedById_uploadedAt_idx" ON "DriveFileRecord"("uploadedById", "uploadedAt");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveFileRecord_entityType_entityId_idx" ON "DriveFileRecord"("entityType", "entityId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveFileRecord_contentSha256_uploadedById_fileCategory_idx" ON "DriveFileRecord"("contentSha256", "uploadedById", "fileCategory");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "DriveFileRecord_partition_ownerScope_idx" ON "DriveFileRecord"("partition", "ownerScope");

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'DriveFileRecord_classId_fkey'
    ) THEN
        ALTER TABLE "DriveFileRecord"
        ADD CONSTRAINT "DriveFileRecord_classId_fkey"
        FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'DriveFileRecord_uploadedById_fkey'
    ) THEN
        ALTER TABLE "DriveFileRecord"
        ADD CONSTRAINT "DriveFileRecord_uploadedById_fkey"
        FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- Enable Row Level Security (PostgREST defense-in-depth; Prisma connects as owner role)
ALTER TABLE "DriveFileRecord" ENABLE ROW LEVEL SECURITY;
