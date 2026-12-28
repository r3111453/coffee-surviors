# Pages development log

## 2026-12-28 • Safe startup and offline download

- Baseline ab693209, Pages run 51840761667 succeeded after a town click timeout in 51840395311. All three baseline push checks passed.
- Removed the hook's first-control navigation. Keep the browser's normal waiting phase. No cache deletion, storage format change, or change to lock, client or game values.
- Enumerate the manifest once per worker (9,443 files on baseline). Share one sequential pass across tabs, batch progress, encode path segments, clone only for fetch consumers.
- Local Node worker regression passed (70 synthetic files, two ports, digest mismatch, resumable download, shared fetch). Python generated both fixture versions. Local Chromium unavailable. Require Playwright before Pages artifact upload. Inspect the push run for this commit for final deployment and fixture metrics.
- Browser gate uses isolated data, real store/API modules and synthetic A/B shells with the same storage code as ab693209. It exercises interruption, migration backup and idempotence, waiting clients, offline and rollback reads. Synthetic migration is separate from native worker coverage. Fixture times and payload counts are not game performance measurements.
- Next: confirm deployed version and full-client cold/warm/offline transfer on Supermium. Check original client SW interactions. Lazy assets missing from the old cache can still fail after a host update. Preserve prior content until safe retention and complete manifest cutover are tested. Continue native save/settlement coverage before expanding solo features.

### Follow-up • Recovery and town test

- 6fbede8e passed storage and native parity. Run 52244311103 stopped before upload in the original town UI. The captain prompt changed to the adjacent Ms008 event before first stage selection. No deployment.
- Wait for stable label coordinates, recheck the proximity action, close only the named optional challenge via its normal close button. Still require actual first-stage selection, difficulty, HUD and local open-run journal.
- Original bundle inspection found a separate startup updater and asset timeout repair unregistering every origin worker. Offline generation now keeps install prompts and manual retry while leaving registration to the Pages hook. Unexpected bundle markers stop generation. No online source edits.
- Locally passed 18 entry, 7 preview, 5 staging, 4 root tests and the worker regression. Generated an offline copy from the branch's main bundle with a fixture HTML entry and checked JS syntax. Check Actions for this commit for browser and Pages results.
