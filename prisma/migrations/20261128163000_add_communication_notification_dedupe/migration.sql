ALTER TABLE "CommunicationMessage"
ADD COLUMN "sourceSystemNotificationId" TEXT;

CREATE UNIQUE INDEX "CommunicationMessage_sourceSystemNotificationId_key"
ON "CommunicationMessage"("sourceSystemNotificationId");
