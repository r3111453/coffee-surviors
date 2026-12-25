# Browser storage foundation

This isolated infrastructure change does **not** launch or reproduce the game. It contains an original, asset-independent IndexedDB adapter and browser regression tests.

The branch starts at upstream snapshot `9d8a8a5744627c3b937b49a2f166ea566c03bc88`, before the simplified root-page prototype. The `backup-original-before-pages` branch also points at that immutable snapshot. Existing client, backend, assets, and master remain untouched.

## Architecture audit

- `client/index.html` loads a prebuilt JavaScript client.
- `scripts/prepare-client.py` prepares browser and server shared JavaScript, with upstream reference bundles as inputs.
- `standalone.py` has action dispatch, authorization, account document revisions, run validation and WebSocket endpoints; `standalone-schema.sql` defines PostgreSQL persistence.
- `scripts/native-api.js` and `scripts/native-simulation-api.js` expose shared computation functions. The current server invokes its shared engine through Node, not browser RPC.
- Party membership, recovery, friends, gifts and session management have server/network dependencies.

This branch supplies only general-purpose storage primitives, not a game engine or a drop-in replacement for any endpoint. It does not package assets or deploy to Pages. The source credits distinguish fan-project materials from third-party game art and music; public redistribution must respect the separate rights.

## Storage contract

`openLocalStore()` opens IndexedDB; each document is a JSON value with a monotonically increasing revision. `write(id, expectedRevision, value, mutationId)` atomically compares the expected revision and commits the next document. Optional mutation IDs replay committed results rather than applying writes twice. A conflicting existing revision throws `RevisionConflict`. Export/import provides JSON document backups; importing defaults to a new document and will not silently overwrite an existing one.

Limits: backups are unencrypted and don't include the replay receipt history. The adapter has no automatic quota recovery, receipt pruning, or cross-device synchronization; callers should handle failures and prompt for backups. Browser storage is isolated by origin and can be cleared. No game account credentials should be stored.

## Regression tests

In an environment with Node and network access to install Playwright:
```sh
npm install --no-save --no-package-lock playwright@1.58.2
npx playwright install chromium
node tests/run-storage-browser.cjs
```

The test HTTP server serves exactly two infrastructure files; no game assets are served. It checks initial and later writes, revision conflicts, duplicate mutation IDs, invalid JSON, concurrent connections, reopening persistence, export/import and overwrite protection. The workflow runs on the browser-storage-foundation branch only; it doesn't publish a website.
