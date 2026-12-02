
"use client";

import BrandLogo from "@/app/components/BrandLogo";
import styles from "./offline.module.css";

export default function OfflinePage() {
  return (
    <main className={styles.page}>
      <section className={styles.card}>
        <BrandLogo
          alt="E-SERVICE HUB & DIGITAL CYBER official logo"
          className={styles.logo}
        />

        <h1 className={styles.title}>You are Offline</h1>

        <p className={styles.description}>
          It looks like your internet connection is unavailable.
          Please reconnect to continue accessing E-SERVICE HUB
          & DIGITAL CYBER services.
        </p>

        <button
          onClick={() => window.location.reload()}
          className={styles.retry}
        >
          Try Again
        </button>

        <p className={styles.tagline}>
          QCE — Quality. Commitment. Excellence.
        </p>
      </section>
    </main>
  );
}
