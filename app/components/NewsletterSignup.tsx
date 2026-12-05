"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import styles from "./NewsletterSignup.module.css";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export default function NewsletterSignup() {
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");

    const formData = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          consent,
          website: formData.get("website"),
        }),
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
            : "Unable to submit your subscription."
        );
      }

      setMessage(result.message);
      setEmail("");
      setConsent(false);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Unable to submit your subscription."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.section} id="newsletter">
      <div className={styles.content}>
        <div>
          <span className={styles.label}>NEWS &amp; SERVICE UPDATES</span>
          <h2>Stay in the loop.</h2>
          <p>
            Get occasional updates from E-SERVICE HUB. We will email a
            confirmation link before adding you to the list.
          </p>
        </div>

        <form className={styles.form} onSubmit={submit}>
          <label className={styles.emailLabel} htmlFor="newsletter-email">
            Email address
          </label>
          <div className={styles.emailRow}>
            <input
              id="newsletter-email"
              name="email"
              type="email"
              autoComplete="email"
              maxLength={254}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
            />
            <button type="submit" disabled={busy || !consent}>
              {busy ? "Sending..." : "Subscribe"}
            </button>
          </div>
          <label className={styles.consent}>
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>
              I agree to receive occasional email updates. I can unsubscribe
              at any time.
            </span>
          </label>
          <label className={styles.honeypot} aria-hidden="true">
            Leave this field empty
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
            />
          </label>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {message && <p className={styles.success} role="status">{message}</p>}
        </form>
      </div>
    </section>
  );
}
