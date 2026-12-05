import Link from "next/link";
import { redirect } from "next/navigation";

import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import {
  defaultEmploymentDocumentTemplates,
  type EmploymentDocumentTemplateInput,
} from "@/lib/employment-documents";
import { prisma } from "@/lib/prisma";
import BrandLogo from "@/app/components/BrandLogo";
import OnboardingDocuments from "../OnboardingDocuments";
import styles from "../onboarding.module.css";

export const instant = false;

export default async function HRDocumentsPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");

  const admin = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: { isActive: true, role: true },
  });
  if (!admin?.isActive) redirect("/admin/login");
  if (!hasPermission(admin.role, "workforce:manage")) {
    redirect("/admin/dashboard");
  }

  const [savedTemplates, employees, documents] = await Promise.all([
    prisma.employeeDocumentTemplate.findMany({
      select: { documentType: true, title: true, content: true },
    }),
    prisma.employee.findMany({
      where: { approvalStatus: { not: "REJECTED" } },
      orderBy: { fullName: "asc" },
      take: 200,
      select: { id: true, fullName: true, staffId: true, email: true },
    }),
    prisma.employeeDocument.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        title: true,
        documentType: true,
        deliveryStatus: true,
        createdAt: true,
        employee: { select: { fullName: true, staffId: true } },
      },
    }),
  ]);

  const templates: EmploymentDocumentTemplateInput[] =
    defaultEmploymentDocumentTemplates.map((template) => {
      const saved = savedTemplates.find(
        (item) => item.documentType === template.documentType
      );
      return {
        documentType: template.documentType,
        title: saved?.title ?? template.title,
        content: saved?.content ?? template.content,
      };
    });

  return (
    <main className="admin-dashboard">
      <section className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-brand">
            <BrandLogo
              alt="E-SERVICE HUB & DIGITAL CYBER official logo"
              className="admin-brand-logo"
            />
            <div>
              <p>ADMINISTRATION / HUMAN RESOURCES</p>
              <h1>Onboarding documents</h1>
            </div>
          </div>
          <Link href="/admin/hr">Back to Employee Directory</Link>
        </header>

        <div className={styles.documentPage}>
          <OnboardingDocuments
            templates={templates}
            employees={employees}
            documents={documents.map((document) => ({
              ...document,
              createdAt: document.createdAt.toISOString(),
            }))}
          />
        </div>
      </section>
    </main>
  );
}
