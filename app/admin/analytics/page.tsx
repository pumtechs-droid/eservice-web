import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import BrandLogo from "@/app/components/BrandLogo";
import AnalyticsExports, { type AnalyticsReport } from "./AnalyticsExports";
import styles from "./analytics.module.css";

export const instant = false;

type MonthlyCount = { month: Date; total: number };
type ChartItem = { label: string; value: number };

function displayStatus(status: string) {
  return status.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatCurrency(value: number) {
  return `KES ${value.toLocaleString("en-KE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function toMonthlySeries(rows: MonthlyCount[]): ChartItem[] {
  const valuesByMonth = new Map(
    rows.map((row) => [new Date(row.month).toISOString().slice(0, 7), Number(row.total)]),
  );
  const now = new Date();

  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + index, 1));
    const key = date.toISOString().slice(0, 7);
    return {
      label: date.toLocaleDateString("en", { month: "short", timeZone: "UTC" }),
      value: valuesByMonth.get(key) ?? 0,
    };
  });
}

function LineChart({ items, label }: { items: ChartItem[]; label: string }) {
  const max = Math.max(1, ...items.map((item) => item.value));
  const points = items.map((item, index) => {
    const x = 30 + (index * 540) / Math.max(1, items.length - 1);
    const y = 160 - (item.value / max) * 130;
    return `${x},${y}`;
  });

  return (
    <div className={styles.lineChart}>
      <svg viewBox="0 0 600 190" role="img" aria-label={label} preserveAspectRatio="none">
        {[30, 95, 160].map((y) => (
          <line key={y} x1="30" x2="570" y1={y} y2={y} className={styles.gridLine} />
        ))}
        <polyline points={points.join(" ")} className={styles.line} />
        {points.map((point, index) => {
          const [cx, cy] = point.split(",");
          return <circle key={items[index].label} cx={cx} cy={cy} r="4" className={styles.point} />;
        })}
      </svg>
      <div className={styles.chartLabels}>
        {items.map((item) => <span key={item.label}>{item.label}</span>)}
      </div>
    </div>
  );
}

function BarChart({ items, emptyText }: { items: ChartItem[]; emptyText: string }) {
  if (items.length === 0) return <p className={styles.empty}>{emptyText}</p>;
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <div className={styles.barChart}>
      {items.map((item) => (
        <div className={styles.barRow} key={item.label}>
          <span className={styles.barLabel}>{item.label}</span>
          <div className={styles.barTrack}>
            <span className={styles.bar} style={{ width: `${Math.max(1, (item.value / max) * 100)}%` }} />
          </div>
          <strong className={styles.barValue}>{item.value.toLocaleString("en-KE")}</strong>
        </div>
      ))}
    </div>
  );
}

export default async function AnalyticsPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { role: true, isActive: true },
  });
  if (!admin || !admin.isActive) redirect("/admin/login");
  if (!hasPermission(admin.role, "analytics:read")) redirect("/admin/dashboard");

  const canViewOperations = hasPermission(admin.role, "requests:manage");
  const canViewWorkforce = hasPermission(admin.role, "workforce:read");
  const canViewFinance = hasPermission(admin.role, "finance:manage");
  const now = new Date();
  const monthlyStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const attendanceStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const attendanceEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  const [operations, workforce, finance] = await Promise.all([
    canViewOperations
      ? (async () => {
          const [requests, activeRequests, completedRequests, customers, requestStatuses, requestsByDepartment, monthlyRequests, ratings] =
            await Promise.all([
              prisma.serviceRequest.count(),
              prisma.serviceRequest.count({
                where: { status: { in: ["UNDER_REVIEW", "QUOTED", "AWAITING_PAYMENT", "IN_PROGRESS"] } },
              }),
              prisma.serviceRequest.count({ where: { status: "COMPLETED" } }),
              prisma.customer.count(),
              prisma.serviceRequest.groupBy({ by: ["status"], _count: { _all: true } }),
              prisma.serviceRequest.groupBy({ by: ["department"], _count: { _all: true } }),
              prisma.$queryRaw<MonthlyCount[]>`
                SELECT date_trunc('month', "createdAt") AS "month", COUNT(*)::int AS "total"
                FROM "ServiceRequest"
                WHERE "createdAt" >= ${monthlyStart}
                GROUP BY 1
                ORDER BY 1
              `,
              prisma.customerRating.aggregate({ _avg: { rating: true }, _count: { _all: true } }),
            ]);

          return {
            requests,
            activeRequests,
            completedRequests,
            customers,
            requestStatuses: requestStatuses.map((row) => ({
              label: displayStatus(row.status),
              value: row._count._all,
            })),
            requestsByDepartment: requestsByDepartment
              .map((row) => ({ label: row.department, value: row._count._all }))
              .sort((a, b) => b.value - a.value)
              .slice(0, 6),
            monthlyRequests: toMonthlySeries(monthlyRequests),
            averageRating: Number(ratings._avg.rating ?? 0),
            ratingCount: ratings._count._all,
          };
        })()
      : Promise.resolve(null),
    canViewWorkforce
      ? (async () => {
          const [
            activeEmployees,
            pendingApprovals,
            employeeStatuses,
            departmentCounts,
            taskStatuses,
            attendanceStatuses,
            reviews,
          ] = await Promise.all([
            prisma.employee.count({ where: { approvalStatus: "APPROVED", employmentStatus: "ACTIVE" } }),
            prisma.employee.count({ where: { approvalStatus: "PENDING" } }),
            prisma.employee.groupBy({
              by: ["employmentStatus"],
              where: { approvalStatus: "APPROVED" },
              _count: { _all: true },
            }),
            prisma.employee.groupBy({
              by: ["departmentId"],
              where: { approvalStatus: "APPROVED" },
              _count: { _all: true },
            }),
            prisma.staffTask.groupBy({ by: ["status"], _count: { _all: true } }),
            prisma.attendance.groupBy({
              by: ["status"],
              where: { date: { gte: attendanceStart, lt: attendanceEnd } },
              _count: { _all: true },
            }),
            prisma.performanceReview.aggregate({ _avg: { rating: true }, _count: { _all: true } }),
          ]);
          const departments = await prisma.department.findMany({
            where: { id: { in: departmentCounts.map((row) => row.departmentId) } },
            select: { id: true, name: true },
          });
          const departmentNames = new Map(departments.map((department) => [department.id, department.name]));

          return {
            activeEmployees,
            pendingApprovals,
            employeeStatuses: employeeStatuses.map((row) => ({
              label: displayStatus(row.employmentStatus),
              value: row._count._all,
            })),
            employeesByDepartment: departmentCounts
              .map((row) => ({
                label: departmentNames.get(row.departmentId) ?? "Unlisted department",
                value: row._count._all,
              }))
              .sort((a, b) => b.value - a.value)
              .slice(0, 6),
            taskStatuses: taskStatuses.map((row) => ({
              label: displayStatus(row.status),
              value: row._count._all,
            })),
            attendanceStatuses: attendanceStatuses.map((row) => ({
              label: displayStatus(row.status),
              value: row._count._all,
            })),
            averageReview: Number(reviews._avg.rating ?? 0),
            reviewCount: reviews._count._all,
          };
        })()
      : Promise.resolve(null),
    canViewFinance
      ? (async () => {
          const [confirmedPayments, monthlyRevenue] = await Promise.all([
            prisma.payment.aggregate({
              _sum: { amount: true },
              _count: { _all: true },
              where: { status: "CONFIRMED" },
            }),
            prisma.$queryRaw<MonthlyCount[]>`
              SELECT date_trunc('month', "createdAt") AS "month", COALESCE(SUM("amount"), 0)::double precision AS "total"
              FROM "Payment"
              WHERE "createdAt" >= ${monthlyStart}
                AND "status" = 'CONFIRMED'::"PaymentStatus"
              GROUP BY 1
              ORDER BY 1
            `,
          ]);

          return {
            confirmedRevenue: Number(confirmedPayments._sum.amount ?? 0),
            confirmedPaymentCount: confirmedPayments._count._all,
            monthlyRevenue: toMonthlySeries(monthlyRevenue),
          };
        })()
      : Promise.resolve(null),
  ]);

  const metrics: AnalyticsReport["metrics"] = [];
  const chartSections: AnalyticsReport["sections"] = [];

  if (operations) {
    metrics.push(
      { label: "Service requests", value: operations.requests.toLocaleString("en-KE") },
      { label: "Active requests", value: operations.activeRequests.toLocaleString("en-KE") },
      { label: "Completed requests", value: operations.completedRequests.toLocaleString("en-KE") },
      { label: "Customers", value: operations.customers.toLocaleString("en-KE") },
      { label: "Customer service rating", value: `${operations.averageRating.toFixed(1)} / 5` },
    );
    chartSections.push(
      { title: "Requests by status", items: operations.requestStatuses.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Requests by department", items: operations.requestsByDepartment.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Monthly service requests", items: operations.monthlyRequests.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Customer ratings", items: [{ label: "Average rating out of 5", value: operations.averageRating.toFixed(1) }, { label: "Ratings submitted", value: String(operations.ratingCount) }] },
    );
  }

  if (workforce) {
    metrics.push(
      { label: "Active employees", value: workforce.activeEmployees.toLocaleString("en-KE") },
      { label: "Pending staff approvals", value: workforce.pendingApprovals.toLocaleString("en-KE") },
      { label: "Average performance review", value: `${workforce.averageReview.toFixed(1)} / 5` },
    );
    chartSections.push(
      { title: "Employees by status", items: workforce.employeeStatuses.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Employees by department", items: workforce.employeesByDepartment.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Staff tasks by status", items: workforce.taskStatuses.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Attendance this month", items: workforce.attendanceStatuses.map((item) => ({ ...item, value: String(item.value) })) },
      { title: "Performance reviews", items: [{ label: "Average review rating out of 5", value: workforce.averageReview.toFixed(1) }, { label: "Reviews completed", value: String(workforce.reviewCount) }] },
    );
  }

  if (finance) {
    metrics.push(
      { label: "Confirmed payment value", value: formatCurrency(finance.confirmedRevenue) },
      { label: "Confirmed payments", value: finance.confirmedPaymentCount.toLocaleString("en-KE") },
    );
    chartSections.push({
      title: "Confirmed payment value by month",
      items: finance.monthlyRevenue.map((item) => ({ label: item.label, value: formatCurrency(item.value) })),
    });
  }

  const generatedAt = now.toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });
  const report: AnalyticsReport = { generatedAt, metrics, sections: chartSections };

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <BrandLogo alt="E-SERVICE HUB & DIGITAL CYBER official logo" className={styles.logo} />
          <div className={styles.heading}>
            <Link href="/admin/dashboard" className={styles.backLink}>← Dashboard</Link>
            <h1 className={styles.title}>Analytics &amp; Reports</h1>
            <p className={styles.subtitle}>Live operating, finance and workforce insights for your authorised role.</p>
          </div>
        </header>

        <div className={styles.toolbar}>
          <div>
            <strong>Report period</strong>
            <span>Current totals and monthly trends for the last 12 months</span>
          </div>
          <AnalyticsExports report={report} />
        </div>

        <section className={styles.metrics} aria-label="Key indicators">
          {metrics.map((metric) => (
            <article key={metric.label} className={styles.metric}>
              <span>{metric.label}</span>
              <strong>{metric.value}</strong>
            </article>
          ))}
        </section>

        {operations && (
          <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <h2>Service operations</h2>
              <span>Monthly request volume and current workload</span>
            </div>
            <div className={styles.chartGrid}>
              <article className={styles.chartCard}>
                <h3>Requests over the last 12 months</h3>
                <LineChart items={operations.monthlyRequests} label="Service requests per month over the last 12 months" />
              </article>
              <article className={styles.chartCard}>
                <h3>Requests by status</h3>
                <BarChart items={operations.requestStatuses} emptyText="No requests recorded yet." />
              </article>
              <article className={styles.chartCard}>
                <h3>Requests by department</h3>
                <BarChart items={operations.requestsByDepartment} emptyText="No department data available yet." />
              </article>
              <article className={styles.chartCard}>
                <h3>Customer service rating</h3>
                <div className={styles.rating}>
                  <strong>{operations.averageRating.toFixed(1)}<small> / 5</small></strong>
                  <span>{operations.ratingCount.toLocaleString("en-KE")} customer ratings</span>
                </div>
              </article>
            </div>
          </section>
        )}

        {workforce && (
          <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <h2>Workforce performance</h2>
              <span>Approved employee records, tasks and current-month attendance</span>
            </div>
            <div className={styles.chartGrid}>
              <article className={styles.chartCard}>
                <h3>Employees by status</h3>
                <BarChart items={workforce.employeeStatuses} emptyText="No approved employee records yet." />
              </article>
              <article className={styles.chartCard}>
                <h3>Employees by department</h3>
                <BarChart items={workforce.employeesByDepartment} emptyText="No department data available yet." />
              </article>
              <article className={styles.chartCard}>
                <h3>Staff tasks by status</h3>
                <BarChart items={workforce.taskStatuses} emptyText="No staff tasks assigned yet." />
              </article>
              <article className={styles.chartCard}>
                <h3>Attendance this month</h3>
                <BarChart items={workforce.attendanceStatuses} emptyText="No attendance records for this month." />
              </article>
              <article className={styles.chartCard}>
                <h3>Performance reviews</h3>
                <div className={styles.rating}>
                  <strong>{workforce.averageReview.toFixed(1)}<small> / 5</small></strong>
                  <span>{workforce.reviewCount.toLocaleString("en-KE")} reviews completed</span>
                </div>
              </article>
            </div>
          </section>
        )}

        {finance && (
          <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <h2>Finance</h2>
              <span>Confirmed payments only</span>
            </div>
            <article className={styles.chartCard}>
              <h3>Confirmed payment value by month</h3>
              <LineChart
                items={finance.monthlyRevenue}
                label="Confirmed payment value by month"
              />
              <div className={styles.chartLabels}>
                {finance.monthlyRevenue.map((item) => (
                  <span key={item.label}>{formatCurrency(item.value)}</span>
                ))}
              </div>
            </article>
          </section>
        )}

        <p className={styles.generated}>Report data generated {generatedAt}</p>
      </div>
    </main>
  );
}
