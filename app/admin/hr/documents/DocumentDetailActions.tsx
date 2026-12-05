"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { hasUnresolvedEmploymentDocumentFields } from "@/lib/employment-documents";
import styles from "../onboarding.module.css";

type Props = {
  documentId: string;
  title: string;
  content: string;
  deliveryStatus: string;
  recipientEmail: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export default function DocumentDetailActions({
  documentId,
  title: initialTitle,
  content: initialContent,
  deliveryStatus,
  recipientEmail,
}: Props) {
  const router = useRouter();
  const [title, setTitle] = useState(initialTitle);
  const [content, setContent] = useState(initialContent);
  const [savedTitle, setSavedTitle] = useState(initialTitle);
  const [savedContent, setSavedContent] = useState(initialContent);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const isDirty = title !== savedTitle || content !== savedContent;
  const canEdit = deliveryStatus === "DRAFT" || deliveryStatus === "FAILED";
  const canSend =
    !!recipientEmail &&
    !isDirty &&
    !hasUnresolvedEmploymentDocumentFields(content) &&
    canEdit;

  async function saveDocument() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/admin/hr/documents/${documentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, content }),
      });
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !isRecord(result) ||
        result.success !== true ||
        typeof result.message !== "string"
      ) {
        throw new Error(
          isRecord(result) && typeof result.message === "string"
            ? result.message
            : "Unable to save the employee document."
        );
      }
      setSavedTitle(title);
      setSavedContent(content);
      setMessage(result.message);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to save the employee document."
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendDocument() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/admin/hr/documents/${documentId}/send`,
        { method: "POST" }
      );
      const result: unknown = await response.json();
      if (
        !response.ok ||
        !isRecord(result) ||
        result.success !== true ||
        typeof result.message !== "string"
      ) {
        throw new Error(
          isRecord(result) && typeof result.message === "string"
            ? result.message
            : "Unable to send the employee document."
        );
      }
      setMessage(result.message);
      router.refresh();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to send the employee document."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className={`${styles.documentToolbar} screen-only`}>
        <button type="button" onClick={() => window.print()}>
          Print or save as PDF
        </button>
        {canEdit && (
          <button
            type="button"
            onClick={() => void saveDocument()}
            disabled={busy || !isDirty}
          >
            {busy ? "Saving..." : "Save document"}
          </button>
        )}
        <button
          type="button"
          onClick={() => void sendDocument()}
          disabled={busy || !canSend}
        >
          {busy ? "Sending..." : "Email to employee"}
        </button>
        <Link href="/admin/hr/documents">Back to onboarding documents</Link>
      </div>
      <p className={styles.deliveryNote}>
        Status: <strong>{deliveryStatus.replaceAll("_", " ")}</strong>
        {" | "}
        Recipient: {recipientEmail ?? "No email address on the employee profile"}
        {!recipientEmail && ". Add an email address to enable delivery."}
        {recipientEmail &&
          hasUnresolvedEmploymentDocumentFields(content) &&
          ". Complete all employer-approved placeholders before delivery."}
      </p>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {message && <p className={styles.success} role="status">{message}</p>}
      {canEdit && (
        <section className={`${styles.panel} screen-only`}>
          <label className={styles.documentField}>
            Document title
            <input
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label className={styles.documentField}>
            Draft content
            <textarea
              value={content}
              maxLength={40_000}
              rows={24}
              onChange={(event) => setContent(event.target.value)}
            />
          </label>
          {isDirty && (
            <p className={styles.help}>
              Save your changes before emailing. Confirm all employment terms
              have been approved.
            </p>
          )}
        </section>
      )}
      <article className={styles.documentSheet}>
        <h1>{title}</h1>
        <p className={styles.documentText}>{content}</p>
      </article>
    </>
  );
}
