# STARPOP — K-pop Photocard Gacha

Premium K-pop photocard gacha website. Static HTML, CSS and JavaScript on Cloudflare Pages, with a Pages Function proxy to the Kpoprs API. No login, no backend database, no payments.

## Features

- Premium homepage with live hero artwork, featured photocard banner, gacha room and collection preview.
- Free Pull 1 and Pull 10 with animated card reveals (staggered for Pull 10) and a result summary.
- Rarity system: N 70%, R 20%, SR 8%, SSR 2%. Every rarity has its own frame, badge and glow.
- Collection page with search, rarity filters, five sort options, duplicate counts, statistics and empty states.
- History page with pull type, date and time, obtained cards, rarity and confirmed clear.
- Photocard detail modal with original artwork, source link, copies owned and collection dates.
- Responsive mobile-first layout with bottom navigation; respects `prefers-reduced-motion`.
- All photocard data and images come from the live Kpoprs API through `/api/media`. No mock cards are used.

## Data and persistence

- API proxy: `functions/api/media.js` → `https://kpoprs-api.mlvv.workers.dev/media`.
- localStorage keys: `starpop-gacha-pool-v1`, `starpop-gacha-collection-v1`, `starpop-gacha-history-v1`.
- If the API fails, STARPOP shows a clear error and a controlled Retry button. If a saved pool exists, it is used and clearly labelled as saved cards. No fake cards are generated.

## Local development

No dependencies or build step are needed. Run `python -m http.server 8000` and open the site, or use `npx wrangler pages dev .` to include the `/api/media` Function.

Optional checks:

- `npm run lint` — syntax and structure checks.
- `npm test` — Node unit tests for rarity odds, data sanitising, stats, filters and history.
- `npm run build` — verifies the static production bundle is ready.

## Deployment

Push to `main`. GitHub Actions (`.github/workflows/deploy.yml`) deploys the repository root to Cloudflare Pages project `starpop-next` (`https://starpop-next.pages.dev/`) using the existing `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` secrets. The old `starpop-dwi` project is kept as the retirement page.
