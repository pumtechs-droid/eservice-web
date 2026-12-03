"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  requestId: string;
  employeeId: string | null;
  employees: { id: string; fullName: string; staffId: string }[];
};

export default function RequestEmployeeAssignment({
  requestId,
  employeeId,
  employees,
}: Props) {
  const router = useRouter();
  const [selectedEmployee, setSelectedEmployee] = useState(employeeId ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(
        `/api/requests/${encodeURIComponent(requestId)}/activity`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "ASSIGN_EMPLOYEE",
            employeeId: selectedEmployee || null,
          }),
        }
      );
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || "Unable to update employee assignment.");
      }
      setMessage(result.message);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update employee assignment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="request-employee-assignment">
      <h3>Assigned employee</h3>
      <div>
        <select
          value={selectedEmployee}
          onChange={(event) => setSelectedEmployee(event.target.value)}
          aria-label="Assign employee to request"
        >
          <option value="">No employee assigned</option>
          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.fullName} ({employee.staffId})
            </option>
          ))}
        </select>
        <button type="button" onClick={save} disabled={busy}>
          {busy ? "Saving..." : "Save assignment"}
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
