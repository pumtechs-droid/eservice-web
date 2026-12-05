"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import { createWhatsAppUrl, OFFICIAL_CONTACTS } from "@/lib/official-contacts";
import styles from "./AIChat.module.css";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type Props = {
  onClose: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export default function AIChatPanel({ onClose }: Props) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || busy) return;

    const nextMessages = [...messages, { role: "user" as const, content }];
    setMessages(nextMessages);
    setInput("");
    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/ai-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextMessages.slice(-8) }),
      });
      const result: unknown = await response.json();
      if (!response.ok || !isRecord(result)) {
        throw new Error(
          isRecord(result) && typeof result.message === "string"
            ? result.message
            : "The assistant could not respond. Please try again."
        );
      }
      const reply = result.reply;
      if (typeof reply !== "string") {
        throw new Error("The assistant returned an invalid response.");
      }
      setMessages((current) => [
        ...current,
        { role: "assistant", content: reply },
      ]);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "The assistant could not respond. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} role="dialog" aria-modal="false" aria-labelledby="ai-chat-title">
      <header className={styles.header}>
        <div>
          <strong id="ai-chat-title">E-SERVICE HUB Assistant</strong>
          <span>Ask about our public services</span>
        </div>
        <button type="button" className={styles.closeButton} onClick={onClose} aria-label="Close chat">
          ×
        </button>
      </header>
      <div className={styles.messages} role="log" aria-live="polite">
        <p className={styles.notice}>
          I can help with public service information. Messages go to Google
          Gemini; do not share passwords, payment details, request references,
          or other personal information.
        </p>
        {messages.length === 0 && (
          <p className={styles.assistantMessage}>
            Hello! What service information can I help you find?
          </p>
        )}
        {messages.map((message, index) => (
          <p
            className={
              message.role === "user"
                ? styles.userMessage
                : styles.assistantMessage
            }
            key={`${message.role}-${index}`}
          >
            {message.content}
          </p>
        ))}
        {busy && <p className={styles.assistantMessage}>Thinking...</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
      <form className={styles.form} onSubmit={sendMessage}>
        <label className={styles.srOnly} htmlFor="ai-chat-message">
          Your question
        </label>
        <textarea
          id="ai-chat-message"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          maxLength={1000}
          rows={2}
          placeholder="Ask about our services..."
          required
        />
        <button type="submit" disabled={busy || !input.trim()}>
          {busy ? "Sending..." : "Send"}
        </button>
      </form>
      <a
        className={styles.supportLink}
        href={createWhatsAppUrl(
          OFFICIAL_CONTACTS[0].number,
          "Hello, I need help with a service enquiry."
        )}
        target="_blank"
        rel="noopener noreferrer"
      >
        Prefer a person? Contact our team
      </a>
    </section>
  );
}
