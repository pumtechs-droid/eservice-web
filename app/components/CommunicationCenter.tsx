"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import styles from "./CommunicationCenter.module.css";

type Message = {
  id: string;
  subject: string;
  body: string;
  category: string;
  metadata: unknown;
  readAt: string | null;
  createdAt: string;
};

type CommunicationCenterProps = {
  audience: "admin" | "customer" | "staff";
};

type MessageListResponse = {
  messages: Message[];
  unread: number;
};

function isMessage(value: unknown): value is Message {
  if (typeof value !== "object" || value === null) return false;
  const message = value as Record<string, unknown>;

  return (
    typeof message.id === "string" &&
    typeof message.subject === "string" &&
    typeof message.body === "string" &&
    typeof message.category === "string" &&
    "metadata" in message &&
    (typeof message.readAt === "string" || message.readAt === null) &&
    typeof message.createdAt === "string"
  );
}

function parseMessageList(value: unknown): MessageListResponse | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("success" in value) ||
    value.success !== true ||
    !("messages" in value) ||
    !Array.isArray(value.messages) ||
    !("unread" in value) ||
    typeof value.unread !== "number" ||
    !Number.isInteger(value.unread) ||
    value.unread < 0
  ) {
    return null;
  }

  const messages = value.messages.filter(isMessage);
  if (messages.length !== value.messages.length) return null;

  return { messages, unread: value.unread };
}

function getSafeHref(message: Message, audience: CommunicationCenterProps["audience"]) {
  if (
    typeof message.metadata !== "object" ||
    message.metadata === null ||
    !("href" in message.metadata) ||
    typeof message.metadata.href !== "string"
  ) {
    return null;
  }

  const href = message.metadata.href;
  const adminDestinations = new Set([
    "/admin/requests",
    "/admin/finance",
    "/admin/finance/quotations",
    "/admin/hr",
    "/admin/staff",
    "/admin/cms",
    "/admin/customers",
    "/admin/settings",
  ]);
  if (audience === "admin" && adminDestinations.has(href)) return href;
  if (audience === "customer" && href === "/customer/dashboard") {
    return href;
  }
  if (audience === "staff" && href === "/staff/dashboard") {
    return href;
  }
  if (audience === "admin" && /^\/admin\/requests\/[a-z0-9-]+$/i.test(href)) {
    return href;
  }
  return null;
}

export default function CommunicationCenter({
  audience,
}: CommunicationCenterProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const endpoint = `/api/${audience}/communications`;

  useEffect(() => {
    let active = true;

    fetch(endpoint, { cache: "no-store" })
      .then(async (response) => {
        const payload: unknown = await response.json();
        const parsed = parseMessageList(payload);
        if (!response.ok || !parsed) {
          throw new Error("Unable to load notifications. Please retry.");
        }
        return parsed;
      })
      .then((payload) => {
        if (!active) return;
        setMessages(payload.messages);
        setUnread(payload.unread);
        setError(null);
      })
      .catch(() => {
        if (active) {
          setError("Unable to load notifications. Please retry.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [endpoint, reloadKey]);

  async function markAsRead(id?: string) {
    setBusyId(id ?? "all");
    setActionError(null);

    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(id ? { id } : { all: true }),
      });
      const payload: unknown = await response.json();

      if (
        !response.ok ||
        typeof payload !== "object" ||
        payload === null ||
        !("success" in payload) ||
        payload.success !== true ||
        !("updated" in payload) ||
        typeof payload.updated !== "number" ||
        !Number.isInteger(payload.updated) ||
        payload.updated < 0
      ) {
        throw new Error("Unable to update notification status. Please retry.");
      }

      const readAt = new Date().toISOString();
      const updatedCount = payload.updated;
      setMessages((current) =>
        current.map((message) =>
          (!id || message.id === id) && !message.readAt
            ? { ...message, readAt }
            : message
        )
      );
      setUnread((current) =>
        id
          ? Math.max(0, current - updatedCount)
          : 0
      );
    } catch (updateError) {
      setActionError(
        updateError instanceof Error
          ? updateError.message
          : "Unable to update notification status. Please retry."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={styles.center} aria-labelledby={`${audience}-notifications-title`}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>IN-APP UPDATES</p>
          <h2 id={`${audience}-notifications-title`}>
            Notifications <span className={styles.count}>{unread} unread</span>
          </h2>
        </div>
        {unread > 0 && (
          <button
            className={styles.markAll}
            type="button"
            disabled={busyId !== null}
            onClick={() => void markAsRead()}
          >
            Mark all as read
          </button>
        )}
      </header>

      {actionError && (
        <p className={styles.error} role="alert">
          {actionError}
        </p>
      )}

      {loading ? (
        <p className={styles.state} role="status">Loading notifications...</p>
      ) : error ? (
        <div className={styles.state} role="alert">
          <p>{error}</p>
          <button
            type="button"
            className={styles.markAll}
            onClick={() => {
              setLoading(true);
              setError(null);
              setReloadKey((current) => current + 1);
            }}
          >
            Retry
          </button>
        </div>
      ) : messages.length === 0 ? (
        <p className={styles.state}>You have no notifications yet.</p>
      ) : (
        <ul className={styles.list}>
          {messages.map((message) => {
            const href = getSafeHref(message, audience);

            return (
              <li
                className={`${styles.message} ${message.readAt ? "" : styles.unread}`}
                key={message.id}
              >
                <div className={styles.messageTop}>
                  <strong>{message.subject}</strong>
                  <time dateTime={message.createdAt}>
                    {new Date(message.createdAt).toLocaleString("en-KE", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </time>
                </div>
                <p>{message.body}</p>
                <div className={styles.messageBottom}>
                  <span>{message.category.replaceAll("_", " ")}</span>
                  {href && (
                    <Link className={styles.messageLink} href={href}>
                      View related page
                    </Link>
                  )}
                  {!message.readAt && (
                    <button
                      className={styles.markAll}
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void markAsRead(message.id)}
                    >
                      {busyId === message.id ? "Updating..." : "Mark as read"}
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

