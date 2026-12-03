ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'MANAGER';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'SUPERVISOR';
ALTER TYPE "AdminRole" ADD VALUE IF NOT EXISTS 'ACCOUNTANT';

CREATE TYPE "EmployeeApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

ALTER TABLE "Employee"
ADD COLUMN "approvalStatus" "EmployeeApprovalStatus" NOT NULL DEFAULT 'APPROVED',
ADD COLUMN "approvedAt" TIMESTAMP(3),
ADD COLUMN "approvedById" TEXT;

CREATE INDEX "Employee_approvalStatus_createdAt_idx"
ON "Employee"("approvalStatus", "createdAt");

ALTER TABLE "Employee"
ADD CONSTRAINT "Employee_approvedById_fkey"
FOREIGN KEY ("approvedById") REFERENCES "AdminUser"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StaffTask"
DROP CONSTRAINT "StaffTask_assignedById_fkey",
ALTER COLUMN "assignedById" DROP NOT NULL,
ADD COLUMN "createdByAdminId" TEXT;

ALTER TABLE "StaffTask"
ADD CONSTRAINT "StaffTask_assignedById_fkey"
FOREIGN KEY ("assignedById") REFERENCES "Employee"("id")
ON DELETE SET NULL ON UPDATE CASCADE,
ADD CONSTRAINT "StaffTask_createdByAdminId_fkey"
FOREIGN KEY ("createdByAdminId") REFERENCES "AdminUser"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "StaffTask_createdByAdminId_idx"
ON "StaffTask"("createdByAdminId");

ALTER TABLE "Attendance"
ADD COLUMN "recordedByAdminId" TEXT;

ALTER TABLE "Attendance"
ADD CONSTRAINT "Attendance_recordedByAdminId_fkey"
FOREIGN KEY ("recordedByAdminId") REFERENCES "AdminUser"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Attendance_recordedByAdminId_idx"
ON "Attendance"("recordedByAdminId");

ALTER TABLE "LeaveRequest"
ADD COLUMN "reviewedByAdminId" TEXT;

ALTER TABLE "LeaveRequest"
ADD CONSTRAINT "LeaveRequest_reviewedByAdminId_fkey"
FOREIGN KEY ("reviewedByAdminId") REFERENCES "AdminUser"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "LeaveRequest_reviewedByAdminId_idx"
ON "LeaveRequest"("reviewedByAdminId");

ALTER TABLE "PerformanceReview"
DROP CONSTRAINT "PerformanceReview_reviewerId_fkey",
ALTER COLUMN "reviewerId" DROP NOT NULL,
ADD COLUMN "reviewerAdminId" TEXT;

ALTER TABLE "PerformanceReview"
ADD CONSTRAINT "PerformanceReview_reviewerId_fkey"
FOREIGN KEY ("reviewerId") REFERENCES "Employee"("id")
ON DELETE SET NULL ON UPDATE CASCADE,
ADD CONSTRAINT "PerformanceReview_reviewerAdminId_fkey"
FOREIGN KEY ("reviewerAdminId") REFERENCES "AdminUser"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "PerformanceReview_reviewerAdminId_idx"
ON "PerformanceReview"("reviewerAdminId");

ALTER TABLE "ServiceRequest"
ADD COLUMN "assignedEmployeeId" TEXT;

ALTER TABLE "ServiceRequest"
ADD CONSTRAINT "ServiceRequest_assignedEmployeeId_fkey"
FOREIGN KEY ("assignedEmployeeId") REFERENCES "Employee"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "ServiceRequest_assignedEmployeeId_idx"
ON "ServiceRequest"("assignedEmployeeId");
