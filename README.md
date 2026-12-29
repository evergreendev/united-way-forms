# United Way pledge forms

This Next.js 14 application serves pledge forms and manages submissions. It requires a Node.js server, MySQL and an SMTP account.

## Configure the application

1. Install a supported Node.js LTS release and npm. Run `npm ci` from the project root with development dependencies available for the build.
2. Copy `.env.example` to `.env.local` for local development. In production, supply the same variables through the hosting environment at build and runtime. Keep credentials and database dumps outside Git and the source ZIP.
3. Set `NEXTAUTH_URL` to the public origin (for example, `https://pledge.example.org`). Generate `NEXTAUTH_SECRET` once per environment with `openssl rand -base64 32` and share it across instances. Changing it invalidates existing sessions.
4. Set the MySQL host, numeric port, database name, application user and password. The pool defaults to 10 connections per process.
5. Configure SMTP for invitations, password resets and submission emails. Before building, change `adminMail` in [app/services/aws-ses.ts](app/services/aws-ses.ts) from `noreply@unitedway.egmrc.com` to a sender authorized by the new provider. This sets From and Reply-To. The SMTP variables only configure the transport.

## Prepare MySQL

- **Existing installation.** Arrange restricted transfer of pledge and user data separately. Restore the backup into a separate database and verify the schema. Keep a rollback copy and plan a final sync for submissions made during migration.
- **Empty installation.** Create the database and import [init-db.sql](init-db.sql) into it. The script creates tables only. Arrange an administrator account and company/form records before testing.
- **Schema upgrades.** The initial schema already includes the pillar, archive and payment/contact fields. The scripts in `migrations/` add columns unconditionally. Compare `SHOW COLUMNS FROM form_entry;` with each script and apply only missing changes to older databases.

## Run and verify

For development, run `npm run dev` and open http://localhost:3000. Use test data and an SMTP sandbox.

For production, run `npm run build`, then run `npm start` under a process manager. The default port is 3000. Set `PORT` in the process environment to override it. Serve the app over HTTPS and configure the proxy to pass the validated public Host header. Account links in [app/db.ts](app/db.ts) use that host and always use HTTPS, including during local testing.

Before launch, remove the reset URL log (`console.log(tokenUrl)`) in the mail service so account tokens stay out of server logs. Review dependency updates before exposing the app publicly.

Test sign-in at `/auth/credentials-signin`, an invitation, a password reset and a sample pledge with a test mailbox. Confirm the submission appears under the right company and check its confirmation email.

On the entries page, **Export Excel** downloads an XLSX file using the current company filter. Entry Total Donations and the grand total are numeric USD amounts. Totals are rounded to cents before summing. Run the export regression checks with `node --test tests/entryExport.test.cjs`.
