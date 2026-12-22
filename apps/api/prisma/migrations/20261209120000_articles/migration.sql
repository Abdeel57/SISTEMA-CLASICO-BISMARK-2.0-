-- Artículos a la venta: el cliente compra un artículo y recibe boletos de regalo
-- que canjea en la rifa activa que elija. La orden guarda una foto del artículo
-- (nombre, cantidad, boletos, subtotal) y los datos de entrega.
-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "articleId" TEXT,
ADD COLUMN     "articleName" TEXT,
ADD COLUMN     "articleQty" INTEGER,
ADD COLUMN     "articleSubtotal" INTEGER,
ADD COLUMN     "articleTickets" INTEGER,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "deliveryMethod" TEXT,
ADD COLUMN     "deliveryStatus" TEXT,
ADD COLUMN     "shippingAddress" JSONB,
ADD COLUMN     "shippingCost" INTEGER;

-- CreateTable
CREATE TABLE "Article" (
    "id" TEXT NOT NULL,
    "riferoId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" INTEGER NOT NULL,
    "ticketsPerUnit" INTEGER NOT NULL DEFAULT 1,
    "maxPerOrder" INTEGER,
    "pricingTiers" JSONB NOT NULL DEFAULT '[]',
    "pricingBundles" JSONB NOT NULL DEFAULT '[]',
    "allowPickup" BOOLEAN NOT NULL DEFAULT true,
    "pickupInfo" TEXT,
    "allowShipping" BOOLEAN NOT NULL DEFAULT false,
    "shippingCost" INTEGER NOT NULL DEFAULT 0,
    "reserveMinutes" INTEGER,
    "paymentMethodIds" JSONB NOT NULL DEFAULT '[]',
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Article_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ArticleImage" (
    "id" TEXT NOT NULL,
    "articleId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ArticleImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Article_riferoId_deletedAt_idx" ON "Article"("riferoId", "deletedAt");

-- CreateIndex
CREATE INDEX "ArticleImage_articleId_idx" ON "ArticleImage"("articleId");

-- CreateIndex
CREATE INDEX "Order_articleId_idx" ON "Order"("articleId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Article" ADD CONSTRAINT "Article_riferoId_fkey" FOREIGN KEY ("riferoId") REFERENCES "RiferoProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ArticleImage" ADD CONSTRAINT "ArticleImage_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "Article"("id") ON DELETE CASCADE ON UPDATE CASCADE;

