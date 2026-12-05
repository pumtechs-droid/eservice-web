"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import EmployeePhotoUpload from "./EmployeePhotoUpload";

export type EmployeeOption = { id: string; fullName: string; staffId: string };
export type LeaveOption = {
  id: string;
  employeeName: string;
  leaveType: string;
  startDate: string;
  endDate: string;
};

type Props = {
  employees: EmployeeOption[];
  pendingLeaveRequests: LeaveOption[];
  canManage: boolean;
  canManageTeam: boolean;
  canApprove: boolean;
};

export function EmployeeRecordActions({
  employee,
  departments,
  managers,
  canManage,
}: {
  employee: {
    id: string;
    fullName: string;
    email: string;
    phone: string;
    alternatePhone: string;
    photoUrl: string;
    jobTitle: string;
    departmentId: string;
    managerId: string;
    employmentStatus: string;
    employmentType: string;
    joiningDate: string;
    notes: string;
    approvalStatus: string;
  };
  departments: { id: string; name: string }[];
  managers: EmployeeOption[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [photoUrl, setPhotoUrl] = useState(employee.photoUrl);

  if (!canManage) return null;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const payload = Object.fromEntries(formData.entries());
    try {
      const response = await fetch(`/api/admin/hr/employees/${employee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to update employee.");
      setEditing(false);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to update employee.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(approvalAction: "APPROVE" | "REJECT") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/hr/employees/${employee.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ approvalAction }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to process approval.");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to process approval.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="workforce-record-actions">
      {employee.approvalStatus === "PENDING" && (
        <div className="workforce-action-row">
          <button type="button" disabled={busy} onClick={() => decide("APPROVE")}>Approve hire</button>
          <button type="button" disabled={busy} onClick={() => decide("REJECT")}>Reject</button>
        </div>
      )}
      {!editing ? (
        <button type="button" disabled={busy} onClick={() => setEditing(true)}>Edit profile</button>
      ) : (
        <form className="workforce-edit-form" onSubmit={save}>
          <label>Full name<input name="fullName" defaultValue={employee.fullName} required maxLength={100} /></label>
          <label>Work email (optional)<input name="email" type="email" defaultValue={employee.email} maxLength={254} /></label>
          <label>Phone<input name="phone" defaultValue={employee.phone} required maxLength={30} /></label>
          <label>Alternative phone<input name="alternatePhone" defaultValue={employee.alternatePhone} maxLength={30} /></label>
          <EmployeePhotoUpload value={photoUrl} onChange={setPhotoUrl} />
          <label>Job title<input name="jobTitle" defaultValue={employee.jobTitle} required maxLength={100} /></label>
          <label>Department
            <select name="departmentId" defaultValue={employee.departmentId} required>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          <label>Reporting manager
            <select name="managerId" defaultValue={employee.managerId}>
              <option value="">No manager assigned</option>
              {managers.filter((manager) => manager.id !== employee.id).map((manager) => (
                <option key={manager.id} value={manager.id}>{manager.fullName} ({manager.staffId})</option>
              ))}
            </select>
          </label>
          <label>Employment status
            <select name="employmentStatus" defaultValue={employee.employmentStatus}>
              <option value="ACTIVE">Active</option>
              <option value="ON_LEAVE">On Leave</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="INACTIVE">Inactive</option>
            </select>
          </label>
          <label>Employment type
            <select name="employmentType" defaultValue={employee.employmentType}>
              <option value="FULL_TIME">Full time</option>
              <option value="PART_TIME">Part time</option>
              <option value="CONTRACT">Contract</option>
              <option value="INTERN">Intern</option>
              <option value="TEMPORARY">Temporary</option>
            </select>
          </label>
          <label>Joining date<input name="joiningDate" type="date" defaultValue={employee.joiningDate} required /></label>
          <label>Notes<textarea name="notes" defaultValue={employee.notes} rows={2} maxLength={2000} /></label>
          <div className="workforce-action-row">
            <button type="submit" disabled={busy}>{busy ? "Saving..." : "Save profile"}</button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

export default function WorkforceActions({
  employees,
  pendingLeaveRequests,
  canManage,
  canManageTeam,
  canApprove,
}: Props) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload = Object.fromEntries(formData.entries());
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/hr/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, action }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to save workforce record.");
      setMessage(result.message);
      form.reset();
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save workforce record.");
    } finally {
      setBusy(false);
    }
  }

  async function reviewLeave(id: string, decision: "APPROVED" | "REJECTED") {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/admin/hr/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "LEAVE", leaveRequestId: id, decision }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to review leave request.");
      setMessage(result.message);
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to review leave request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="admin-personnel-directory workforce-operations">
      <div className="admin-personnel-directory-heading">
        <div>
          <h3>Workforce operations</h3>
          <p>Assignments, attendance, leave and monthly reviews.</p>
        </div>
      </div>
      {canManageTeam && employees.length > 0 && (
        <div className="workforce-forms">
          <details>
            <summary>Assign a task</summary>
            <form onSubmit={(event) => submit(event, "TASK")}>
              <label>Employee<select name="employeeId" required>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.fullName} ({employee.staffId})</option>)}</select></label>
              <label>Task title<input name="title" required minLength={2} maxLength={160} /></label>
              <label>Priority<select name="priority"><option value="NORMAL">Normal</option><option value="LOW">Low</option><option value="HIGH">High</option><option value="URGENT">Urgent</option></select></label>
              <label>Due date<input name="dueDate" type="date" /></label>
              <label>Description<textarea name="description" rows={2} maxLength={2000} /></label>
              <button disabled={busy}>{busy ? "Saving..." : "Assign task"}</button>
            </form>
          </details>
          <details>
            <summary>Record attendance</summary>
            <form onSubmit={(event) => submit(event, "ATTENDANCE")}>
              <label>Employee<select name="employeeId" required>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.fullName} ({employee.staffId})</option>)}</select></label>
              <label>Date<input name="date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
              <label>Status<select name="status"><option value="PRESENT">Present</option><option value="LATE">Late</option><option value="HALF_DAY">Half day</option><option value="ABSENT">Absent</option><option value="EXCUSED">Excused</option></select></label>
              <button disabled={busy}>{busy ? "Saving..." : "Save attendance"}</button>
            </form>
          </details>
          {canManage && (
            <details>
              <summary>Write a performance review</summary>
              <form onSubmit={(event) => submit(event, "REVIEW")}>
                <label>Employee<select name="employeeId" required>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.fullName} ({employee.staffId})</option>)}</select></label>
                <label>Period start<input name="periodStart" type="date" required /></label>
                <label>Period end<input name="periodEnd" type="date" required /></label>
                <label>Rating<select name="rating"><option value="5">5 - Excellent</option><option value="4">4 - Strong</option><option value="3">3 - Meets expectations</option><option value="2">2 - Needs improvement</option><option value="1">1 - Unsatisfactory</option></select></label>
                <label>Comments<textarea name="comments" rows={3} maxLength={2000} /></label>
                <button disabled={busy}>{busy ? "Saving..." : "Save review"}</button>
              </form>
            </details>
          )}
        </div>
      )}
      {canApprove && (
        <div className="workforce-pending-leaves">
          <h4>Pending leave approvals ({pendingLeaveRequests.length})</h4>
          {pendingLeaveRequests.length === 0 ? <p>No leave requests are waiting for review.</p> : pendingLeaveRequests.map((leave) => (
            <article key={leave.id}>
              <div><strong>{leave.employeeName}</strong><span>{leave.leaveType.replaceAll("_", " ")} | {leave.startDate} to {leave.endDate}</span></div>
              <div className="workforce-action-row">
                <button disabled={busy} onClick={() => reviewLeave(leave.id, "APPROVED")}>Approve</button>
                <button disabled={busy} onClick={() => reviewLeave(leave.id, "REJECTED")}>Reject</button>
              </div>
            </article>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
