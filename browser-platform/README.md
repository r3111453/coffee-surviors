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

The test HTTP server serves only the explicitly allowlisted infrastructure files and test pages; no game assets are served. It checks initial and later writes, revision conflicts, duplicate mutation IDs, invalid JSON, concurrent connections, reopening persistence, export/import and overwrite protection. The workflow runs on the browser-storage-foundation branch only; it doesn't publish a website.

## Local API development preview

`local-api.mjs` adds the local HTTP boundary for health, a single local profile, login/logout, and opaque document read/write. It uses the existing browser storage module, PBKDF2 for the local password verifier, a per-profile revision and idempotent write receipts. The fetch adapter recognizes same-origin API paths (including project subpaths), blocks cross-origin fetches and non-API writes, and reports HTTP 501 for unimplemented operations. It is not a game-state authority; run settlement, character progression validation, loot, inventory and other game operations are not implemented.

Run `python browser-platform/prepare-offline-entry.py` inside a full checkout to prepare the explicitly experimental `client/offline-api-preview.html` entry. The script uses the existing client HTML and module by reference, without modifying the regular client entry or packaging any game assets. The preview is not a playable game or production deployment. WebSocket lobby/run connections are disabled; missing game APIs stay unsupported. Use a throwaway local profile with a unique password.

The CI workflow also runs the local API browser test. It serves only the test harnesses and general infrastructure modules. Local credentials and document data are browser-local, not equivalent to a server-side security boundary. No game-state data is included in the tests.

## Existing native engine worker experiment

The original backend uses `scripts/native-ledger.mjs` to invoke the generated
`native-engine.mjs` in a Node subprocess. This experiment adapts the host and
module paths to run in a fresh browser Worker instead. It reuses the existing
engine without implementing or changing game rules.

Run `python scripts/prepare-client.py`, then
`python browser-platform/prepare-worker-engine.py` in an existing checkout.
Generated files remain under `client/offline-api/` and should not be committed.
The experiment blocks Worker fetch requests and accepts only the existing
migration and validation operations. The standard API preview remains unchanged
unless the generated entry is prepared with `--with-native-worker`; that opt-in
connects the native migration operation to local login. It keeps the original
document and revision before migration, and advances the revision only when the
existing engine changes the document. This does not implement or simulate gameplay. The separate CI workflow runs the
original project's synthetic migration fixture through both original Node and
Chromium Worker hosts and compares results. No media is served or packaged.

## Deterministic native inventory transaction preview

The optional native-worker entry now routes the existing engine's material purchase,
sale, and discard operations through local storage. The adapter implements no prices,
items or gameplay rules; it calls the original native transaction function and
commits the returned document with an atomic revision and write receipt. Repeated
write IDs return the original receipt, conflicting IDs are rejected, and failures
do not change the save. All other operation types remain unsupported. This is not
a complete game-state authority: ordinary preview document writes are still generic,
and combat and multiplayer remain unimplemented.

Refining now uses the original native refine operation and repository default/patch
rate configuration. It does not accept caller overrides or attempt to reproduce
server-specific database admin changes. A failed refinement is a committed game
outcome (as in the existing engine); rejected operations do not commit. On a
concurrent storage conflict, a random refine operation is not automatically rerolled.

## Portable local document backup

The preview API supports these authenticated endpoints (with the existing local
`x-session` header). They are independent of game rules and do not export the
profile name, password verifier, session token or mutation receipts.

- `GET /api/local-backup`: returns a JSON object with format
  `browser-platform-local-save-v1`, source revision and opaque document.
- `POST /api/local-backup`: accepts `{rev, wid, confirmReplace: true, backup, pendingIds}`.
  Review the pending runs returned by GET /api/local-runs and send their IDs
  in list order. Omitting pendingIds means no runs may be cancelled. A 409
  pendingChanged requires reloading and reviewing the list before confirming.
  The IDs are local to the restore request and never part of the backup.
  Supply the current local revision, a unique write ID and the complete exported
  backup object. The current revision must match; restoration increments it
  rather than rolling it back. Repeated write IDs replay the committed receipt.
- `GET /api/local-backup-previous`: returns the document from immediately before
  the most recent successful restoration, or 404 if none exists.

These endpoints are available under the project subpath through the existing
local fetch adapter. Backups are unencrypted JSON. Keep them privately outside
the browser; IndexedDB can be cleared. The previous snapshot is only one local
recovery point and is not a substitute for external backups. The document shape
is validated but its game-state semantics are not; this is not an import
mechanism for unverified remote accounts. No new gameplay UI is provided.

## Standalone backup manager

Serve `browser-platform/backup-manager.html` from the same origin as the local
API preview, including a project subpath. It uses the existing default IndexedDB
database, and never loads game media or transmits requests to a server. Close
other gameplay tabs first: logging in here replaces the current local session.
There is no account registration on this page. Log in using an existing local
preview profile; export the current document or the last pre-restore snapshot,
or select a portable JSON backup up to 64 MiB. Import requires deliberate
confirmation after the file loads. Review the pending runs and the comparison
of current and incoming character IDs. It lists removed characters, lower
numeric levels, job or promotion changes and a missing account block. It
does not compare every item, skill or currency. A confirmed import replaces
the whole document. Refresh after a conflict and review again.

Both the manager and import API validate the V1 envelope and JSON entries.
If present, characters.v1 must be an array with unique nonempty string IDs
and account.v1 must be an object. Unknown job names and extra fields inside
the document are preserved verbatim. No validation runs on ordinary gameplay
loads or exports through this utility. The regression runner exercises browser
downloads and file input at a simulated repository subpath with synthetic data.

### Castle recovery

The manager opts into `promotionRecovery` independently of the story
adapter. Only a local castle settlement can create a promotion snapshot.
A portable JSON import cannot create that journal. The recovery panel
appears only for the immediately preceding revision with one changed job
and the same roster. Close other tabs before login. Review the character,
job change and revision, then confirm separately from JSON import.
An open run blocks recovery, even if it starts after confirmation.

The transaction restores the full pre-castle document and releases that
run's reward. It replaces the previous restore snapshot with the promoted
document. Export the older snapshot first if needed. The manager cannot
start story runs. Castle gameplay remains disabled on Pages.

## Opt-in run lifecycle journal

The original backend's `standalone.py` separates opening a run (lines 414–461),
settlement (489–506), and result validation (579–593); it also records the
settlement receipt. Its existing native engine handles rule-specific computations.
A browser database must preserve this lifecycle separately from the save document.

`createLocalApi({runLifecycle})` accepts an optional pair of host callbacks:
`open({doc,request,id}) -> {context,reply,doc?}` and
`settle({doc,request,id,context}) -> {doc,reply}`. The API generates the run ID,
records the opening request fingerprint and context, and atomically commits the
settled document and completion receipt. Both callbacks must be side-effect-free
outside the returned document. A repeat of an identical request returns a
receipt instead of invoking the callback again; conflicting requests are
rejected. A storage conflict does not automatically re-execute a callback.
Restoration cancels pending runs, and completed run keys remain non-reusable.
This interface is only a transaction journal; the current development entry
does not supply these callbacks. It intentionally does not grant loot, simulate
combat, validate any game-specific run parameters, or expose game rules.
The tests inject synthetic callbacks and use actual IndexedDB, with no game
assets or game data. Original combat integration still requires the existing
server-specific configuration, validation, and settlement interfaces.

## Existing solo settlement worker parity

The isolated native Worker accepts the existing `loot` transaction only when
the host provides an explicit solo run snapshot (stage, character, request,
solo pool flag and settlement flag). An omitted snapshot or group pool is rejected. The adapter
only calls the existing native computation; it contains no reward formula or
game-specific registry data. A test reads the checkout's existing registry to
select a synthetic settlement fixture, invokes the original Node subprocess and
the Chromium Worker, compares the reward and account projection, then commits
the result via the opt-in run journal and checks replay. The test configuration uses the repository snapshot and a controlled random
sample in the test harness only. The regular preview does not enable run opening/settlement
callbacks; full server configuration, timing/validation, and post-run growth
and story processing are not implemented or claimed by this parity test.

## Repository run environment snapshot

The worker preparation script reads literal configuration from the checkout's
existing `scripts/environment.py` defaults and sorted supported `PATCH` files.
The generated `run-environment.mjs` is local build output containing the
run-related fields only; it does not include media or user data. The isolated
settlement worker uses this snapshot for extra monster lists and drop, card
and equipment rate overrides. Request-provided values for those fields are
ignored. Caller-provided talent configuration is not accepted for settlement.

The supported patch subset is refinement, difficulty, stage limits and stage
monster lists. Unsupported patch fields are explicitly rejected rather than
silently ignoring configuration that would affect the original rules. Patch
values are parsed as literals, with structural checks; this is not the complete
original server semantic validation. No live administrative database settings
are accessible, and the generated difficulty, stage limit and reward rule
fields are not yet applied by a real opening validator. The regular local
preview still does not open or complete actual game runs.

## Limited regular-run opening experiment

After the original build preparation, run
`python browser-platform/prepare-offline-entry.py --with-native-worker --with-regular-runs`
to opt into the experimental lifecycle adapter. The default preview remains
unchanged. The preparation script invokes the original server's pure
`run_cap` function against the existing rule registry (without starting its
server) and stages the capability output for ordinary runs. Story, season,
arena, tower and jewel-reward stages are excluded. The browser adapter verifies
the character exists, the stage is supported, and the request uses default
solo options; unsupported options or custom reward-rule settings are rejected
rather than silently changing them. It records the opening timestamp and a
configuration fingerprint and validates basic timing/report constraints before
calling the original native settlement Worker. The run journal handles atomic
persistence and replay.

This enables an experimental API path, not a complete or deployed playable
game. The ordinary client may depend on other unimplemented endpoints,
additional opening fields, save projection/growth, or progression handling.
No battle simulation, assets, special modes, or progression are implemented
by this adapter. The test serves JavaScript only, not game media or the game
entry, and uses synthetic local documents. The generated runtime files are
build output and are not committed or distributed by this workflow.

## Private-sharing deployment policy

Prioritize original solo gameplay. Defer multiplayer-only modes; do not replace them with invented solo mechanics. Do not publish until the original client completes a real solo gameplay loop and asset distribution is authorized.

The offline entry includes `noindex, nofollow, noarchive`. Do not generate sitemaps, submit search listings, or add analytics. The adjacent `robots.txt` template is for a dedicated hosting origin only: robots rules are read at the origin root, not the GitHub Pages project subdirectory. For project Pages, retain readable noindex metadata; blocking crawlers can prevent them from seeing noindex. Do not change a shared origin's robots policy without authorization. These measures are not access control; a public URL remains accessible to others.
