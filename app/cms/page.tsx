import Link from "next/link";
import { prisma } from "@/lib/prisma";
import BrandLogo from "@/app/components/BrandLogo";
import styles from "./cms.module.css";

export const instant = false;

export default async function CmsIndexPage() {
  const content = await prisma.cmsContent.findMany({
    where: { status: "PUBLISHED" },
    orderBy: { publishedAt: "desc" },
  });

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand}>
            <BrandLogo
              alt="E-SERVICE HUB & DIGITAL CYBER official logo"
              className={styles.logo}
            />
            <span className={styles.brandText}>
              E-SERVICE HUB{" "}
              <span className={styles.brandAccent}>&amp; DIGITAL CYBER</span>
            </span>
          </Link>
          <Link href="/" className={styles.homeLink}>← Home</Link>
        </div>
      </header>
      <section className={styles.content}>
        <p className={styles.eyebrow}>NEWS &amp; UPDATES</p>
        <h1 className={styles.title}>Latest from E-SERVICE HUB</h1>
        <div className={styles.grid}>
          {content.map((item) => (
            <Link key={item.id} href={`/cms/${item.slug}`} className={styles.card}>
              <h2 className={styles.cardTitle}>{item.title}</h2>
              {item.excerpt && <p className={styles.excerpt}>{item.excerpt}</p>}
              {item.publishedAt && (
                <p className={styles.date}>
                  {item.publishedAt.toLocaleDateString("en-GB")}
                </p>
              )}
            </Link>
          ))}
          {content.length === 0 && (
            <p className={styles.empty}>No published content yet.</p>
          )}
        </div>
      </section>
    </main>
  );
}
