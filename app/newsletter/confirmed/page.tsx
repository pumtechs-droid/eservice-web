import Link from "next/link";

import styles from "../newsletter.module.css";

export default function NewsletterConfirmedPage() {
  return (
    <main className={styles.resultPage}>
      <section className={styles.resultCard}>
        <p className={styles.eyebrow}>E-SERVICE HUB &amp; DIGITAL CYBER</p>
        <h1>Subscription confirmed</h1>
        <p>
          You are subscribed to occasional company and service updates. You can
          unsubscribe from the link in any newsletter email.
        </p>
        <Link href="/">Return to E-SERVICE HUB</Link>
      </section>
    </main>
  );
}
