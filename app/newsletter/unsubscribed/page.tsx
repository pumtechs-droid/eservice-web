import Link from "next/link";

import styles from "../newsletter.module.css";

export default function NewsletterUnsubscribedPage() {
  return (
    <main className={styles.resultPage}>
      <section className={styles.resultCard}>
        <p className={styles.eyebrow}>E-SERVICE HUB &amp; DIGITAL CYBER</p>
        <h1>You are unsubscribed</h1>
        <p>You will no longer receive newsletter emails from us.</p>
        <Link href="/">Return to E-SERVICE HUB</Link>
      </section>
    </main>
  );
}
