# Signaldesk

Signaldesk is a private dashboard for website and design opportunities. The scanner reads published JSON APIs, matches titles, skills and descriptions, and groups matching employer, title and location records. Each listing links to the source and shows the terms that triggered the match.

## Runtime

The app runs on Vinext and Cloudflare Workers with a D1 binding named `DB`. The database stores listings, bookmarks, source cursors, refresh times and scan reports. Run `npm ci`, then `npm run build` in this folder. For a fresh local database, run the following command before `npm run dev`.

```sh
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_typical_magus.sql
```

## Scheduled scan

The linked private Site is the destination. Obtain its current origin and service authorization through Sites `get_site` for the linked project. Send an empty `POST /api/scan` to that origin with the `OAI-Sites-Authorization` bearer header. Use the same header to read `GET /api/dashboard` and confirm that the scan is recorded. Keep access tokens in memory and exclude them from output.

An overlapping invocation coalesces with the existing run. Check the latest scan on a timeout before retrying. Each source observes its own refresh interval and HTTP retry window. Unavailable sources appear in the history, while successful sources commit independently. An open dashboard also checks for a due scan every 30 seconds.

The source directory specifies coverage and refresh intervals. Public employer boards contribute their listed vacancies. Freelancer searches include dedicated Squarespace and AI website queries plus older design-project pages. Directory backfills advance over successive runs. Published dates come from the directory. Location filters use provided locations, and budgets keep the original currency.

## Implementation

- `lib/scout/sources.ts` contains the directory adapters and their polling intervals.
- `lib/scout/model.ts` handles normalization and relevance.
- `lib/scout/service.ts` manages persistent state, search, bookmarks and scan history.
- `app/scout-desk.tsx` and `app/globals.css` implement the dashboard.
