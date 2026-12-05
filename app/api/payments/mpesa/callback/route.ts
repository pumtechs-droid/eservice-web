import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { notifySuperAdmin } from "@/lib/system-notifications";

type CallbackMetadataItem = {
  Name: string;
  Value?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getStoredMerchantRequestId(payload: unknown) {
  if (!isRecord(payload)) return null;
  return typeof payload.MerchantRequestID === "string"
    ? payload.MerchantRequestID
    : null;
}

function normalizePhone(value: string) {
  const digits = value.replace(/\D/g, "");
  if (digits.startsWith("254")) return digits;
  if (digits.startsWith("0")) return `254${digits.slice(1)}`;
  if (digits.length === 9) return `254${digits}`;
  return digits;
}

async function verifyProviderResult(
  checkoutRequestId: string,
  merchantRequestId: string,
  expectedResultCode: number
) {
  const consumerKey = process.env.MPESA_CONSUMER_KEY?.trim();
  const consumerSecret = process.env.MPESA_CONSUMER_SECRET?.trim();
  const shortcode = process.env.MPESA_SHORTCODE?.trim();
  const passkey = process.env.MPESA_PASSKEY?.trim();

  if (!consumerKey || !consumerSecret || !shortcode || !passkey) {
    throw new Error("M-Pesa verification is not configured.");
  }

  const environment =
    process.env.MPESA_ENVIRONMENT === "production" ? "api" : "sandbox";
  const baseUrl = `https://${environment}.safaricom.co.ke`;
  const credentials = Buffer.from(
    `${consumerKey}:${consumerSecret}`
  ).toString("base64");
  const tokenResponse = await fetch(
    `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${credentials}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!tokenResponse.ok) {
    throw new Error("M-Pesa verification authentication failed.");
  }

  const token: unknown = await tokenResponse.json();
  if (!isRecord(token) || typeof token.access_token !== "string") {
    throw new Error("M-Pesa verification returned an invalid token.");
  }

  const timestamp = new Date().toISOString().replace(/[-T:.Z]/g, "").slice(0, 14);
  const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString(
    "base64"
  );
  const queryResponse = await fetch(
    `${baseUrl}/mpesa/stkpushquery/v1/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        BusinessShortCode: shortcode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    }
  );
  if (!queryResponse.ok) {
    throw new Error("M-Pesa transaction verification failed.");
  }

  const result: unknown = await queryResponse.json();
  if (
    !isRecord(result) ||
    String(result.ResponseCode) !== "0" ||
    result.CheckoutRequestID !== checkoutRequestId ||
    result.MerchantRequestID !== merchantRequestId
  ) {
    throw new Error("M-Pesa transaction verification was inconclusive.");
  }

  return String(result.ResultCode) === String(expectedResultCode);
}

function metadataItems(value: unknown): CallbackMetadataItem[] {
  if (!Array.isArray(value)) return [];

  return value.filter(
    (item): item is CallbackMetadataItem =>
      isRecord(item) && typeof item.Name === "string"
  );
}

function getJsonScalar(value: unknown) {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }
  return undefined;
}

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, message: "Invalid payment callback body." },
      { status: 400 }
    );
  }

  const callback = isRecord(body) &&
    isRecord(body.Body) &&
    isRecord(body.Body.stkCallback)
    ? body.Body.stkCallback
    : null;

  if (!callback) {
    return NextResponse.json(
      { success: false, message: "Invalid payment callback." },
      { status: 400 }
    );
  }

  const resultCode = callback.ResultCode;
  const checkoutRequestId =
    typeof callback.CheckoutRequestID === "string"
      ? callback.CheckoutRequestID
      : "";
  const merchantRequestId =
    typeof callback.MerchantRequestID === "string"
      ? callback.MerchantRequestID
      : "";

  if (
    typeof resultCode !== "number" ||
    !Number.isInteger(resultCode) ||
    !checkoutRequestId ||
    checkoutRequestId.length > 200 ||
    !merchantRequestId ||
    merchantRequestId.length > 200
  ) {
    return NextResponse.json(
      { success: false, message: "Invalid payment callback reference." },
      { status: 400 }
    );
  }

  const items = metadataItems(
    isRecord(callback.CallbackMetadata)
      ? callback.CallbackMetadata.Item
      : null
  );
  const getValue = (name: string) =>
    items.find((item) => item.Name === name)?.Value;
  const receipt = getValue("MpesaReceiptNumber");
  const amount = Number(getValue("Amount"));
  const phone = getValue("PhoneNumber");
  const callbackPayload = {
    Body: {
      stkCallback: {
        MerchantRequestID: merchantRequestId,
        CheckoutRequestID: checkoutRequestId,
        ResultCode: resultCode,
        ...(typeof callback.ResultDesc === "string"
          ? { ResultDesc: callback.ResultDesc.slice(0, 500) }
          : {}),
        CallbackMetadata: {
          Item: items.map((item) => {
            const value = getJsonScalar(item.Value);
            return {
              Name: item.Name.slice(0, 100),
              ...(value !== undefined ? { Value: value } : {}),
            };
          }),
        },
      },
    },
  };

  if (
    resultCode === 0 &&
    (typeof receipt !== "string" ||
      !receipt.trim() ||
      receipt.length > 64 ||
      !Number.isInteger(amount) ||
      amount < 1 ||
      (typeof phone !== "string" && typeof phone !== "number"))
  ) {
    return NextResponse.json(
      { success: false, message: "Incomplete payment confirmation." },
      { status: 400 }
    );
  }

  try {
    const payment = await prisma.payment.findFirst({
      where: {
        providerReference: checkoutRequestId,
        method: "MPESA",
      },
      include: { request: true },
    });

    if (!payment) {
      console.error("MPESA_CALLBACK_PAYMENT_NOT_FOUND");
      return NextResponse.json(
        { success: false, message: "Payment is not ready for confirmation." },
        { status: 503 }
      );
    }

    if (payment.status !== "PENDING") {
      return NextResponse.json({ success: true });
    }

    const storedMerchantRequestId = getStoredMerchantRequestId(
      payment.providerPayload
    );
    if (
      !storedMerchantRequestId ||
      storedMerchantRequestId !== merchantRequestId
    ) {
      console.error("MPESA_CALLBACK_REQUEST_ID_MISMATCH");
      return NextResponse.json(
        { success: false, message: "Payment reference could not be verified." },
        { status: 400 }
      );
    }

    if (
      !(await verifyProviderResult(
        checkoutRequestId,
        merchantRequestId,
        resultCode
      ))
    ) {
      console.error("MPESA_CALLBACK_PROVIDER_RESULT_MISMATCH");
      return NextResponse.json(
        { success: false, message: "Payment result could not be verified." },
        { status: 503 }
      );
    }

    if (resultCode === 0) {
      if (Math.round(Number(payment.amount)) !== amount) {
        console.error("MPESA_CALLBACK_AMOUNT_MISMATCH");
        return NextResponse.json(
          { success: false, message: "Payment amount could not be verified." },
          { status: 400 }
        );
      }

      const expectedPhone = payment.notes?.match(
        /M-Pesa phone:\s*([+\d\s-]+)/i
      )?.[1];
      if (
        expectedPhone &&
        normalizePhone(expectedPhone) !== normalizePhone(String(phone))
      ) {
        console.error("MPESA_CALLBACK_PHONE_MISMATCH");
        return NextResponse.json(
          { success: false, message: "Payment phone could not be verified." },
          { status: 400 }
        );
      }

      const existingReceipt = await prisma.payment.findUnique({
        where: { transactionReference: String(receipt) },
        select: { id: true },
      });
      if (existingReceipt && existingReceipt.id !== payment.id) {
        console.error("MPESA_CALLBACK_RECEIPT_ALREADY_USED");
        return NextResponse.json(
          { success: false, message: "Payment receipt could not be verified." },
          { status: 400 }
        );
      }

      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.payment.updateMany({
          where: {
            id: payment.id,
            method: "MPESA",
            status: "PENDING",
            providerReference: checkoutRequestId,
          },
          data: {
            status: "CONFIRMED",
            transactionReference: String(receipt),
            providerPayload: callbackPayload,
            paidAt: new Date(),
          },
        });

        if (result.count !== 1) return false;

        await tx.serviceRequest.updateMany({
          where: {
            id: payment.requestId,
            status: { notIn: ["COMPLETED", "CANCELLED"] },
          },
          data: { status: "IN_PROGRESS" },
        });

        return true;
      });

      if (updated) {
        await notifySuperAdmin({
          eventType: "MPESA_PAYMENT_CONFIRMED",
          subject: "M-Pesa payment confirmed",
          details: {
            Receipt: payment.receiptNumber,
            "M-Pesa receipt": String(receipt),
            Request: payment.request.reference,
            Amount: `KES ${amount.toFixed(2)}`,
            Status: "CONFIRMED",
          },
        });
      }
    } else {
      const updated = await prisma.payment.updateMany({
        where: {
          id: payment.id,
          method: "MPESA",
          status: "PENDING",
          providerReference: checkoutRequestId,
        },
        data: { status: "FAILED", providerPayload: callbackPayload },
      });

      if (updated.count === 1) {
        await notifySuperAdmin({
          eventType: "MPESA_PAYMENT_FAILED",
          subject: "M-Pesa payment failed",
          details: {
            Receipt: payment.receiptNumber,
            Request: payment.request.reference,
            Amount: `KES ${Number(payment.amount).toFixed(2)}`,
            Status: "FAILED",
          },
        });
      }
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("MPESA_CALLBACK_ERROR:", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
