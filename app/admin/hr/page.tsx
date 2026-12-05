import BrandLogo from "@/app/components/BrandLogo";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import WorkforceActions, {
  EmployeeRecordActions,
  type EmployeeOption,
  type LeaveOption,
} from "./WorkforceActions";
import { getAdminSession } from "@/lib/auth";
import { getRoleLabel, hasPermission } from "@/lib/authorization";
import { getEmployeePhotoSrc } from "@/lib/employee-photo";
import { prisma } from "@/lib/prisma";

type HRPageProps = {
  searchParams: Promise<{ q?: string; department?: string; status?: string }>;
};

const employmentStatuses = ["ACTIVE", "ON_LEAVE", "SUSPENDED", "INACTIVE"] as const;

function formatLabel(value: string) {
  return value.replaceAll("_", " ");
}

function formatDate(date: Date) {
  return date.toLocaleDateString("en-KE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join("");
}

async function HRPageContent({ searchParams }: HRPageProps) {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");

  const currentAdmin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      id: true,
      isActive: true,
      role: true,
      employee: { select: { id: true } },
    },
  });
  if (!currentAdmin || !currentAdmin.isActive) redirect("/admin/login");
  if (!hasPermission(currentAdmin.role, "workforce:read")) redirect("/admin/dashboard");

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const departmentId = params.department ?? "";
  const selectedStatus = params.status ?? "";
  const validStatus = employmentStatuses.includes(selectedStatus as (typeof employmentStatuses)[number])
    ? selectedStatus as (typeof employmentStatuses)[number]
    : undefined;
  const canManage = hasPermission(currentAdmin.role, "workforce:manage");
  const canManageTeam = hasPermission(currentAdmin.role, "workforce:team");
  const canApprove = hasPermission(currentAdmin.role, "workforce:approve");

  const teamScope = currentAdmin.role === "SUPERVISOR"
    ? { managerId: currentAdmin.employee?.id ?? "__no_team__" }
    : {};

  const baseWhere = { ...teamScope };
  const where = {
    ...baseWhere,
    ...(query
      ? {
          OR: [
            { fullName: { contains: query, mode: "insensitive" as const } },
            { staffId: { contains: query, mode: "insensitive" as const } },
            { email: { contains: query, mode: "insensitive" as const } },
            { jobTitle: { contains: query, mode: "insensitive" as const } },
          ],
        }
      : {}),
    ...(departmentId ? { departmentId } : {}),
    ...(validStatus ? { employmentStatus: validStatus } : {}),
  };
  const approvedScope = { ...baseWhere, approvalStatus: "APPROVED" as const };
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [
    employees,
    employeeStats,
    pendingHireRecords,
    departments,
    recentEmployees,
    pendingTasks,
    inProgressTasks,
    completedTasks,
    monthlyReviews,
    ratingSummary,
    pendingLeave,
    managers,
  ] = await Promise.all([
    prisma.employee.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true, staffId: true, fullName: true, email: true, phone: true,
        alternatePhone: true, photoUrl: true, jobTitle: true, departmentId: true,
        employmentStatus: true, employmentType: true, approvalStatus: true, joiningDate: true, managerId: true, notes: true,
        department: { select: { name: true } },
        manager: { select: { fullName: true } },
      },
    }),
    prisma.employee.groupBy({
      by: ["employmentStatus", "approvalStatus"],
      where: baseWhere,
      _count: { _all: true },
    }),
    prisma.employee.findMany({
      where: { ...baseWhere, approvalStatus: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 20,
      select: {
        id: true, staffId: true, fullName: true, email: true, phone: true,
        alternatePhone: true, photoUrl: true, jobTitle: true, departmentId: true,
        employmentStatus: true, employmentType: true, approvalStatus: true, joiningDate: true, managerId: true, notes: true,
        department: { select: { name: true } },
        manager: { select: { fullName: true } },
      },
    }),
    prisma.department.findMany({
      where: {
        isActive: true,
        ...(currentAdmin.role === "SUPERVISOR"
          ? {
              employees: {
                some: { ...teamScope, approvalStatus: "APPROVED" as const },
              },
            }
          : {}),
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        _count: {
          select: {
            employees:
              currentAdmin.role === "SUPERVISOR"
                ? {
                    where: {
                      ...teamScope,
                      approvalStatus: "APPROVED" as const,
                    },
                  }
                : true,
          },
        },
      },
    }),
    prisma.employee.findMany({
      where: baseWhere,
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { id: true, fullName: true, staffId: true, jobTitle: true, createdAt: true },
    }),
    prisma.staffTask.count({
      where: { status: "PENDING", employee: approvedScope },
    }),
    prisma.staffTask.count({
      where: { status: "IN_PROGRESS", employee: approvedScope },
    }),
    prisma.staffTask.count({
      where: { status: "COMPLETED", completedAt: { gte: monthStart }, employee: approvedScope },
    }),
    prisma.performanceReview.count({
      where: { reviewDate: { gte: monthStart }, employee: approvedScope },
    }),
    prisma.customerRating.aggregate({
      where: { employeeId: { not: null }, employee: approvedScope },
      _avg: { rating: true },
      _count: { rating: true },
    }),
    canApprove
      ? prisma.leaveRequest.findMany({
          where: {
            status: "PENDING",
            ...(currentAdmin.role === "SUPERVISOR"
              ? { employee: { managerId: currentAdmin.employee?.id ?? "__no_team__" } }
              : {}),
          },
          orderBy: { createdAt: "asc" },
          take: 10,
          select: {
            id: true, leaveType: true, startDate: true, endDate: true,
            employee: { select: { fullName: true } },
          },
        })
      : Promise.resolve([]),
    canManageTeam
      ? prisma.employee.findMany({
          where: {
            employmentStatus: "ACTIVE",
            approvalStatus: "APPROVED",
            ...(currentAdmin.role === "SUPERVISOR"
              ? { managerId: currentAdmin.employee?.id ?? "__no_team__" }
              : {}),
          },
          orderBy: { fullName: "asc" },
          select: { id: true, fullName: true, staffId: true },
        })
      : Promise.resolve([]),
  ]);

  const totalEmployees = employeeStats.reduce((total, row) => total + row._count._all, 0);
  const pendingApprovals = employeeStats
    .filter((row) => row.approvalStatus === "PENDING")
    .reduce((total, row) => total + row._count._all, 0);
  const approvedCount = (status: (typeof employmentStatuses)[number]) =>
    employeeStats
      .filter((row) => row.approvalStatus === "APPROVED" && row.employmentStatus === status)
      .reduce((total, row) => total + row._count._all, 0);
  const activeEmployees = approvedCount("ACTIVE");
  const employeesOnLeave = approvedCount("ON_LEAVE");
  const suspendedEmployees = approvedCount("SUSPENDED");
  const inactiveEmployees = approvedCount("INACTIVE");

  const employeeOptions: EmployeeOption[] = managers.map(({ id, fullName, staffId }) => ({
    id,
    fullName,
    staffId,
  }));
  const leaveOptions: LeaveOption[] = pendingLeave.map((leave) => ({
    id: leave.id,
    employeeName: leave.employee.fullName,
    leaveType: leave.leaveType,
    startDate: formatDate(leave.startDate),
    endDate: formatDate(leave.endDate),
  }));
  const roleLabel = getRoleLabel(currentAdmin.role);
  const averageRating = ratingSummary._avg.rating === null
    ? "Not rated"
    : `${ratingSummary._avg.rating.toFixed(1)} / 5`;

  return (
    <main className="admin-dashboard">
      <aside className="admin-sidebar">
        <Link href="/admin/dashboard" className="admin-sidebar-brand">
          <BrandLogo alt="E-SERVICE HUB & DIGITAL CYBER logo" className="admin-brand-mark" />
          <span><strong>E-SERVICE HUB</strong><small>ADMINISTRATION</small></span>
        </Link>
        <div className="admin-sidebar-section">
          <p className="admin-sidebar-heading">WORKSPACE</p>
          <Link href="/admin/dashboard" className="admin-sidebar-link">Dashboard</Link>
          <Link href="/admin/requests" className="admin-sidebar-link">Service requests</Link>
          <Link href="/admin/customers" className="admin-sidebar-link">Customers</Link>
          <p className="admin-sidebar-heading">MANAGEMENT</p>
          <Link href="/admin/hr" className="admin-sidebar-link active">Human resources</Link>
          {hasPermission(currentAdmin.role, "staff-accounts:manage") && (
            <Link href="/admin/staff" className="admin-sidebar-link">Staff accounts</Link>
          )}
          {hasPermission(currentAdmin.role, "finance:manage") && (
            <Link href="/admin/finance" className="admin-sidebar-link">Finance</Link>
          )}
          <Link href="/admin/analytics" className="admin-sidebar-link">Reports</Link>
        </div>
        <div className="admin-sidebar-bottom">
          <div className="admin-sidebar-user">
            <div className="admin-avatar">{session.email.charAt(0).toUpperCase()}</div>
            <div><strong>{session.email}</strong><small>{roleLabel}</small></div>
          </div>
          <form action="/api/admin/logout" method="POST">
            <button type="submit" className="admin-logout-button">Sign out</button>
          </form>
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <div><p>ADMINISTRATION / WORKFORCE</p><h1>Human resources</h1></div>
          <span>{roleLabel}</span>
        </header>

        <div className="admin-personnel-page">
          <div className="admin-personnel-heading">
            <div>
              <span className="admin-personnel-eyebrow">WORKFORCE MANAGEMENT</span>
              <h2>Staff directory</h2>
              <p>Manage employee records, approvals, assignments, attendance and performance.</p>
            </div>
            {canManage && (
              <div className="admin-personnel-heading-actions">
                <Link href="/admin/hr/documents" className="admin-personnel-add-button">Onboarding documents</Link>
                <Link href="/admin/hr/new" className="admin-personnel-add-button">Add employee</Link>
              </div>
            )}
          </div>

          <div className="admin-personnel-stats">
            {[
              ["Total employees", totalEmployees, "All staff records"],
              ["Active", activeEmployees, "Approved and working"],
              ["On leave", employeesOnLeave, "Current leave status"],
              ["Suspended", suspendedEmployees, "Temporarily suspended"],
              ["Inactive", inactiveEmployees, "Archived or inactive"],
              ["Departments", departments.length, "Active departments"],
              ["Hire approvals", pendingApprovals, "Waiting for a decision"],
              ["Tasks pending", pendingTasks, "Awaiting work"],
              ["In progress", inProgressTasks, "Currently being worked on"],
              ["Completed this month", completedTasks, "Tasks marked complete"],
              ["Monthly reviews", monthlyReviews, "Reviews recorded"],
              ["Customer rating", averageRating, `${ratingSummary._count.rating} employee ratings`],
            ].map(([label, value, description]) => (
              <article className="admin-personnel-stat" key={label}>
                <div><span>{label}</span><strong>{value}</strong><small>{description}</small></div>
              </article>
            ))}
          </div>

          {canManage && pendingApprovals > 0 && (
            <section className="admin-personnel-directory">
              <div className="admin-personnel-directory-heading">
                <div><h3>Pending hire approvals</h3><p>Review new employee records before they become active.</p></div>
                <span className="admin-personnel-count">{pendingApprovals} pending</span>
              </div>
              <div className="admin-personnel-list">
                {pendingHireRecords.map((employee) => (
                  <article className="admin-personnel-card" key={employee.id}>
                    <div className="admin-personnel-identity">
                      <h4>{employee.fullName}</h4>
                      <p>{employee.staffId} | {employee.email ?? "No email address"} | {employee.phone}</p>
                      <span>{employee.jobTitle} | {employee.department.name}</span>
                    </div>
                    <EmployeeRecordActions
                      employee={{
                        ...employee,
                        email: employee.email ?? "",
                        alternatePhone: employee.alternatePhone ?? "",
                        photoUrl: employee.photoUrl ?? "",
                        managerId: employee.managerId ?? "",
                        joiningDate: employee.joiningDate.toISOString().slice(0, 10),
                        notes: employee.notes ?? "",
                      }}
                      departments={departments}
                      managers={managers}
                      canManage={canManage}
                    />
                  </article>
                ))}
              </div>
              <p className="workforce-note">Showing the oldest 20 pending hires first.</p>
            </section>
          )}

          <section className="admin-personnel-directory">
            <div className="admin-personnel-directory-heading">
              <div><h3>Recently added</h3><p>The latest workforce records.</p></div>
            </div>
            {recentEmployees.length === 0 ? <p className="workforce-note">No employee records yet.</p> : (
              <div className="workforce-recent-list">
                {recentEmployees.map((employee) => (
                  <div key={employee.id}>
                    <strong>{employee.fullName}</strong>
                    <span>{employee.staffId} | {employee.jobTitle}</span>
                    <small>{formatDate(employee.createdAt)}</small>
                  </div>
                ))}
              </div>
            )}
          </section>

          {(canManageTeam || canApprove) && (
            <WorkforceActions
              employees={employeeOptions}
              pendingLeaveRequests={leaveOptions}
              canManage={canManage}
              canManageTeam={canManageTeam}
              canApprove={canApprove}
            />
          )}

          <section className="admin-personnel-directory">
            <div className="admin-personnel-directory-heading">
              <div><h3>Employee directory</h3><p>Names, contact information, status and reporting lines.</p></div>
              <span className="admin-personnel-count">{employees.length} shown of {totalEmployees}</span>
            </div>
            <form action="/admin/hr" method="GET" className="admin-personnel-filters">
              <input type="search" name="q" defaultValue={query} placeholder="Search name, staff ID, email or job title" aria-label="Search employees" />
              <select name="department" defaultValue={departmentId} aria-label="Filter by department">
                <option value="">All departments</option>
                {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
              </select>
              <select name="status" defaultValue={validStatus ?? ""} aria-label="Filter by employment status">
                <option value="">All statuses</option>
                {employmentStatuses.map((status) => <option key={status} value={status}>{formatLabel(status)}</option>)}
              </select>
              <button type="submit">Search</button>
              <Link href="/admin/hr">Clear</Link>
            </form>
            {employees.length === 0 ? <p className="workforce-note">No employees match these filters.</p> : (
              <div className="admin-personnel-list">
                {employees.map((employee) => {
                  const photoSrc = getEmployeePhotoSrc(employee.photoUrl);
                  return (
                    <article className="admin-personnel-card workforce-employee-card" key={employee.id}>
                      <div className="admin-personnel-avatar">
                        {photoSrc
                          ? <Image src={photoSrc} alt={employee.fullName} width={48} height={48} unoptimized />
                          : getInitials(employee.fullName)}
                      </div>
                      <div className="admin-personnel-identity">
                        <h4>{employee.fullName}</h4>
                        <p>{employee.staffId} | {employee.email ?? "No email address"} | {employee.phone}</p>
                        <span>{employee.alternatePhone || "No alternative phone"}</span>
                      </div>
                      <div className="admin-personnel-role"><span>{employee.jobTitle}</span></div>
                      <div className="admin-personnel-account-status">
                        <span className={`admin-personnel-status ${employee.employmentStatus === "ACTIVE" ? "active" : "inactive"}`}>
                          {formatLabel(employee.employmentStatus)}
                        </span>
                        {employee.approvalStatus !== "APPROVED" && <small>{formatLabel(employee.approvalStatus)} approval</small>}
                      </div>
                      <div className="admin-personnel-login"><small>DEPARTMENT</small><span>{employee.department.name}</span></div>
                      <div className="admin-personnel-registered"><small>REPORTING MANAGER</small><span>{employee.manager?.fullName || "Not assigned"}</span></div>
                      <div className="admin-personnel-registered"><small>JOINED</small><span>{formatDate(employee.joiningDate)}</span></div>
                      <EmployeeRecordActions
                        employee={{
                          ...employee,
                          email: employee.email ?? "",
                          alternatePhone: employee.alternatePhone ?? "",
                          photoUrl: employee.photoUrl ?? "",
                          managerId: employee.managerId ?? "",
                          joiningDate: employee.joiningDate.toISOString().slice(0, 10),
                          notes: employee.notes ?? "",
                        }}
                        departments={departments}
                        managers={managers}
                        canManage={canManage}
                      />
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {departments.length > 0 && (
            <section className="admin-personnel-directory">
              <div className="admin-personnel-directory-heading"><div><h3>Departments</h3><p>Active departments and employee totals.</p></div></div>
              <div className="workforce-recent-list">
                {departments.map((department) => (
                  <div key={department.id}><strong>{department.name}</strong><span>{department._count.employees} employees</span></div>
                ))}
              </div>
            </section>
          )}
        </div>
      </section>
    </main>
  );
}

export default function AdminHRPage({ searchParams }: HRPageProps) {
  return (
    <Suspense fallback={<main className="admin-dashboard"><section className="admin-main"><p>Loading workforce data...</p></section></main>}>
      <HRPageContent searchParams={searchParams} />
    </Suspense>
  );
}
