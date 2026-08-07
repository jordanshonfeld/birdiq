# BirdIQ

BirdIQ combines a shared Daily BirdIQ Challenge with local-first regional bird
identification practice.

The daily challenge gives every player the same persisted set of ten birds for
their browser-local calendar day: seven from North America and three from other
continents. Every question pairs a frozen licensed photograph with a ten-second
soundbite, requires a written common-name answer, and allows unlimited audio
replay but no skips. One run is stored per challenge and browser profile.
Completed results produce a spoiler-free two-row sharing grid and lightweight
challenge-only statistics.

Custom practice remains adaptive and region-specific. It supports
multiple-choice, typed recall, and species-to-media matching across six broad US
regions or one deduplicated All Regions study pack. Daily answers never enter
practice attempt or species statistics.

Questions with unclear media can be skipped. Skips advance the session but are never saved as attempts and do not affect review counts or accuracy.

## Local setup

Requirements: Node.js 22.13 or newer and npm.

```bash
nvm use
npm install
npm run dev
```

Open the local URL printed by the development server. No account, API key, database server, or environment file is required. Progress is stored in IndexedDB inside the current browser profile.

Other useful commands:

```bash
npm test
npm run typecheck
npm run build
npm run d1:migrate:local
npm run catalog:generate
npm run catalog:challenge
npm run catalog:ebird
```

`catalog:generate` rebuilds the catalogs in `data/regions/` from public, research-grade iNaturalist species counts. The region manifest includes Northeast, Midwest, South, Contiguous West, Alaska, Hawaii, and a generated All Regions pack that deduplicates species across every available region. Catalog generation is cached, paginated, and rate-limited; pass `-- --refresh` to ignore cached provider responses.

Each catalog has a default core pool and a broader expanded pool. They represent birds regularly observed at some point in the year, not a live seasonal forecast. Generated changes should be reviewed against eBird/Clements before a public hosted release.

`catalog:challenge` rebuilds `data/challenge/catalog.json` from
research-grade iNaturalist continental species counts. Its North America scope
uses Canada, the United States, Mexico, Central America, and the Caribbean. The
generated file supplies a broad, versioned candidate pool; it does not decide a
player-specific challenge.

`catalog:ebird` rebuilds the checked-in scientific-name-to-species-code map from
the public eBird taxonomy API. Run it after changing either regional or challenge
catalogs. Generation fails instead of emitting partial data when any BirdIQ
species does not have an exact scientific-name match in eBird.

## Data and media

- The app streams licensed iNaturalist photographs and sounds at question time.
- Every displayed asset includes its contributor, source, and Creative Commons license.
- Media files are not committed to this repository.
- The catalog contains no observation coordinates or personal observation records.

## Local progress

Practice attempts, practice sessions, and challenge runs are device-local.
Practice data retains its study region and catalog revision; challenge data
retains the exact manifest needed to resume or review a run. Existing
version-one progress is migrated to the Midwest automatically, and version-one
and version-two exports import into the current version-three format. The
Statistics and Settings screens keep challenge history and practice history
separate and support versioned JSON export/import.

## Direct Cloudflare hosting

BirdIQ deploys directly to Cloudflare Workers. Static assets and the Vinext/Next server run in one Worker, and a D1 binding named `DB` is reserved for the shared Daily BirdIQ Challenge manifest. Browser-specific attempts, sessions, settings, and statistics remain in IndexedDB; they are not uploaded to D1 and do not require an account.

| Data | Location | Scope |
| --- | --- | --- |
| Study attempts, statistics, settings | Browser IndexedDB | One browser profile |
| Daily challenge progress and completion | Browser IndexedDB | One browser profile |
| Frozen daily challenge manifest | Cloudflare D1 | Shared by every player |
| App and `/api/daily` endpoint | Cloudflare Worker | Global |

`GET /api/daily?timeZone=<IANA zone>` resolves the calendar date and next local
midnight without asking for a location. Invalid or unavailable browser timezone
data falls back to UTC. A Cron Trigger runs every 15 minutes and pre-generates
the previous, current, and next UTC calendar dates, which covers every local date
currently active worldwide. This keeps the multi-request iNaturalist media search
off the player-facing cold path under normal operation and retries it before each
date reaches its earliest local midnight.

Generation creates a complete manifest from licensed iNaturalist media, hashes
it, and inserts it with `INSERT OR IGNORE`; every request then reads the
authoritative D1 row. Concurrent generation inside one Worker isolate shares a
single in-flight operation, and database uniqueness makes separate isolates
converge on one immutable challenge. Incomplete generation is never saved. The
request endpoint retains on-demand generation as a recovery path, and the client
offers retry plus uninterrupted custom practice when neither scheduled nor
on-demand generation can reach the provider.

`wrangler.jsonc` is the source of truth. It defines isolated local, preview, and production databases. The first checked-in migration creates `daily_challenges`; future schema changes should be added as new numbered SQL files in `drizzle/`, never by editing an already-applied migration.

### One-time Cloudflare setup

Use Node.js 22.13 or newer, then authenticate:

```bash
npm run cloudflare:login
npm run cloudflare:whoami
```

The preview and production D1 databases are already provisioned in the BirdIQ Cloudflare account, and their non-secret resource IDs are committed in `wrangler.jsonc`. If the project is ever moved to a different Cloudflare account, recreate them there:

```bash
wrangler d1 create birdiq-daily-preview
wrangler d1 create birdiq-daily-production
```

Replace the two `database_id` values in `wrangler.jsonc` with the newly returned UUIDs. D1 database IDs identify resources but are not secrets.

Apply the schema:

```bash
npm run d1:migrate:preview
npm run d1:migrate:production
```

### Environments

| Environment | Trigger | Cloudflare Worker | URL | D1 database |
| --- | --- | --- | --- | --- |
| Local | Developer command | Local runtime | Localhost | Local Wrangler state |
| Staging | Successful `CI` run on `main` | `birdiq-preview` | `https://preview.bird-iq.com` | `birdiq-daily-preview` |
| Production | Manual GitHub workflow plus production-environment approval | `birdiq` | `https://bird-iq.com` | `birdiq-daily-production` |

The production Worker also owns `https://www.bird-iq.com` and responds there with an HTTP 308 redirect to the matching path and query on `https://bird-iq.com`. These custom domains are declared in `wrangler.jsonc`; the first approved production deployment creates or updates their Cloudflare routes and HTTPS certificates.

### GitHub deployment pipeline

The workflows under `.github/workflows/` use immutable action revisions, least-privilege repository permissions, exact `npm ci` installs, isolated GitHub environments, and serialized deployments.

1. Open a pull request into `main`.
2. `CI` lints, type-checks, tests, verifies generated Worker types, and builds/dry-runs both Cloudflare environments without receiving deployment secrets.
3. Merge only after the `CI / Verify` check succeeds.
4. The successful `CI` run on `main` triggers `Deploy staging`. It checks out the exact tested commit, builds it, migrates only the preview D1 database, deploys `birdiq-preview`, and smoke-tests the HTML and built assets at `preview.bird-iq.com`.
5. Review the live staging site. Copy the full 40-character commit SHA from that deployment.
6. In GitHub, open **Actions → Deploy production → Run workflow**, paste the staged commit SHA, and run it.
7. The workflow proves that the SHA belongs to `main`, repeats all verification, and then pauses at the protected `production` environment for approval.
8. After approval, it builds the same SHA, migrates only the production D1 database, deploys the `birdiq` Worker, tests the public site, and verifies the `www` redirect.

The repository environments must be named exactly `Staging` and `production`. Each needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` environment secrets. Keep a required reviewer on `production`; staging normally does not need a reviewer. The Cloudflare API token should be limited to this account and to the Worker, D1, and zone permissions required by Wrangler.

Protect `main` with a GitHub ruleset that requires pull requests and the `CI / Verify` status check, blocks force pushes and deletion, and prevents direct pushes except through an explicitly controlled break-glass role. Do not configure staging deployment as a required status check: it starts only after code is already merged.

Cloudflare database migrations run immediately before their corresponding Worker deployment. Write additive, backward-compatible migrations because a Worker rollback does not automatically reverse D1 schema changes.

### Manual deployment for emergencies

Normal deployments should come from GitHub so every public version maps to a reviewed commit. If GitHub Actions is unavailable and a release is urgent, an authenticated administrator can use:

```bash
npm run d1:migrate:preview
npm run deploy:preview
npm run smoke:preview
```

After verifying staging, the equivalent production commands are:

```bash
npm run d1:migrate:production
npm run deploy:production
npm run smoke:production
```

The Cloudflare environment is selected at build time, so use these scripts instead of building once and adding `wrangler deploy --env ...` afterward. Record any manual deployment and its exact Git commit SHA so the hosted state can be reconciled with GitHub.

Useful maintenance commands:

```bash
npm run cloudflare:types
npm run cloudflare:types:check
npm run d1:migrate:local
npm run d1:smoke:local
```

Cloudflare setup references: [Wrangler configuration](https://developers.cloudflare.com/workers/wrangler/configuration/), [D1 setup and bindings](https://developers.cloudflare.com/d1/get-started/), and [custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).

## License

Original application code is available under the MIT License. Third-party taxonomy, metadata, photographs, and sounds retain their respective source terms and licenses.
