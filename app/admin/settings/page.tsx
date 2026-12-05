import Link from "next/link";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getAdminSession } from "@/lib/auth";
import BrandLogo from "@/app/components/BrandLogo";
import {
  getTransactionalEmailProviderLabel,
  isTransactionalEmailConfigured,
} from "@/lib/email";
import { MPESA_TILL_NUMBER } from "@/lib/payment-config";
import { hasPermission } from "@/lib/authorization";
import styles from "../system-pages.module.css";

export const instant = false;

export default async function AdminSettingsPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  const admin = await prisma.adminUser.findUnique({ where: { id: session.id }, select: { role: true, isActive: true, fullName: true, email: true } });
  if (!admin || !admin.isActive) redirect("/admin/login");
  if (!hasPermission(admin.role, "settings:manage")) redirect("/admin/dashboard");

  const primarySuperAdmin = await prisma.adminUser.findFirst({
    where: { role: "SUPER_ADMIN", isActive: true },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { email: true },
  });
  const mailConfigured = isTransactionalEmailConfigured();
  const integrationStatus = [
    ["Database", Boolean(process.env.DATABASE_URL), "PostgreSQL"],
    ["Transactional email", mailConfigured, getTransactionalEmailProviderLabel()],
    [
      "Super-admin alerts",
      mailConfigured && Boolean(primarySuperAdmin),
      primarySuperAdmin?.email ?? "No active Super Admin account",
    ],
    ["Notification retries", Boolean(process.env.CRON_SECRET), "Daily Vercel Cron"],
    ["Password reset URL", Boolean(process.env.APP_URL?.trim()), "APP_URL public origin"],
    ["M-Pesa Till", true, `Till ${MPESA_TILL_NUMBER}`],
    [
      "M-Pesa",
      Boolean(
        process.env.MPESA_CONSUMER_KEY?.trim() &&
          process.env.MPESA_CONSUMER_SECRET?.trim() &&
          process.env.MPESA_SHORTCODE?.trim() &&
          process.env.MPESA_PASSKEY?.trim() &&
          process.env.MPESA_CALLBACK_URL?.trim()
      ),
      "Daraja credentials and callback URL",
    ],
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
            <h1 className={styles.title}>System Settings</h1>
          </div>
        </header>
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Administrator</h2>
          <dl className={styles.details}>
            <div><dt>Name</dt><dd>{admin.fullName}</dd></div>
            <div><dt>Email</dt><dd>{admin.email}</dd></div>
          </dl>
        </section>
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Integration Status</h2>
          <div className={styles.integrationList}>
            {integrationStatus.map(([label, configured, provider]) => (
              <div key={String(label)} className={styles.integrationRow}>
                <div>
                  <strong>{label}</strong>
                  <p className={styles.integrationDetail}>{provider}</p>
                </div>
                <span
                  className={`${styles.integrationStatus} ${
                    configured ? styles.configured : styles.missing
                  }`}
                >
                  {configured ? "Configured" : "Action required"}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
