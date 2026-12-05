import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import BrandLogo from "@/app/components/BrandLogo";
import { getAdminSession } from "@/lib/auth";
import { hasPermission } from "@/lib/authorization";
import { prisma } from "@/lib/prisma";
import DocumentDetailActions from "../DocumentDetailActions";
import styles from "../../onboarding.module.css";

export const instant = false;

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function HRDocumentDetailPage({ params }: PageProps) {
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

  const { id } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    notFound();
  }

  const document = await prisma.employeeDocument.findUnique({
    where: { id },
    select: {
      id: true,
      title: true,
      content: true,
      documentType: true,
      deliveryStatus: true,
      employee: {
        select: { fullName: true, staffId: true, email: true },
      },
    },
  });
  if (!document) notFound();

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
              <h1>Employee document</h1>
            </div>
          </div>
          <Link href="/admin/hr">Back to Employee Directory</Link>
        </header>

        <div className={styles.documentPage}>
          <DocumentDetailActions
            documentId={document.id}
            title={document.title}
            content={document.content}
            deliveryStatus={document.deliveryStatus}
            recipientEmail={document.employee.email}
          />
          <p className={styles.deliveryNote}>
            {document.employee.fullName} ({document.employee.staffId})
            {" | "}
            {document.documentType.replaceAll("_", " ")}
          </p>
        </div>
      </section>
    </main>
  );
}
