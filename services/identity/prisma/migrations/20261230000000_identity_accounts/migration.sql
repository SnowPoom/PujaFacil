-- CreateEnum
CREATE TYPE "Role" AS ENUM ('COMPRADOR', 'VENDEDOR', 'VERIFICADOR', 'ADMIN_SUBASTAS', 'AUDITOR');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('PENDIENTE', 'ACTIVA', 'SUSPENDIDA', 'CERRADA');

-- CreateEnum
CREATE TYPE "FileStatus" AS ENUM ('CUARENTENA', 'DISPONIBLE', 'APROBADO', 'COMPROMETIDO', 'RECHAZADO');

-- CreateEnum
CREATE TYPE "AccountReviewOutcome" AS ENUM ('APROBADA', 'RECHAZADA');

-- CreateEnum
CREATE TYPE "BidSigningKeyStatus" AS ENUM ('ACTIVA', 'REVOCADA');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'PENDIENTE',
    "emailLookup" VARCHAR(64) NOT NULL,
    "emailEncrypted" TEXT NOT NULL,
    "emailVerifiedAt" TIMESTAMPTZ(3),
    "nameEncrypted" TEXT NOT NULL,
    "cedulaEncrypted" TEXT NOT NULL,
    "phoneEncrypted" TEXT,
    "addressEncrypted" TEXT,
    "passwordHash" TEXT,
    "authVersion" INTEGER NOT NULL DEFAULT 0,
    "termsVersion" VARCHAR(32) NOT NULL,
    "termsAcceptedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserRole" (
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,

    CONSTRAINT "UserRole_pkey" PRIMARY KEY ("userId","role")
);

-- CreateTable
CREATE TABLE "IdentityDocument" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "storageKey" UUID NOT NULL,
    "status" "FileStatus" NOT NULL DEFAULT 'CUARENTENA',
    "hash" VARCHAR(64) NOT NULL,
    "mimeType" VARCHAR(32) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdentityDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountReview" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "documentVersion" INTEGER NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "outcome" "AccountReviewOutcome" NOT NULL,
    "reason" VARCHAR(60) NOT NULL,
    "reviewedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "revokedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordReset" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" VARCHAR(128) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),

    CONSTRAINT "EmailVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FederatedIdentity" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "issuer" VARCHAR(512) NOT NULL,
    "subject" VARCHAR(255) NOT NULL,

    CONSTRAINT "FederatedIdentity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MfaCredential" (
    "userId" TEXT NOT NULL,
    "encryptedSecret" TEXT NOT NULL,
    "enabledAt" TIMESTAMPTZ(3),
    "lastUsedStep" BIGINT,

    CONSTRAINT "MfaCredential_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "LoginAttempt" (
    "emailLookup" VARCHAR(64) NOT NULL,
    "userId" TEXT,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "firstFailureAt" TIMESTAMPTZ(3),
    "blockedUntil" TIMESTAMPTZ(3),

    CONSTRAINT "LoginAttempt_pkey" PRIMARY KEY ("emailLookup")
);

-- CreateTable
CREATE TABLE "AuctionAlias" (
    "auctionId" VARCHAR(64) NOT NULL,
    "userId" TEXT NOT NULL,
    "alias" VARCHAR(60) NOT NULL,

    CONSTRAINT "AuctionAlias_pkey" PRIMARY KEY ("auctionId","userId")
);

-- CreateTable
CREATE TABLE "RevealGrant" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "auctionId" VARCHAR(64) NOT NULL,
    "reasonCode" VARCHAR(60) NOT NULL,
    "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "closedAt" TIMESTAMPTZ(3),

    CONSTRAINT "RevealGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BidSigningKey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "publicKey" JSONB NOT NULL,
    "status" "BidSigningKeyStatus" NOT NULL DEFAULT 'ACTIVA',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMPTZ(3),

    CONSTRAINT "BidSigningKey_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_emailLookup_key" ON "User"("emailLookup");

-- CreateIndex
CREATE INDEX "User_status_createdAt_id_idx" ON "User"("status", "createdAt", "id");

-- CreateIndex
CREATE INDEX "UserRole_role_userId_idx" ON "UserRole"("role", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "IdentityDocument_storageKey_key" ON "IdentityDocument"("storageKey");

-- CreateIndex
CREATE INDEX "IdentityDocument_status_createdAt_idx" ON "IdentityDocument"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdentityDocument_userId_version_key" ON "IdentityDocument"("userId", "version");

-- CreateIndex
CREATE INDEX "AccountReview_reviewerId_reviewedAt_idx" ON "AccountReview"("reviewerId", "reviewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccountReview_userId_documentVersion_key" ON "AccountReview"("userId", "documentVersion");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshSession_tokenHash_key" ON "RefreshSession"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshSession_userId_revokedAt_expiresAt_idx" ON "RefreshSession"("userId", "revokedAt", "expiresAt");

-- CreateIndex
CREATE INDEX "RefreshSession_expiresAt_idx" ON "RefreshSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordReset_userId_expiresAt_idx" ON "PasswordReset"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "PasswordReset_expiresAt_idx" ON "PasswordReset"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailVerification_tokenHash_key" ON "EmailVerification"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailVerification_userId_expiresAt_idx" ON "EmailVerification"("userId", "expiresAt");

-- CreateIndex
CREATE INDEX "EmailVerification_expiresAt_idx" ON "EmailVerification"("expiresAt");

-- CreateIndex
CREATE INDEX "FederatedIdentity_userId_idx" ON "FederatedIdentity"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "FederatedIdentity_issuer_subject_key" ON "FederatedIdentity"("issuer", "subject");

-- CreateIndex
CREATE INDEX "LoginAttempt_userId_idx" ON "LoginAttempt"("userId");

-- CreateIndex
CREATE INDEX "LoginAttempt_blockedUntil_idx" ON "LoginAttempt"("blockedUntil");

-- CreateIndex
CREATE INDEX "AuctionAlias_userId_idx" ON "AuctionAlias"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AuctionAlias_auctionId_alias_key" ON "AuctionAlias"("auctionId", "alias");

-- CreateIndex
CREATE INDEX "RevealGrant_adminId_expiresAt_idx" ON "RevealGrant"("adminId", "expiresAt");

-- CreateIndex
CREATE INDEX "RevealGrant_userId_idx" ON "RevealGrant"("userId");

-- CreateIndex
CREATE INDEX "BidSigningKey_userId_status_idx" ON "BidSigningKey"("userId", "status");

-- AddForeignKey
ALTER TABLE "UserRole" ADD CONSTRAINT "UserRole_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdentityDocument" ADD CONSTRAINT "IdentityDocument_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountReview" ADD CONSTRAINT "AccountReview_userId_documentVersion_fkey" FOREIGN KEY ("userId", "documentVersion") REFERENCES "IdentityDocument"("userId", "version") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountReview" ADD CONSTRAINT "AccountReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshSession" ADD CONSTRAINT "RefreshSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailVerification" ADD CONSTRAINT "EmailVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FederatedIdentity" ADD CONSTRAINT "FederatedIdentity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MfaCredential" ADD CONSTRAINT "MfaCredential_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoginAttempt" ADD CONSTRAINT "LoginAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuctionAlias" ADD CONSTRAINT "AuctionAlias_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevealGrant" ADD CONSTRAINT "RevealGrant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RevealGrant" ADD CONSTRAINT "RevealGrant_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidSigningKey" ADD CONSTRAINT "BidSigningKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
