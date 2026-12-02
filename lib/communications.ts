import "server-only";
import { prisma } from "@/lib/prisma";

export type CommunicationInput = {
  recipientType: "ADMIN" | "STAFF" | "CUSTOMER";
  recipientId?: string | null;
  recipientEmail?: string | null;
  senderId?: string | null;
  senderName?: string | null;
  subject: string;
  body: string;
  category?: string;
  metadata?: Record<string, unknown>;
};

export async function createCommunication(input: CommunicationInput) {
  const subject = input.subject.trim().slice(0, 200);
  const body = input.body.trim().slice(0, 10000);

  if (!subject || !body) {
    throw new Error("A subject and message body are required.");
  }

  if (!input.recipientId && !input.recipientEmail) {
    throw new Error("A recipient ID or email address is required.");
  }

  return prisma.communicationMessage.create({
    data: {
      recipientType: input.recipientType,
      recipientId: input.recipientId ?? null,
      recipientEmail: input.recipientEmail?.trim().toLowerCase() ?? null,
      senderId: input.senderId ?? null,
      senderName: input.senderName?.slice(0, 150) ?? null,
      subject,
      body,
      category: input.category?.slice(0, 60) ?? "GENERAL",
      channel: "IN_APP",
      status: "DELIVERED",
      metadata: input.metadata
        ? JSON.parse(JSON.stringify(input.metadata))
        : undefined,
    },
  });
}
