import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import BrandLogo from "@/app/components/BrandLogo";
import styles from "../cms.module.css";

type Props = { params: Promise<{ slug: string }> };

export const instant = false;

export default async function CmsArticlePage({ params }: Props) {
  const { slug } = await params;
  const item = await prisma.cmsContent.findFirst({
    where: { slug, status: "PUBLISHED" },
  });
  if (!item) notFound();

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/cms" className={styles.brand}>
            <BrandLogo
              alt="E-SERVICE HUB & DIGITAL CYBER official logo"
              className={styles.logo}
            />
            <span className={styles.brandText}>
              E-SERVICE HUB <span className={styles.brandAccent}>NEWS</span>
            </span>
          </Link>
          <Link href="/" className={styles.homeLink}>← Home</Link>
        </div>
      </header>
      <article className={styles.article}>
        <Link href="/cms" className={styles.backLink}>← All updates</Link>
        <h1 className={styles.articleTitle}>{item.title}</h1>
        {item.publishedAt && (
          <p className={styles.articleDate}>
            {item.publishedAt.toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "long",
              year: "numeric",
            })}
          </p>
        )}
        {item.excerpt && <p className={styles.articleExcerpt}>{item.excerpt}</p>}
        <div className={styles.articleBody}>{item.body}</div>
      </article>
    </main>
  );
}
