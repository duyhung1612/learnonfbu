-- CreateTable
CREATE TABLE "CredentialCopyTicket" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT,
    "username" TEXT NOT NULL,
    "encryptedPass" TEXT,
    "passwordLabel" TEXT NOT NULL DEFAULT 'Mật khẩu tạm',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CredentialCopyTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CredentialCopyTicket_tokenHash_key" ON "CredentialCopyTicket"("tokenHash");

-- CreateIndex
CREATE INDEX "CredentialCopyTicket_expiresAt_idx" ON "CredentialCopyTicket"("expiresAt");

-- CreateIndex
CREATE INDEX "CredentialCopyTicket_userId_idx" ON "CredentialCopyTicket"("userId");

-- CreateIndex
CREATE INDEX "UserNotification_userId_createdAt_idx" ON "UserNotification"("userId", "createdAt");
