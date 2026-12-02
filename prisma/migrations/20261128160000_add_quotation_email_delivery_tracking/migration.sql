ALTER TABLE "ServiceQuotation"
ADD COLUMN "emailStatus" TEXT NOT NULL DEFAULT 'NOT_REQUESTED',
ADD COLUMN "emailProvider" TEXT,
ADD COLUMN "emailMessageId" TEXT,
ADD COLUMN "emailAcceptedAt" TIMESTAMP(3),
ADD COLUMN "emailError" TEXT;
