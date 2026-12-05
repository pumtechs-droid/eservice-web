import { prisma } from "@/lib/prisma";
import StaffTaskActions from "./StaffTaskActions";

function formatDate(value: Date) {
  return value.toLocaleDateString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export default async function StaffWorkforcePanel({
  adminUserId,
}: {
  adminUserId: string;
}) {
  const employee = await prisma.employee.findUnique({
    where: { adminUserId },
    select: {
      id: true,
      approvalStatus: true,
      staffId: true,
      fullName: true,
      email: true,
      phone: true,
      alternatePhone: true,
      jobTitle: true,
      employmentStatus: true,
      joiningDate: true,
      department: { select: { name: true } },
      manager: { select: { fullName: true } },
      assignedTasks: {
        where: { status: { in: ["PENDING", "IN_PROGRESS"] } },
        orderBy: [{ priority: "desc" }, { dueDate: "asc" }, { createdAt: "desc" }],
        take: 30,
        select: {
          id: true,
          title: true,
          description: true,
          status: true,
          priority: true,
          dueDate: true,
        },
      },
      attendance: {
        orderBy: { date: "desc" },
        take: 30,
        select: { date: true, status: true },
      },
      performanceReviews: {
        orderBy: { reviewDate: "desc" },
        take: 5,
        select: {
          reviewDate: true,
          periodStart: true,
          periodEnd: true,
          rating: true,
          comments: true,
          goals: true,
        },
      },
    },
  });

  if (!employee || employee.approvalStatus !== "APPROVED") {
    return (
      <section className="staff-workforce-panel">
        <h2>Workforce profile</h2>
        <p>Your login is not linked to an approved employee record. Contact a manager to link your profile.</p>
      </section>
    );
  }

  return (
    <section className="staff-workforce-panel">
      <div className="staff-workforce-heading">
        <div>
          <span>MY WORKFORCE PROFILE</span>
          <h2>{employee.fullName}</h2>
          <p>{employee.jobTitle} | {employee.department.name} | {employee.staffId}</p>
        </div>
        <span className="staff-workforce-status">{employee.employmentStatus.replaceAll("_", " ")}</span>
      </div>
      <div className="staff-workforce-profile">
        <p><strong>Email:</strong> {employee.email || "Not provided"}</p>
        <p><strong>Phone:</strong> {employee.phone}</p>
        {employee.alternatePhone && <p><strong>Alternative:</strong> {employee.alternatePhone}</p>}
        <p><strong>Joined:</strong> {formatDate(employee.joiningDate)}</p>
        <p><strong>Manager:</strong> {employee.manager?.fullName ?? "Not assigned"}</p>
      </div>
      <StaffTaskActions
        tasks={employee.assignedTasks.map((task) => ({
          ...task,
          dueDate: task.dueDate?.toISOString() ?? null,
        }))}
      />
      <div className="staff-workforce-grid">
        <section>
          <h3>Recent attendance</h3>
          {employee.attendance.length === 0 ? <p>No attendance records yet.</p> : employee.attendance.slice(0, 8).map((record) => (
            <article key={record.date.toISOString()}>
              <strong>{formatDate(record.date)}</strong>
              <span>{record.status.replaceAll("_", " ")}</span>
            </article>
          ))}
        </section>
      </div>
      <section className="staff-workforce-reviews">
        <h3>Performance reviews</h3>
        {employee.performanceReviews.length === 0 ? <p>No reviews recorded yet.</p> : employee.performanceReviews.map((review) => (
          <article key={`${review.reviewDate.toISOString()}-${review.periodStart.toISOString()}`}>
            <strong>{formatDate(review.periodStart)} to {formatDate(review.periodEnd)}</strong>
            <span>Rating: {review.rating} / 5</span>
            {review.comments && <p>{review.comments}</p>}
            {review.goals && <p><strong>Goals:</strong> {review.goals}</p>}
          </article>
        ))}
      </section>
    </section>
  );
}
