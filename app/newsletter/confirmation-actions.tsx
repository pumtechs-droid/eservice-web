import Link from "next/link";

import styles from "./newsletter.module.css";
import { isNewsletterToken } from "@/lib/newsletter";

type Props = {
  token?: string | string[];
  action: "/api/newsletter/confirm" | "/api/newsletter/unsubscribe";
  buttonLabel: string;
  invalidMessage: string;
};

export default function ConfirmationAction({
  token,
  action,
  buttonLabel,
  invalidMessage,
}: Props) {
  const validToken = isNewsletterToken(token) ? token : null;

  return (
    <main className={styles.resultPage}>
      <section className={styles.resultCard}>
        <p className={styles.eyebrow}>E-SERVICE HUB &amp; DIGITAL CYBER</p>
        <h1>{validToken ? buttonLabel : "Link unavailable"}</h1>
        {validToken ? (
          <>
            <p>
              {action === "/api/newsletter/confirm"
                ? "Confirm your request to receive occasional company and service updates by email."
                : "Confirm that you want to stop receiving newsletter emails."}
            </p>
            <form action={action} method="post">
              <input type="hidden" name="token" value={validToken} />
              <button type="submit">{buttonLabel}</button>
            </form>
          </>
        ) : (
          <p>{invalidMessage}</p>
        )}
        <Link href="/">Return to E-SERVICE HUB</Link>
      </section>
    </main>
  );
}
