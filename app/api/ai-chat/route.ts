import { NextRequest, NextResponse } from "next/server";

import { consumePublicRateLimit } from "@/lib/public-rate-limit";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function response(success: boolean, message: string, status = 200) {
  return NextResponse.json(
    { success, message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function parseMessages(value: unknown): ChatMessage[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) {
    return null;
  }

  const messages: ChatMessage[] = [];
  let totalCharacters = 0;
  for (const item of value) {
    if (!isRecord(item) || (item.role !== "user" && item.role !== "assistant")) {
      return null;
    }
    if (typeof item.content !== "string") return null;

    const content = item.content.trim();
    const maxLength = item.role === "user" ? 1000 : 2000;
    if (!content || content.length > maxLength) return null;
    if (messages.at(-1)?.role === item.role) return null;
    totalCharacters += content.length;
    if (totalCharacters > 6000) return null;
    messages.push({ role: item.role, content });
  }

  return messages.at(-1)?.role === "user" ? messages : null;
}

export async function POST(request: NextRequest) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return response(false, "Invalid request origin.", 403);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > 20_000) {
    return response(false, "The conversation is too large.", 413);
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return response(
      false,
      "The AI assistant is being set up. Please contact our team on WhatsApp for now.",
      503
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-4-neon";
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(model)) {
    console.error("AI CHAT CONFIGURATION ERROR: Invalid GEMINI_MODEL.");
    return response(false, "The AI assistant is temporarily unavailable.", 503);
  }

  let rateLimit;
  try {
    rateLimit = await consumePublicRateLimit(
      request,
      "ai-chat",
      8,
      10 * 60 * 1000
    );
  } catch (error) {
    console.error("AI CHAT RATE LIMIT ERROR:", error);
    return response(false, "The AI assistant is temporarily unavailable.", 503);
  }
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: "Please wait a few minutes before asking another question.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response(false, "Invalid chat request.", 400);
  }
  if (!isRecord(body)) return response(false, "Invalid chat request.", 400);

  const messages = parseMessages(body.messages);
  if (!messages) {
    return response(false, "Send a short question about our public services.", 400);
  }

  const context = [
    "You are the public information assistant for E-SERVICE HUB & DIGITAL CYBER in Kenya.",
    "Answer only questions about the public company, listed services, how to enquire, and general service steps.",
    "Never claim to access customer accounts, requests, staff records, payments, or private information. You have no tools or access to those systems.",
    "Do not ask users to send passwords, identity numbers, payment details, request references, or other sensitive information.",
    "If the answer is not in this public context, say you do not know and direct the person to the official support contacts.",
    "Be concise, helpful, and clear. Do not invent prices, processing times, approvals, or guarantees.",
    "Public information: The company offers Education & Student Support (HELB, KUCCPS, KMTC/TVET applications, admissions, scholarships); Digital & Government Services (KRA, SHA, eCitizen, NSSF, NTSA and online forms); Web Design & Software Development; Data Analytics & Business Intelligence; Creative & Academic Support; and AI, ICT & Digital Innovation.",
    "Customers can choose a service, submit a request, confirm a quotation, and track their request on the website. Do not claim that a request or payment is complete.",
    "Official support numbers: +254 751 113 277 and +254 183 270 095. WhatsApp contact: https://wa.me/254751113277.",
  ].join("\n");

  let providerResponse: Response;
  try {
    providerResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: context }] },
          contents: messages.map((message) => ({
            role: message.role === "assistant" ? "model" : "user",
            parts: [{ text: message.content }],
          })),
          generationConfig: {
            maxOutputTokens: 400,
            temperature: 0.2,
          },
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      }
    );
  } catch (error) {
    console.error("AI CHAT PROVIDER CONNECTION ERROR:", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return response(false, "The assistant could not connect. Please try again.", 503);
  }

  if (!providerResponse.ok) {
    console.error("AI CHAT PROVIDER ERROR:", {
      status: providerResponse.status,
      model,
    });
    return response(false, "The assistant could not respond right now.", 503);
  }

  let providerBody: unknown;
  try {
    providerBody = await providerResponse.json();
  } catch (error) {
    console.error("AI CHAT PROVIDER RESPONSE ERROR:", error);
    return response(false, "The assistant returned an invalid response.", 502);
  }

  if (!isRecord(providerBody) || !Array.isArray(providerBody.candidates)) {
    return response(false, "The assistant returned an invalid response.", 502);
  }
  const candidate = providerBody.candidates[0];
  if (!isRecord(candidate) || !isRecord(candidate.content)) {
    return response(
      false,
      "I could not answer that. Please ask about our public services or contact our team.",
      422
    );
  }
  const parts = candidate.content.parts;
  if (!Array.isArray(parts)) {
    return response(false, "The assistant returned an invalid response.", 502);
  }
  const reply = parts
    .filter((part): part is Record<string, unknown> => isRecord(part))
    .map((part) => part.text)
    .filter((text): text is string => typeof text === "string")
    .join("\n")
    .trim();

  if (!reply || reply.length > 4000) {
    return response(false, "The assistant returned an invalid response.", 502);
  }

  return NextResponse.json(
    { success: true, reply },
    { headers: { "Cache-Control": "no-store" } }
  );
}
