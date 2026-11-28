# 3sixty

3sixty is a private scouting dashboard for website and design work. The Next.js application, scanner and search API run on Vercel. The production database is a dedicated Neon PostgreSQL resource connected to the project. Vercel Authentication protects the dashboard and API on every deployment.

## Using the feed

Filter listings by region, specialty or source. Opening a job or following its application, source or contact link moves it from the feed into Job history. Job history retains its title and source link after the listing expires. Bookmarks are managed separately. Use the apply or bid link to respond on the original platform. Listings that publish a recruiting contact also show an email, message or call action.

## Development

Install dependencies with `npm ci`. Supply `DATABASE_URL` for a development PostgreSQL database on Neon. Run `npm run db:migrate` to initialize its schema, then `npm run dev`. Run `npm run build` and `npm start` to test the production build.

## Production

Push to `main` to deploy the linked Vercel project. Apply schema changes to the production database before deploying the code that reads them. Configure the project with the Next.js framework preset and Vercel Authentication on all deployments. The storage connection stays in the server environment.

GitHub Actions calls the Vercel scanner at minutes 07, 22, 37 and 52 of every UTC hour. It also supports manual dispatch. The workflow sends the encrypted repository secret `THREESIXTY_VERCEL_AUTOMATION` in Vercel's automation header and verifies the resulting scan record. GitHub can delay scheduled runs.

`lib/scout/sources.ts` defines the API adapters, paging and refresh intervals. `lib/scout/model.ts` handles matching. `lib/scout/service.ts` handles ingestion, duplicate grouping, search and bookmarks. The source directory and scan history report refresh windows and provider failures.
