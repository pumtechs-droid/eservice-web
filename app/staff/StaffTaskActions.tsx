"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Task = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueDate: string | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default function StaffTaskActions({ tasks }: { tasks: Task[] }) {
  const router = useRouter();
  const [busyTask, setBusyTask] = useState("");
  const [error, setError] = useState("");

  async function updateTask(taskId: string, status: "IN_PROGRESS" | "COMPLETED") {
    setBusyTask(taskId);
    setError("");
    try {
      const response = await fetch("/api/staff/workforce", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId, status }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to update task.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update task.");
    } finally {
      setBusyTask("");
    }
  }

  return (
    <div className="staff-workforce-grid">
      <section>
        <h3>My tasks ({tasks.length} open)</h3>
        {tasks.length === 0 ? <p>No open tasks assigned.</p> : tasks.map((task) => (
          <article key={task.id}>
            <div>
              <strong>{task.title}</strong>
              <span>{task.priority} | {task.dueDate ? `Due ${formatDate(task.dueDate)}` : "No due date"}</span>
              {task.description && <p>{task.description}</p>}
            </div>
            <div className="staff-workforce-buttons">
              {task.status === "PENDING" && <button disabled={busyTask === task.id} onClick={() => updateTask(task.id, "IN_PROGRESS")}>Start</button>}
              <button disabled={busyTask === task.id} onClick={() => updateTask(task.id, "COMPLETED")}>Complete</button>
            </div>
          </article>
        ))}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  );
}
