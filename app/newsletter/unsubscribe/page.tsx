import { Suspense } from "react";

import ConfirmationAction from "../confirmation-actions";

type PageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

async function UnsubscribeNewsletterContent({
  searchParams,
}: PageProps) {
  const { token } = await searchParams;
  return (
    <ConfirmationAction
      token={token}
      action="/api/newsletter/unsubscribe"
      buttonLabel="Unsubscribe"
      invalidMessage="This unsubscribe link is invalid. If you still need help, contact our support team."
    />
  );
}

export default function UnsubscribeNewsletterPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<p>Loading unsubscribe form...</p>}>
      <UnsubscribeNewsletterContent searchParams={searchParams} />
    </Suspense>
  );
}
