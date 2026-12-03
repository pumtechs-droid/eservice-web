import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import BrandLogo from "@/app/components/BrandLogo";
import styles from "../system-pages.module.css";

export const instant = false;

export default async function AnalyticsPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  const admin = await prisma.adminUser.findUnique({ where: { id: session.id }, select: { role: true, isActive: true } });
  if (!admin || !admin.isActive) redirect("/admin/login");
  if (!hasPermission(admin.role, "analytics:read")) redirect("/admin/dashboard");

  const [requests, customers, quotations, payments, staff] = await Promise.all([
    prisma.serviceRequest.count(),
    prisma.customer.count(),
    prisma.serviceQuotation.count(),
    prisma.payment.aggregate({ _sum: { amount: true }, where: { status: "CONFIRMED" } }),
    prisma.adminUser.count({ where: { isActive: true } }),
  ]);

  const cards = [
    ["Service requests", requests],
    ["Customers", customers],
    ["Quotations", quotations],
    ["Active staff", staff],
  ];

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <header className={styles.header}>
          <BrandLogo
            alt="E-SERVICE HUB & DIGITAL CYBER official logo"
            className={styles.logo}
          />
          <div>
            <Link href="/admin/dashboard" className={styles.backLink}>← Dashboard</Link>
            <h1 className={styles.title}>Analytics &amp; Reports</h1>
          </div>
        </header>
        <div className={styles.cards}>
          {cards.map(([label, value]) => (
            <article key={String(label)} className={styles.card}>
              <p className={styles.cardLabel}>{label}</p>
              <strong className={styles.cardValue}>{String(value)}</strong>
            </article>
          ))}
        </div>
        <article className={styles.section}>
          <p className={styles.cardLabel}>Confirmed payment value</p>
          {hasPermission(admin.role, "finance:manage") ? (
            <strong className={styles.cardValue}>
              KES {Number(payments._sum.amount ?? 0).toLocaleString("en-KE", { minimumFractionDigits: 2 })}
            </strong>
          ) : <p>Financial figures are restricted to authorised finance roles.</p>}
        </article>
      </div>
    </main>
  );
}
