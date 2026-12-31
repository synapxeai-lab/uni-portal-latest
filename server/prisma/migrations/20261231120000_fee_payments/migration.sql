-- Each payment towards a challan: its receipt, and who decided on it.
CREATE TYPE "PaymentMethod" AS ENUM ('BANK', 'CASH');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
ALTER TYPE "NotificationType" ADD VALUE 'FEE_UPDATE';

CREATE TABLE "Payment" (
  "id" UUID NOT NULL,
  "challanId" INTEGER NOT NULL,
  "amount" INTEGER NOT NULL,
  "method" "PaymentMethod" NOT NULL,
  "reference" TEXT,
  "referenceKey" TEXT,
  "paidOn" DATE NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "storageKey" TEXT,
  "fileName" TEXT,
  "mimeType" TEXT,
  "size" INTEGER,
  "rejectReason" TEXT,
  "decidedByName" TEXT,
  "decidedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_challanId_fkey"
  FOREIGN KEY ("challanId") REFERENCES "Challan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Payment_storageKey_key" ON "Payment"("storageKey");
CREATE INDEX "Payment_challanId_idx" ON "Payment"("challanId");
CREATE INDEX "Payment_referenceKey_idx" ON "Payment"("referenceKey");

-- A challan's status now follows its payments, so those already paid or reported get one.
INSERT INTO "Payment" ("id", "challanId", "amount", "method", "paidOn", "status", "decidedAt")
  SELECT gen_random_uuid(), "id", "amount", 'BANK', "updatedAt"::date,
    (CASE WHEN "status" = 'PAID' THEN 'APPROVED' ELSE 'PENDING' END)::"PaymentStatus",
    CASE WHEN "status" = 'PAID' THEN "updatedAt" END
  FROM "Challan" WHERE "status" IN ('PAID', 'PENDING_APPROVAL');

-- The account students pay into is a setting now; every challan carried the same sample number.
ALTER TABLE "Challan" DROP COLUMN "accountNumber";
ALTER TABLE "SystemSettings"
  ADD COLUMN "paymentBankName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "paymentAccountTitle" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "paymentAccountNumber" TEXT NOT NULL DEFAULT '';
