# Website Deployment

## How It Works

**Push to `master` → live site in ~30 seconds. That's it.**

GitHub Actions automatically deploys to Cloudflare Pages on every push.
No manual commands. No wrangler. No Cloudflare dashboard.

## To Update the Website

```bash
cd ~/hazeydata.ai
# make your changes
git add .
git commit -m "describe what you changed"
git push
# done — check https://hazeydata.ai in ~30 seconds
```

## What Gets Published

Only `dist/` is deployed, never the repo root. `scripts/build-public-site.sh [out_dir]` builds `dist/` (gitignored) from `git ls-files`, so untracked files never ship. It excludes `.wrangler/`, `.github/`, `scripts/`, `docs/` (any depth), `tests/`, `migrations/`, `functions/`, `node_modules/`, `scheduled/`, `*.md`, `package*.json`, and dotfiles. `functions/` is compiled by wrangler from the repo root, not served as assets.

`scripts/check-deploy-files.py [dir]` (default `dist`) prints the files and exits 1 naming any forbidden path; `--list` only prints them. Tests: `python3 -m unittest tests/test_deploy_files.py`.

## Important

- **This is the ONLY website repo.** Don't look for website files anywhere else.
- The old `theme-park-crowd-report/web/` folder was removed (March 2026). It's gone. Don't recreate it.
- Deploy workflow: `.github/workflows/deploy.yml`
- Cloudflare secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) are GitHub repo secrets for the Graceland Cloudflare account. Which account, which token and its permissions: `docs/deploy-cloudflare.md`.
- Branch: `master` (not main)

## Domains

All of these serve from this repo:
- hazeydata.ai
- www.hazeydata.ai
- themeparkcrowdreport.com
- www.themeparkcrowdreport.com
- hazeydata.pages.dev

## Discord share page

`theme-park-crowd-report/discord.html` (served at `https://hazeydata.ai/theme-park-crowd-report/discord`) is the share URL for the TPCR Discord invite. discord.gg serves no `og:image`, so X shows a grey card; this page carries the OG/Twitter tags and image (`assets/tpcr-discord-card-1200x630.png`), then forwards browsers to `https://discord.gg/2Estr7sbP7` (meta refresh + JS, with a visible link). It must stay a plain 200 HTML page, never a 3xx, or crawlers never see the tags. It is `noindex` and not in `sitemap.xml`. `themeparkcrowdreport.com/discord` 301s here via the host redirect in `functions/_middleware.js`. Checked by `tests/test_discord_page.py`.

## Signup database

The workflow applies `migrations/0001_signups.sql` (tables `signups` and `signup_tags`) to the remote D1 `hazeydata-signups` before `pages deploy` (idempotent). After the deploy it verifies the `signups` table (`SELECT count(*) AS n FROM signups`) and that `GET /api/subscribe` returns 405 (the workflow never POSTs). These checks run after the deploy, so a failure flags a bad deploy but cannot roll it back. `CLOUDFLARE_API_TOKEN` needs **D1 Edit** in addition to Pages Edit (and Account Settings Read); see `docs/deploy-cloudflare.md`. 2026-10-24 incident: the table was missing, so every signup returned `error` and nothing was stored. Details and log reasons: `docs/signup.md`.

## Troubleshooting

**Site didn't update after push?**
1. Check GitHub Actions: https://github.com/hazeydata/hazeydata.ai/actions
2. If the run failed, check the logs. `Authentication error [code: 10000]` means the token can't see the Graceland account; see `docs/deploy-cloudflare.md`.
3. Manual deploy (emergency only): `cd ~/hazeydata.ai && bash scripts/build-public-site.sh && python3 scripts/check-deploy-files.py dist && CLOUDFLARE_API_TOKEN=$CLOUDFLARE_PAGES_TOKEN npx wrangler pages deploy dist --project-name=hazeydata --branch=master` (run from the repo root so `./functions` still deploys; the token must be scoped to the Graceland account, see `docs/deploy-cloudflare.md`)

## SSD product site

School Schedules Database sells at **https://schoolschedulesdatabase.com**. Paths under `/ssd` on this repo 301 there — do not rebuild a parallel funnel here.

## TPCR Daylight site and Trip Planner (TPCR-JAN-09, TPCR-JAN-01)

- Page: `theme-park-crowd-report/trip-planner/` (served at `/theme-park-crowd-report/trip-planner`).
- Pricing pages (`theme-park-crowd-report/pricing.html` and root `pricing.html`, with `/pricing.html` 301-redirecting to `/theme-park-crowd-report/pricing.html`) show the single `$29.99/yr` Trip Planner plan with no old tiers and no MAE. The Developer, Business and Enterprise API tiers live on `theme-park-crowd-report/api.html` (`/theme-park-crowd-report/api`), linked from the shared footer.
- All TPCR pages share the Daylight design system (`theme-park-crowd-report/tpcr-daylight.css`, `theme-park-crowd-report/blog/blog.css`, `theme-park-crowd-report/waitlist.js`) and the six live crowd labels (`Shortest waits`, `Short waits`, `Below average`, `Moderate waits`, `Long waits`, `Very long waits`) from `theme-park-crowd-report/year-view-data/distributions.json`.
- To swap the Home hero, edit the single `data-copy-slot="home.hero"` block in `theme-park-crowd-report/index.html`, which holds the headline and subhead. The Home meta, Open Graph and Twitter descriptions in the page head are separate and should be checked when the hero changes.
- The API Access page is restyled in Daylight with Fred's cuts: the "Full 730-day + rides" and "SLA + Support" claims were removed (Dec 31, 2026, card t5418s21689). It also omits the old claim "First API in the theme park data space." Otherwise, its API content is unchanged. The blog index notes that older archived posts grade forecasts with an earlier measure; archived post wording is unchanged.
- The Daylight design includes the ten older TPCR blog posts still served directly under root `/blog/` at their extensionless URLs. Those posts retain their own archived article text. Non-TPCR posts under root `/blog/` are unchanged.
- Browser sweep of every TPCR HTML file in a build, including legacy root URLs and redirects: `python3 scripts/sweep-tpcr.py <build_dir> <base_url> --output <result.json>`. It discovers pages from the build rather than a fixed inventory, renders each distinct destination at 390 px and 1280 px, and checks overflow, Daylight styling, footers, text contrast and JavaScript errors.
- The initial Trip Planner view shows the Walt Disney World example for Dec 8–12, 2026 from the Dec 6, 2026, 6:13 AM ET forecast snapshot (`theme-park-crowd-report/trip-planner/example-trip-forecast.json`). Changing dates or parks loads the published `theme-park-crowd-report/year-view-data/*.json` forecasts.
- Default and production builds set `previewCheckout: false` and remove the internal "Try test checkout" block from the built Trip Planner HTML. Only a build with the explicit flag `TPCR_PREVIEW=1` includes and shows that block; production builds for the master branch disable it even if that flag is set. Hidden elements also remain hidden through CSS. `tests/test_deploy_files.py` checks these build cases.
- Internal preview builds run `TPCR_PREVIEW=1 bash scripts/build-public-site.sh <out_dir>` and deploy to a non-master Cloudflare Pages preview branch (`--branch=<preview-branch>`).
- Test checkout endpoint `POST /api/trip-planner-checkout` reads only `STRIPE_TEST_SECRET_KEY` (`sk_test_...`) and `STRIPE_TEST_PRICE_ID` and refuses any non-test key.
- Waitlist posts `FormData` (`source=tpcr-trip-planner`) to `POST /api/subscribe`, which forwards to Beehiiv with `send_welcome_email: true` and tag `source=tpcr-trip-planner` in production, and runs as a no-email dry-run on `*.hazeydata.pages.dev` preview hosts when secrets/D1 are unbound. Home, both Pricing pages and both TPCR Subscribe pages use `theme-park-crowd-report/waitlist.js`; Trip Planner uses its own form handler. All treat `subscribed`, `pending_confirmation` and `already_subscribed` as success and show the same confirmation. `tests/trip-planner/waitlist-repeat.test.mjs` covers repeat sign-ups.
- Go-live item for Fred via chief: approve cancellation and refund terms before paid sales begin. Until then, Pricing and the Trip Planner omit cancellation and refund text, including the Trip Planner's cancellation FAQ. The site currently offers a waitlist only.
- The free Trip Planner chart prints each forecast WTI without identifying best days, including in its accessible label. Its blurred paid-answer card contains only decorative placeholders. The `?mock=ties` and `?mock=missing` chart states work only in internal preview builds.
