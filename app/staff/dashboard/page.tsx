import Link from "next/link";
import { redirect } from "next/navigation";
import CommunicationCenter from "@/app/components/CommunicationCenter";
import { getAdminSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
export const instant = false;

export default async function StaffDashboardPage() {
  const session = await getAdminSession();

  if (!session) redirect("/admin/login");
  if (session.role !== "STAFF") redirect("/admin/dashboard");

  const staff = await prisma.adminUser.findUnique({
    where: { id: session.id },
    select: {
      fullName: true,
      email: true,
      role: true,
      isActive: true,
    },
  });

  if (!staff || !staff.isActive || staff.role !== "STAFF") {
    redirect("/admin/login");
  }

  return (
    <main style={{
      minHeight: "100vh",
      background: "#f4f6fa",
      color: "#14233f",
      padding: "32px 20px",
    }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <header style={{
          background: "#061b42",
          color: "#fff",
          borderRadius: 16,
          padding: "28px",
          marginBottom: 24,
        }}>
          <p style={{ color: "#e5bd65", margin: "0 0 8px" }}>
            E-SERVICE HUB & DIGITAL CYBER
          </p>
          <h1 style={{ margin: "0 0 10px" }}>Staff Workspace</h1>
          <p style={{ margin: 0 }}>
            Welcome, {staff.fullName}. Your staff communication centre is below.
          </p>
        </header>

        <section style={{
          background: "#fff",
          borderRadius: 14,
          padding: 22,
          marginBottom: 24,
        }}>
          <h2 style={{ marginTop: 0 }}>Account information</h2>
          <p><strong>Name:</strong> {staff.fullName}</p>
          <p><strong>Email:</strong> {staff.email}</p>
          <p><strong>Role:</strong> {staff.role}</p>
        </section>

        <CommunicationCenter audience="staff" />

        <nav style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 16,
          marginTop: 24,
        }}>
          <form action="/api/admin/logout" method="post"><button type="submit">Sign out</button></form>
        </nav>
      </div>
    </main>
  );
}



