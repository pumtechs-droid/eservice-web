import Link from "next/link";

import styles from "../newsletter.module.css";

export default function NewsletterTryAgainPage() {
  return (
    <main className={styles.resultPage}>
      <section className={styles.resultCard}>
        <p className={styles.eyebrow}>E-SERVICE HUB &amp; DIGITAL CYBER</p>
        <h1>Link unavailable</h1>
        <p>
          This link may have expired or already been used. Return to the home
          page or contact our support team for help.
        </p>
        <Link href="/">Return to E-SERVICE HUB</Link>
      </section>
    </main>
  );
}
