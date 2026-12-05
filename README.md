This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

### Live portal access and official contacts

- Public website: https://eservice-web.vercel.app/
- Customer portal: https://eservice-web.vercel.app/customer/login
- Staff and administrator sign-in: https://eservice-web.vercel.app/admin/login
- CMS workspace: https://eservice-web.vercel.app/admin/cms (available to authorized administrators after sign-in)

Staff members and administrators use the team sign-in page with their assigned credentials. Do not share administrator credentials with customers.

Official support numbers for calls, SMS, and WhatsApp:

- +254 751 113 277
- +254 183 270 095

Customer payments include manual **Lipa na M-Pesa (Buy Goods and Services)** to Till **1966638**. Customers submit the M-Pesa confirmation code for administrator verification. Daraja STK Push requires separate credentials and a publicly reachable HTTPS callback URL.

### SMTP email, administrator alerts, and password recovery

All automated email is sent through SMTP. Resend and Google Apps Script are not used as providers or fallbacks.

Set these variables in the local `.env.local` file (or `.env`) and separately in the Vercel project environment:

- `SMTP_HOST` (required): SMTP server host.
- `SMTP_PORT` (required): integer port, normally `465` for implicit TLS or `587` for STARTTLS.
- `SMTP_USER` (required): SMTP authentication username.
- `SMTP_PASS` (required): SMTP password or app password. Keep it private and out of source control.
- `SMTP_FROM` (optional): verified sender address/name; defaults to `SMTP_USER`.
- `SMTP_SECURE` (optional): `true` for implicit TLS or `false` for STARTTLS. If omitted, port `465` enables TLS and other ports do not.
- `APP_URL` (required for administrator password reset and email logo URLs): canonical public application origin only, e.g. `https://your-production-domain` in production or `http://localhost:3000` locally. Production must use HTTPS.
- `CRON_SECRET` (required for scheduled notification retries): a long random secret used only by `/api/cron/notifications` as its Bearer authorization value.

The local files are loaded by Next.js and must remain untracked. Configure Production and Preview variables separately in Vercel; local `.env*` values are not automatically deployed. Redeploy after changing hosted environment variables. Do not paste SMTP credentials or `CRON_SECRET` into chat.

The application considers an email accepted only after SMTP accepts the recipient. This does not confirm delivery to the recipient's mailbox. Administrator alerts and password recovery resolve the active Super Admin account from the database; operational notices are also routed to active administrator and approved, linked HR/finance staff accounts. Failed, explicitly rejected messages remain available for retry by the scheduled cron job.

### Newsletter subscriptions and AI assistant

The public newsletter form uses double opt-in through the existing SMTP setup. A subscription stays pending until the recipient confirms, and confirmation links expire after 24 hours. Confirmation emails include an unsubscribe link. SMTP and `APP_URL` must be configured for signup confirmations to work; subscriber addresses are not sent to an advertising platform.

The public AI assistant uses Google Gemini from a server-side route. Set `GEMINI_API_KEY` privately in local `.env.local` and in the appropriate Vercel environment; optionally set `GEMINI_MODEL` (defaults to `gemini-4-neon`). Never prefix the key with `NEXT_PUBLIC_` or commit it. The assistant receives only the conversation and the public service/contact context, has no access to customer, request, payment, or staff records, and conversations are not stored by the application. Visitors are warned not to submit personal or account information.

### Daraja STK Push

Configure these values in the local environment and in the appropriate Vercel environment before enabling STK Push:

- `MPESA_CONSUMER_KEY`
- `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`
- `MPESA_PASSKEY`
- `MPESA_CALLBACK_URL` (public HTTPS URL ending in `/api/payments/mpesa/callback`)
- `MPESA_ENVIRONMENT` (`sandbox` by default, or `production`)

The callback must match a pending STK transaction and its stored merchant request ID. Before changing payment or service-request status, the server also checks the transaction through Daraja's STK Query API and validates the callback amount, phone number, and receipt. Provider credentials and a reachable callback are required; do not mark payments confirmed manually through callback requests or treat local configuration presence as proof of live payment delivery.

### Private staff photo uploads

Staff profile photos are uploaded directly to a **private Vercel Blob store**. Create a private Blob store connected to this Vercel project and add `BLOB_READ_WRITE_TOKEN` to the Production environment. Add the same variable to Development if local uploads are needed. Do not commit or share the token. The HR photo picker accepts JPG, PNG, and WebP files, center-crops and resizes them to 512 × 512 WebP, then stores them privately.

Vercel Production deployments apply pending SQL migrations with `prisma migrate deploy` before building the app, using the Production `DATABASE_URL`. Preview and local builds do not run migrations. For manual migration work, run `npx prisma migrate deploy --config prisma7.config.ts` only after verifying the configured database target. Never paste API keys, shared secrets, or database URLs into chat or source control.

### Mandatory password change and initial administrator access

All existing administrator and customer accounts are required to change their password at their next sign-in. New accounts are also required to change their password before accessing a portal. The new password must be between 8 and 128 characters; protected pages and APIs remain unavailable until the change is complete.

Before deploying the password-change update:

1. In Vercel Production, privately set `INITIAL_ADMIN_PASSWORD` to a unique temporary password of at least 12 characters. Do not use `1234`. The bootstrap sign-in is limited to the super administrator email in `INITIAL_ADMIN_EMAIL` (defaults to `aylatechs.hub@gmail.com`) and only works while that account is required to change its password.
2. Deploy the application. Its Production build applies pending migrations before the app build. Sign in with the designated super administrator email and temporary password, then choose a new password.
3. Remove `INITIAL_ADMIN_PASSWORD` from Vercel and redeploy. The bootstrap password is already disabled after the account's password change, but should not be retained as a deployment secret.

Staff accounts continue to use their assigned temporary credentials and are forced to choose a new password on first sign-in. Do not share temporary passwords through public channels.

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
