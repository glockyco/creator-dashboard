# Creator Dashboard

Single-tenant SvelteKit app on Cloudflare Workers, fronted by Cloudflare Access. Production is `https://dashboard.glockyco.com`. The app uses D1, a queue and an hourly fetcher cron. Overview, Activity and Issues are dashboard surfaces. GitHub, Search Console and Cloudflare Analytics are native links, not collectors.

## Setup

- `flake.nix` pins Node and pnpm. `.envrc` enters that shell through direnv and exports the Workers deploy token with `use cloudflare_workers`; without direnv, run `nix develop` and authenticate Wrangler yourself. Every command below assumes the shell. `.github/workflows/ci.yml` pins Node separately; keep both in step.
- `pnpm install`. A worktree needs its own install too. Never link its `node_modules` to another checkout.
- Populate `.dev.vars` from `.dev.vars.example`. Local scripts read it: the Steam key for connector smoke runs and fixture capture, and the Access service token for `verify:deploy`. Local preview and e2e blank the Discord webhook so they never post to the real channel. Cloudflare's secret store is write-only (`wrangler secret list` returns names only); if `.dev.vars` is lost, recover from source-of-truth consoles.
- Run `pnpm dev:setup` to migrate and seed local D1 before starting `pnpm dev`.

## Dev loop

- Use seeded D1 for ordinary local work. Run `pnpm dev` for Vite HMR. `src/hooks.server.ts` skips the Access JWT under `$app/environment#dev`. The production bundle always validates it.
- Use `pnpm preview:local` for changes to auth, queues or other Worker behavior. It runs `workerd` with JWKS and an auth-injecting proxy, without HMR.
- `pnpm dev` and `pnpm migrate:local` share `.wrangler/state/v3`. The Worker preview uses separate data in `.tmp/preview-wrangler`.

## Tests

- Run the affected Vitest tests with `pnpm test <file>`. `pnpm check` checks Svelte and TypeScript. `pnpm lint` checks formatting and ESLint.
- `nix flake check` builds the dev shell.
- Unit tests mock D1 with a `{ prepare, bind, all, first }` stub. Tests whose SQL matters run it against the real migrations with `src/lib/server/db/test-d1.ts`, an in-memory SQLite stand-in. Do not spin up real `wrangler d1` from unit tests.
- `pnpm test:e2e` authenticates via `e2e/support/access-auth.ts` against the local preview's JWKS. Start the preview harness first.

## Deploy

- Ask before deploying, applying `migrate:remote` or writing a remote backfill because they change production state. Ask before triggering live collection or retries, which can also post to Discord. Local builds and checks do not need approval.
- For an approved deployment, use `pnpm run deploy`. Preflight requires a clean working tree and the Worker's secret names to match exactly what the code reads. The command then runs `check`, `test` and `build` before migrating remote D1 and deploying the Worker. `pnpm deploy:worker` still migrates and deploys but skips preflight. `pnpm deploy` is pnpm's built-in command, not the deployment script.
- Before a destructive migration, back up D1 with `wrangler d1 export creator-dashboard --remote --output <file>` and rehearse on a copy: `wrangler d1 execute creator-dashboard --local --persist-to <dir> --file <file>`.
- After deploying, `pnpm verify:deploy` loads Overview, Activity, and Issues through Access with the service token in `.dev.vars`. It checks only that the pages render.
- Migrations are append-only. Add `migrations/000N_*.sql` rather than editing `migrations/0001_initial_schema.sql`.

## Collectors

- To add a source: add a record to `src/lib/sources/registry-data.ts`, add or reuse a fetcher in `src/lib/connectors/fetchers/` following `src/lib/connectors/README.md`, and give it a fixture and tests. Check it against the live upstream with `pnpm smoke:connectors --source <id> --strict`.
- `node --experimental-strip-types scripts/capture-fixture.ts <connector> --source-id <id>` records a live response as the connector's fixture. It redacts only emails, Steam IDs, and bearer tokens, so trim the result and review it for other personal data before committing.
- After a collection gap longer than the collector's lookback window, generate `.tmp/backfill-events.sql` locally with `pnpm backfill:events --source <id> --set lookbackDays=<n>`. Review its `INSERT OR IGNORE` statements before asking to apply them with `wrangler d1 execute creator-dashboard --remote --file .tmp/backfill-events.sql`.

## Layout

- `src/routes/` holds SvelteKit routes, with `+page.server.ts` loaders and `+server.ts` endpoints.
- Access D1 only in `src/lib/server/`, never from `.svelte` files or client modules.
- `src/lib/sources/registry-data.ts` lists retained sources, not native destinations.
- `src/lib/connectors/fetchers/<source>.ts` holds one fetcher per retained source, paired with fixtures and tests.
- `src/lib/server/orchestration/` contains the cron, dispatcher, `FETCHER_QUEUE` consumer, persistence and incident transitions.
- `src/lib/server/performance.ts`, `activity.ts` and `incidents/` hold focused D1 read models. Cumulative gains require eligible baseline captures.

## Conventions

- Svelte 5 runes (`$state`, `$derived`, `$props`, `$effect`). Do not reintroduce `export let` or `<script>`-level `let` reactivity.
- External links open in the same tab. Do not add `target` or open windows from code.
- `.gitattributes` enforces LF line endings. Use `git ls-files --eol` when diagnosing content hash differences.
- Commits follow `skill://commit-policy`.
