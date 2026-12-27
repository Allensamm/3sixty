# 3sixty

3sixty is an AI headhunter, sold as a SaaS. A user uploads a CV and their agent:

- **Hunts**: scans 517 verified company career boards (Greenhouse, Lever, Ashby, Workable, SmartRecruiters) plus the Remotive, Remote OK, Arbeitnow and Jobicy feeds. That is over 40,000 open roles, refreshed every six hours.
- **Matches**: scores each role against the CV on title, skills, location or remote fit, seniority and recency, and shows the reasons. Openings posted once per city are collapsed to one match.
- **Writes**: rewrites the CV and drafts cover letters with a "25-year headhunter" prompt (Claude), tailored to a specific role when asked. It never invents facts. Missing figures become placeholders, and the user gets coaching notes on what to fill in.
- **Applies**: autopilot prepares applications for matches above a score threshold, up to a daily cap. When a posting lists an application email and the user has opted in, the agent emails the cover letter and CV, with replies going to the user. Otherwise the user submits on the employer's page in one click.
- **Alerts**: keeps an activity feed, a notification bell and optional desktop notifications for new matches, strong matches, applications and CVs.
- **Signals**: freelancers list the services they offer, and the agent watches public Hacker News and Mastodon posts for people asking for those services.

**Trial**: 3 days with a delivery schedule of up to 100 roles: 15 on day one, then spread evenly to 100. If the user's niche is thin, the agent widens to good-but-not-perfect fits. **Paid plans** (Launch $20, Orbit $50 per 30 days) are paid by card through Bachs' hosted checkout and don't renew automatically.

The job-seeker app is **/jobs** (old link: /app). The original freelance-leads desk lives at **/gigs** (old link: /desk). /gigs is restricted to emails in `ADMIN_EMAILS`, and its APIs, including the Go functions, require an admin session or `CRON_SECRET`.

## Map

| Path | What |
| --- | --- |
| `app/(hq)/page.tsx` | Landing page |
| `app/(hq)/login`, `signup` | Auth (scrypt passwords, hashed session tokens, login throttling) |
| `app/(hq)/jobs/workspace.tsx` | The job-seeker app: Today, Matches, Applications, CV studio (expert review), Signals, Profile, Agent, Billing, Review queue |
| `app/(hq)/jobs/cv-local.ts`, `lib/hq/file-guard.ts`, `lib/hq/cv-intake.ts` | CV safety checks: in the browser before upload, then again on the server |
| `lib/hq/reviews.ts` | Human expert CV reviews (24-hour turnaround) and the reviewer queue |
| `app/(hq)/brand.tsx` | Orbit mark, radar, motion helpers (GSAP) |
| `app/api/hq/[...path]/route.ts` | SaaS API |
| `lib/hq/discovery.ts` + `companies.json` | Career-board scanner and the verified board registry |
| `lib/hq/match.ts` | Role scoring |
| `lib/hq/agent.ts` | Matching, trial-paced delivery, autopilot, cron entry point |
| `lib/hq/ai.ts` | Claude: CV reading, CV rewriting, cover letters |
| `lib/hq/profile.ts`, `cv-text.ts` | Fallback parser and templates. PDF, DOCX and TXT extraction |
| `lib/hq/signals.ts`, `payments.ts`, `mail.ts` | Service signals, payment records, Resend |
| `lib/hq/bachs.ts`, `app/api/bachs` | Card checkout, payment confirmation, webhook |
| `app/(hq)/admin`, `lib/hq/command.ts`, `problems.ts` | Admin: what needs attention, customers, payments, and errors customers hit |
| `db/postgres.ts` | Supabase connection (postgres.js) |
| `db/postgres.sql`, `db/hq.sql` | Schema: the desk tables, then the SaaS tables (RLS enabled on every table) |

## Setup

1. **Supabase**: create a project. Copy `.env.example` to `.env.local` and fill in `DATABASE_URL` (transaction pooler, port 6543) and `DIRECT_URL` (session pooler or direct, port 5432).
2. `npm ci`, then `npm run db:migrate`, then `npm run dev`.
3. Set the same variables in Vercel. At minimum you need `DATABASE_URL`, `CRON_SECRET` and `ADMIN_EMAILS`. Add `ANTHROPIC_API_KEY` for the AI writer, `RESEND_API_KEY` and `MAIL_FROM` for email applications, and `BACHS_SECRET_KEY` and `BACHS_WEBHOOK_SECRET` for card payments.
4. **Turn off Vercel Authentication** for production, so the public landing page and sign-up are reachable. /gigs stays protected by the admin check. Optional: `REVIEWER_EMAILS` for CV reviewers who shouldn't see /gigs.
5. Add the repository secret `THREESIXTY_CRON_SECRET` (same value as `CRON_SECRET`). The GitHub Action runs every 15 minutes, and Vercel Cron also runs a daily sweep from `vercel.json`.

On a fresh database, the first CV upload triggers a scan of the boards (about 30 seconds), so the first matches arrive immediately.

## Card payments (Bachs)

1. In the Bachs Developer Portal, create a secret key with `payments:read` and `payments:write`. Set it as `BACHS_SECRET_KEY`.
2. Under Webhooks, add `https://<your-domain>/api/bachs` with `checkout.completed` and `collection.succeeded`. Set its signing secret as `BACHS_WEBHOOK_SECRET`.
3. Test on a Vercel preview with `sk_sandbox_` credentials. Bachs refuses `localhost` return addresses, and the live site ignores sandbox keys.

The customer pays on Bachs' page, limited to cards. The return visit and the webhook both fetch the checkout from Bachs, check its amount and status, and activate the plan once. No database migration is needed.

## Earlier Grey bank transfers

New customers no longer see bank details. This stays in place for transfers already sent. Set `GREY_WEBHOOK_SECRET` in Vercel to the secret saved for the webhook in Grey Business. Subscribe to `transaction.received`. The endpoint is `https://3sixty-seven.vercel.app/api/grey`. The existing homepage webhook URL also accepts signed deliveries. Ordinary homepage visits open the landing page.

3sixty verifies Grey’s signature over the raw body and checks the completed USD deposit against the order amount. If Grey includes the checkout reference, a matching pending order activates automatically. Transfers without a matching checkout reference go to the admin payment queue.

Customers can also upload a private screenshot. For an unmatched payment, open Payments, compare the receipt with the actual deposit in Grey, and enter Grey’s transaction reference when confirming. A deposit can fund one order. Keep the old Flutterwave verification keys available while previous card checkouts are still settling.
