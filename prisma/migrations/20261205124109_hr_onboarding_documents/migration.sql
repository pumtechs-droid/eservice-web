-- CreateEnum
CREATE TYPE "EmploymentDocumentType" AS ENUM ('JOB_DESCRIPTION', 'EMPLOYMENT_AGREEMENT');

-- CreateEnum
CREATE TYPE "EmploymentDocumentDeliveryStatus" AS ENUM ('DRAFT', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN');

-- CreateTable
CREATE TABLE "EmployeeDocumentTemplate" (
    "id" TEXT NOT NULL,
    "documentType" "EmploymentDocumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "updatedByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeDocumentTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeDocument" (
    "id" TEXT NOT NULL,
    "documentType" "EmploymentDocumentType" NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "deliveryStatus" "EmploymentDocumentDeliveryStatus" NOT NULL DEFAULT 'DRAFT',
    "recipientEmail" TEXT,
    "provider" TEXT,
    "providerMessageId" TEXT,
    "sentAt" TIMESTAMP(3),
    "lastDeliveryError" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "employeeId" TEXT NOT NULL,
    "templateId" TEXT,
    "createdByAdminId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeDocumentTemplate_documentType_key" ON "EmployeeDocumentTemplate"("documentType");

-- CreateIndex
CREATE INDEX "EmployeeDocumentTemplate_updatedByAdminId_idx" ON "EmployeeDocumentTemplate"("updatedByAdminId");

-- CreateIndex
CREATE INDEX "EmployeeDocument_employeeId_documentType_createdAt_idx" ON "EmployeeDocument"("employeeId", "documentType", "createdAt");

-- CreateIndex
CREATE INDEX "EmployeeDocument_deliveryStatus_createdAt_idx" ON "EmployeeDocument"("deliveryStatus", "createdAt");

-- CreateIndex
CREATE INDEX "EmployeeDocument_templateId_idx" ON "EmployeeDocument"("templateId");

-- CreateIndex
CREATE INDEX "EmployeeDocument_createdByAdminId_idx" ON "EmployeeDocument"("createdByAdminId");

-- AddForeignKey
ALTER TABLE "EmployeeDocumentTemplate" ADD CONSTRAINT "EmployeeDocumentTemplate_updatedByAdminId_fkey" FOREIGN KEY ("updatedByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "EmployeeDocumentTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_createdByAdminId_fkey" FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id") ON DELETE SET NULL ON UPDATE CASCADE;
