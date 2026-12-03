"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

export default function CustomerRatingForm({
  requestId,
}: {
  requestId: string;
}) {
  const router = useRouter();
  const [rating, setRating] = useState("5");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/customer/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, rating: Number(rating), feedback }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to submit rating.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to submit rating.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="customer-rating-form" onSubmit={submit}>
      <label>Rate this service
        <select value={rating} onChange={(event) => setRating(event.target.value)}>
          <option value="5">5 - Excellent</option>
          <option value="4">4 - Good</option>
          <option value="3">3 - Satisfactory</option>
          <option value="2">2 - Needs improvement</option>
          <option value="1">1 - Poor</option>
        </select>
      </label>
      <label>Feedback (optional)
        <input value={feedback} onChange={(event) => setFeedback(event.target.value)} maxLength={1000} />
      </label>
      <button type="submit" disabled={busy}>{busy ? "Submitting..." : "Submit rating"}</button>
      {error && <span role="alert">{error}</span>}
    </form>
  );
}
