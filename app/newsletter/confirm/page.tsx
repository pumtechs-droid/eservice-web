import { Suspense } from "react";

import ConfirmationAction from "../confirmation-actions";

type PageProps = {
  searchParams: Promise<{ token?: string | string[] }>;
};

async function ConfirmNewsletterContent({ searchParams }: PageProps) {
  const { token } = await searchParams;
  return (
    <ConfirmationAction
      token={token}
      action="/api/newsletter/confirm"
      buttonLabel="Confirm subscription"
      invalidMessage="This confirmation link is invalid or has expired. Subscribe again from the home page to receive a new link."
    />
  );
}

export default function ConfirmNewsletterPage({ searchParams }: PageProps) {
  return (
    <Suspense fallback={<p>Loading confirmation...</p>}>
      <ConfirmNewsletterContent searchParams={searchParams} />
    </Suspense>
  );
}
