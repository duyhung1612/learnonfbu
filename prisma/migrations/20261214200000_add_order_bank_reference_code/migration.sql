-- Enforce single-use bank transaction reference code across orders
ALTER TABLE "ClassMaterialOrder" ADD COLUMN IF NOT EXISTS "bankReferenceCode" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "ClassMaterialOrder_bankReferenceCode_key" ON "ClassMaterialOrder"("bankReferenceCode");
