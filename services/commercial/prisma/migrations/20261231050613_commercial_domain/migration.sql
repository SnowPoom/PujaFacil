-- CreateEnum
CREATE TYPE "ArticleStatus" AS ENUM ('BORRADOR', 'PENDIENTE_REVISION', 'REQUIERE_CORRECCIONES', 'APROBADO', 'RECHAZADO', 'ASOCIADO_SUBASTA', 'ARCHIVADO');

-- CreateEnum
CREATE TYPE "FileKind" AS ENUM ('IDENTIDAD', 'FOTO', 'CERTIFICADO');

-- CreateEnum
CREATE TYPE "FileStatus" AS ENUM ('CUARENTENA', 'DISPONIBLE', 'APROBADO', 'COMPROMETIDO', 'RECHAZADO');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDIENTE', 'APROBADO', 'RECHAZADO', 'REQUIERE_CORRECCIONES');

-- CreateEnum
CREATE TYPE "AuctionStatus" AS ENUM ('BORRADOR', 'PROGRAMADA', 'ACTIVA', 'SUSPENDIDA', 'CERRADA_SIN_OFERTAS', 'ADJUDICADA', 'PENDIENTE_PAGO', 'PAGADA', 'CANCELADA', 'FINALIZADA');

-- CreateEnum
CREATE TYPE "BidOperationResult" AS ENUM ('ACEPTADA', 'RECHAZADA');

-- CreateEnum
CREATE TYPE "AwardStatus" AS ENUM ('ADJUDICADA', 'CANCELADA', 'COMPLETADA');

-- CreateEnum
CREATE TYPE "PaymentOrderStatus" AS ENUM ('PENDIENTE', 'EN_PROCESO', 'CONFIRMADO', 'FALLIDO', 'VENCIDO', 'REEMBOLSADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "PaymentOperationKind" AS ENUM ('PAGO', 'REEMBOLSO');

-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDIENTE_COORDINACION', 'ENTREGA_PROGRAMADA', 'ENTREGADO_CASA', 'ENTREGADO_COMPRADOR', 'INCIDENCIA', 'COMPLETADO');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('ABIERTA', 'RESUELTA');

-- CreateTable
CREATE TABLE "Article" (
    "id" TEXT NOT NULL,
    "ownerId" VARCHAR(64) NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "condition" VARCHAR(80) NOT NULL,
    "provenance" VARCHAR(1000) NOT NULL,
    "initialPrice" DECIMAL(12,2) NOT NULL,
    "status" "ArticleStatus" NOT NULL DEFAULT 'BORRADOR',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Article_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommercialFile" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "kind" "FileKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "hash" VARCHAR(64) NOT NULL,
    "storageKey" UUID NOT NULL,
    "mimeType" VARCHAR(32) NOT NULL,
    "status" "FileStatus" NOT NULL DEFAULT 'CUARENTENA',
    "signature" TEXT,
    "keyId" VARCHAR(64),
    "approvedAt" TIMESTAMPTZ(3),
    "approvedReviewId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommercialFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Review" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "articleVersion" INTEGER NOT NULL,
    "verifierId" VARCHAR(64) NOT NULL,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDIENTE',
    "comments" VARCHAR(2000),
    "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Auction" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "articleVersion" INTEGER NOT NULL,
    "startingPrice" DECIMAL(12,2) NOT NULL,
    "minIncrement" DECIMAL(12,2) NOT NULL,
    "opensAt" TIMESTAMPTZ(3) NOT NULL,
    "closesAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "AuctionStatus" NOT NULL DEFAULT 'BORRADOR',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" VARCHAR(64) NOT NULL,
    "winnerBidId" TEXT,
    "suspensionReason" VARCHAR(500),
    "closedAt" TIMESTAMPTZ(3),
    "paymentHours" INTEGER NOT NULL DEFAULT 48,
    "buyerFee" DECIMAL(12,2) NOT NULL,
    "sellerCommission" DECIMAL(12,2) NOT NULL,
    "deliveryTerms" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Auction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Bid" (
    "id" TEXT NOT NULL,
    "auctionId" TEXT NOT NULL,
    "buyerId" VARCHAR(64) NOT NULL,
    "alias" VARCHAR(60) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "requestId" VARCHAR(64) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sequence" INTEGER NOT NULL,

    CONSTRAINT "Bid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BidOperation" (
    "id" TEXT NOT NULL,
    "auctionId" TEXT NOT NULL,
    "buyerId" VARCHAR(64) NOT NULL,
    "requestId" VARCHAR(64) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "result" "BidOperationResult" NOT NULL,
    "reasonCode" VARCHAR(60),
    "originEvidence" JSONB NOT NULL,
    "receiptEvidence" JSONB NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BidOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Award" (
    "id" TEXT NOT NULL,
    "auctionId" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "buyerId" VARCHAR(64) NOT NULL,
    "status" "AwardStatus" NOT NULL DEFAULT 'ADJUDICADA',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Award_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentOrder" (
    "id" TEXT NOT NULL,
    "awardId" TEXT NOT NULL,
    "buyerId" VARCHAR(64) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'PENDIENTE',
    "providerRef" VARCHAR(120),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentOperation" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "requestId" VARCHAR(64) NOT NULL,
    "kind" "PaymentOperationKind" NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "providerTransactionId" VARCHAR(120),
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'USD',
    "status" "PaymentOrderStatus" NOT NULL DEFAULT 'PENDIENTE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "id" TEXT NOT NULL,
    "awardId" TEXT NOT NULL,
    "reference" VARCHAR(40) NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDIENTE_COORDINACION',
    "scheduledAt" TIMESTAMPTZ(3),
    "receivedAt" TIMESTAMPTZ(3),
    "receiptRef" VARCHAR(120),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'ABIERTA',
    "resolvedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Article_title_idx" ON "Article"("title");

-- CreateIndex
CREATE INDEX "Article_category_status_idx" ON "Article"("category", "status");

-- CreateIndex
CREATE INDEX "Article_status_createdAt_idx" ON "Article"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Article_ownerId_status_idx" ON "Article"("ownerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "CommercialFile_storageKey_key" ON "CommercialFile"("storageKey");

-- CreateIndex
CREATE INDEX "CommercialFile_articleId_kind_status_idx" ON "CommercialFile"("articleId", "kind", "status");

-- CreateIndex
CREATE INDEX "CommercialFile_approvedReviewId_idx" ON "CommercialFile"("approvedReviewId");

-- CreateIndex
CREATE INDEX "Review_verifierId_status_idx" ON "Review"("verifierId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Review_articleId_articleVersion_key" ON "Review"("articleId", "articleVersion");

-- CreateIndex
CREATE INDEX "Auction_status_closesAt_idx" ON "Auction"("status", "closesAt");

-- CreateIndex
CREATE INDEX "Auction_status_opensAt_idx" ON "Auction"("status", "opensAt");

-- CreateIndex
CREATE INDEX "Auction_articleId_idx" ON "Auction"("articleId");

-- CreateIndex
CREATE UNIQUE INDEX "Auction_winnerBidId_id_key" ON "Auction"("winnerBidId", "id");

-- CreateIndex
CREATE INDEX "Bid_buyerId_acceptedAt_idx" ON "Bid"("buyerId", "acceptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Bid_id_auctionId_key" ON "Bid"("id", "auctionId");

-- CreateIndex
CREATE UNIQUE INDEX "Bid_auctionId_sequence_key" ON "Bid"("auctionId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "Bid_auctionId_buyerId_requestId_key" ON "Bid"("auctionId", "buyerId", "requestId");

-- CreateIndex
CREATE INDEX "BidOperation_auctionId_receivedAt_idx" ON "BidOperation"("auctionId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BidOperation_buyerId_auctionId_requestId_key" ON "BidOperation"("buyerId", "auctionId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Award_auctionId_key" ON "Award"("auctionId");

-- CreateIndex
CREATE UNIQUE INDEX "Award_bidId_key" ON "Award"("bidId");

-- CreateIndex
CREATE INDEX "Award_buyerId_idx" ON "Award"("buyerId");

-- CreateIndex
CREATE UNIQUE INDEX "Award_bidId_auctionId_key" ON "Award"("bidId", "auctionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOrder_awardId_key" ON "PaymentOrder"("awardId");

-- CreateIndex
CREATE INDEX "PaymentOrder_status_dueAt_idx" ON "PaymentOrder"("status", "dueAt");

-- CreateIndex
CREATE INDEX "PaymentOrder_buyerId_createdAt_idx" ON "PaymentOrder"("buyerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOperation_orderId_kind_requestId_key" ON "PaymentOperation"("orderId", "kind", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOperation_provider_providerTransactionId_key" ON "PaymentOperation"("provider", "providerTransactionId");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_awardId_key" ON "Delivery"("awardId");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_reference_key" ON "Delivery"("reference");

-- CreateIndex
CREATE INDEX "Delivery_status_idx" ON "Delivery"("status");

-- CreateIndex
CREATE INDEX "Dispute_deliveryId_status_idx" ON "Dispute"("deliveryId", "status");

-- AddForeignKey
ALTER TABLE "CommercialFile" ADD CONSTRAINT "CommercialFile_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommercialFile" ADD CONSTRAINT "CommercialFile_approvedReviewId_fkey" FOREIGN KEY ("approvedReviewId") REFERENCES "Review"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Review" ADD CONSTRAINT "Review_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Auction" ADD CONSTRAINT "Auction_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Auction" ADD CONSTRAINT "Auction_winnerBidId_id_fkey" FOREIGN KEY ("winnerBidId", "id") REFERENCES "Bid"("id", "auctionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bid" ADD CONSTRAINT "Bid_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BidOperation" ADD CONSTRAINT "BidOperation_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Award" ADD CONSTRAINT "Award_auctionId_fkey" FOREIGN KEY ("auctionId") REFERENCES "Auction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Award" ADD CONSTRAINT "Award_bidId_auctionId_fkey" FOREIGN KEY ("bidId", "auctionId") REFERENCES "Bid"("id", "auctionId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOrder" ADD CONSTRAINT "PaymentOrder_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PaymentOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_awardId_fkey" FOREIGN KEY ("awardId") REFERENCES "Award"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Reglas que Prisma no puede expresar en schema.prisma.

-- Un solo proceso comercial vigente por artículo, incluido el borrador (RN-020, RN-035).
CREATE UNIQUE INDEX "Auction_articleId_current_key" ON "Auction"("articleId")
    WHERE "status" NOT IN ('CERRADA_SIN_OFERTAS', 'CANCELADA', 'FINALIZADA');

-- Una sola revisión abierta por artículo.
CREATE UNIQUE INDEX "Review_articleId_open_key" ON "Review"("articleId") WHERE "status" = 'PENDIENTE';

ALTER TABLE "Article"
    ADD CONSTRAINT "Article_initialPrice_check" CHECK ("initialPrice" > 0),
    ADD CONSTRAINT "Article_version_check" CHECK ("version" >= 1);

-- Los documentos de identidad se guardan solo en Identity.
ALTER TABLE "CommercialFile"
    ADD CONSTRAINT "CommercialFile_kind_check" CHECK ("kind" <> 'IDENTIDAD'),
    ADD CONSTRAINT "CommercialFile_version_check" CHECK ("version" >= 1);

-- Todo dictamen lleva fecha y justificación (RN-029).
ALTER TABLE "Review"
    ADD CONSTRAINT "Review_articleVersion_check" CHECK ("articleVersion" >= 1),
    ADD CONSTRAINT "Review_decision_check" CHECK (
        ("status" = 'PENDIENTE' AND "decidedAt" IS NULL)
        OR ("status" <> 'PENDIENTE' AND "decidedAt" IS NOT NULL AND "comments" IS NOT NULL)
    );

ALTER TABLE "Auction"
    ADD CONSTRAINT "Auction_articleVersion_check" CHECK ("articleVersion" >= 1),
    ADD CONSTRAINT "Auction_version_check" CHECK ("version" >= 1),
    ADD CONSTRAINT "Auction_amounts_check" CHECK (
        "startingPrice" > 0 AND "minIncrement" > 0 AND "buyerFee" >= 0 AND "sellerCommission" >= 0
    ),
    ADD CONSTRAINT "Auction_dates_check" CHECK ("opensAt" < "closesAt"),
    ADD CONSTRAINT "Auction_paymentHours_check" CHECK ("paymentHours" > 0);

ALTER TABLE "Bid"
    ADD CONSTRAINT "Bid_amount_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "Bid_sequence_check" CHECK ("sequence" >= 1);

-- El importe no se limita aquí: también se registran solicitudes rechazadas por importe inválido.
ALTER TABLE "BidOperation"
    ADD CONSTRAINT "BidOperation_reasonCode_check" CHECK (("result" = 'RECHAZADA') = ("reasonCode" IS NOT NULL));

ALTER TABLE "PaymentOrder"
    ADD CONSTRAINT "PaymentOrder_amount_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "PaymentOrder_currency_check" CHECK ("currency" = 'USD');

ALTER TABLE "PaymentOperation"
    ADD CONSTRAINT "PaymentOperation_amount_check" CHECK ("amount" > 0),
    ADD CONSTRAINT "PaymentOperation_currency_check" CHECK ("currency" = 'USD');
