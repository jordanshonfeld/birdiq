# BirdIQ

BirdIQ is a local-first Midwest bird identification trainer for practicing photographs, songs, and calls. It supports multiple-choice, typed recall, and species-to-media matching with adaptive review.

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

`catalog:generate` rebuilds `data/midwest-birds.json` from public, research-grade iNaturalist species counts for the twelve US Census Midwest states. The committed catalog adds a curated exclusion list for obvious accidentals. It should be reviewed against eBird/Clements before a public hosted release.

## Data and media

- The app streams licensed iNaturalist photographs and sounds at question time.
- Every displayed asset includes its contributor, source, and Creative Commons license.
- Media files are not committed to this repository.
- The catalog contains no observation coordinates or personal observation records.

## Local progress

Attempts and sessions are device-local. The Settings screen supports JSON export, import, and complete reset. The storage layer is isolated so a future hosted database can be added without changing quiz logic.

## License

Original application code is available under the MIT License. Third-party taxonomy, metadata, photographs, and sounds retain their respective source terms and licenses.
