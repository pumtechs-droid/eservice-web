CREATE TABLE "CommunicationMessage" (
    "id" TEXT NOT NULL,
    "recipientType" TEXT NOT NULL,
    "recipientId" TEXT,
    "recipientEmail" TEXT,
    "senderId" TEXT,
    "senderName" TEXT,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "channel" TEXT NOT NULL DEFAULT 'IN_APP',
    "status" TEXT NOT NULL DEFAULT 'DELIVERED',
    "metadata" JSONB,
    "readAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunicationMessage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "CommunicationMessage_recipientType_recipientId_createdAt_idx"
ON "CommunicationMessage"("recipientType", "recipientId", "createdAt");

CREATE INDEX "CommunicationMessage_recipientEmail_createdAt_idx"
ON "CommunicationMessage"("recipientEmail", "createdAt");

CREATE INDEX "CommunicationMessage_status_createdAt_idx"
ON "CommunicationMessage"("status", "createdAt");
