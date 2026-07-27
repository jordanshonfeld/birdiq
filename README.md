# BirdIQ

BirdIQ is a local-first regional bird identification trainer for practicing photographs, songs, and calls. It supports multiple-choice, typed recall, and species-to-media matching with adaptive review across six broad US regions or one deduplicated All Regions study pack.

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
npm run catalog:generate
```

`catalog:generate` rebuilds the catalogs in `data/regions/` from public, research-grade iNaturalist species counts. The region manifest includes Northeast, Midwest, South, Contiguous West, Alaska, Hawaii, and a generated All Regions pack that deduplicates species across every available region. Catalog generation is cached, paginated, and rate-limited; pass `-- --refresh` to ignore cached provider responses.

Each catalog has a default core pool and a broader expanded pool. They represent birds regularly observed at some point in the year, not a live seasonal forecast. Generated changes should be reviewed against eBird/Clements before a public hosted release.

## Data and media

- The app streams licensed iNaturalist photographs and sounds at question time.
- Every displayed asset includes its contributor, source, and Creative Commons license.
- Media files are not committed to this repository.
- The catalog contains no observation coordinates or personal observation records.

## Local progress

Attempts and sessions are device-local and retain their study region and catalog revision. Existing version-one progress is migrated to the Midwest automatically. The Statistics and Settings screens support region-scoped clearing, complete clearing, and versioned JSON export/import.

## License

Original application code is available under the MIT License. Third-party taxonomy, metadata, photographs, and sounds retain their respective source terms and licenses.
