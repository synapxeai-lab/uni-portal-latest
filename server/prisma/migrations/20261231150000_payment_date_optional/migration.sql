-- Students send only a receipt, which has the date on it; cash still records its date.
ALTER TABLE "Payment" ALTER COLUMN "paidOn" DROP NOT NULL;
