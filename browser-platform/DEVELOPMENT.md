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

### Offline audio byte ranges • 2026-12-28

- Base 6aa7b83f passed all three checks and deployed in 52244792922. Its manifest lists 450 WAV and 13 MP3 files. Range requests bypassed the cache entirely. Reproduced offline fetch failure with a binary fixture in Chromium 149.
- Serve single audio byte ranges from the verified whole response. Shared SHA-256 keys and storage names are unchanged. No partial cache writes, eviction, player data changes or forced reloads. Leave multipart, invalid, conditional If-Range and non-audio ranges to the browser.
- Local Node passed both worker tests. Chromium passed 12 storage, 98 API, 8 preview and 17 backup checks. Browser gate also passed with a local A/B/A swap using the actual 6aa7b83f worker as A, including interrupted install, two tabs, migration backup, repeated login and rollback. Synthetic shell to controller cold/warm/offline 338/277/832 ms, server payload 33167/0/0 bytes. Binary range test checks content and HTTP status, not playback or full game speed.
- Follow this commit's push checks and Pages run for deployment. Next measure real client startup on Supermium and test interrupted updates of changed lazy assets after full offline download. Retain old content pending safe cleanup coverage.

### Full offline updates • 2026-12-28

- Verified 39c0a8b2, all three push checks and Pages deploy 52253762133 succeeded. Live root reached the private game prompt. Reviewed 52244311103 town timeout, already followed by successful runs.
- Reproduced a missing install rejection on a corrupt changed map. Mark completed downloads in the scoped content cache and stage missing lazy hashes sequentially on subsequent installs. A failed install leaves old tabs on their worker. No deletion, reload, change to credentials, saves, game rules or storage identifiers.
- Legacy workers have no marker. Adopt when every lazy hash is present (this patch changes no game assets). Partial caches stay on demand. Clients skipping this release and missing changed assets cannot be identified as legacy full downloads with certainty. Also cover downloads begun after a new worker is already waiting in future work.
- Local worker tests 3/3 passed, browser gate syntax passed. Local Playwright browser binary unavailable, so require the push's Pages build before upload for browser and save checks. Extended A/B/A gate covers a corrupt lazy map, delta retry, old tab reads, offline B and offline rollback A. See this commit's Actions for final results and synthetic timings. Still need full client Supermium measurements and safe retention tests.

### First full download with a waiting update • 2026-12-28

- Baseline 3e35717c passed all three push checks, Pages 52261874691 and live worker comparison. The earlier 52244311103 click timeout did not recur on this baseline.
- A first full download now asks the active and then the waiting worker to fill their own manifests. Report interruptions and allow retries. Inventory existing keys once per pass to avoid opening cached bodies again. No forced activation, deletion, save changes or changes to the lock or gameplay.
- Local Node 3/3 and generated hook simulation passed, including failed B, retry and installing state. Local browser binary unavailable (CDN 403). The pre-upload Chromium gate now also covers B already waiting, wrong map digest, incremental retry, A still running and offline B reading the original test save. Inspect this commit's push runs for deployment and timings.
- Older open tabs still have the previous download UI. Missing uncached A files after a host change can still prevent A completing. Failed B downloads need a retry before closing A. Next check safe old-content retention and real Supermium startup. Fixture timings measure only the synthetic shell.

### Cache write failure during gameplay • 2026-12-28

- 42f8de69 passed all three push checks and Pages 52271360580. Live sw.js after its manifest matched the branch. The earlier 52244311103 town timeout did not recur there.
- Reproduced an on-demand map failing with QuotaExceededError despite a correct digest. Return verified bytes to live requests if Cache.put fails. Install and complete download still require persistence even on a shared request. No cache deletion, reload, save, lock, or game changes.
- Local Node 4/4 and isolated Playwright Chromium 143 passed, including simulated quota failure and corrupt content. Also ran A/B/A with the deployed worker logic as A and candidate as B, synthetic files and actual local store/API modules. Two tabs, interrupt, migration backup, repeated login, offline map and rollback reads passed. Synthetic shell cold 287 ms/37869 HTTP body bytes, warm 199 ms/0, offline 893 ms/0 on candidate. See this commit's Actions for final Pages result.
- Still need full-game Supermium measurements, safe retention policy, and handling unavailable old assets. This only addresses cache writes after verification. It does not restore missing offline files or guarantee space for future saves.

### Unavailable cache reads during online play • 2026-12-28

- Baseline cdb3b225 passed all three checks including Pages 52281935467. Live sw.js logic matched. The earlier town click timeout in 52244311103 did not recur.
- Reproduced failures on both CacheStorage.open and Cache.match. A live request can now use network bytes only after the same SHA-256 check. Leave unreadable entries alone. Install and full download still reject storage failures. No change to saves, lock, activation, cache keys or game rules.
- Local Node 6/6 and Chromium 143 synthetic gate passed. Also ran cdb3b225 worker A → candidate B → A with real local store/API modules and synthetic data. Two tabs, interrupted update, backup, repeated migration/login, offline map and rollback reads passed. Candidate-only fixture cold 277 ms / 38094 HTTP body bytes, warm 157 ms / 0, offline 1009 ms / 0. Read fault plus wrong bytes rejected, correct bytes recovered without reloading.
- See this commit's push runs for deployment outcome. Still need real Supermium game timings, old-asset availability and safe retention. No recovery when both storage reads and network are unavailable.

### Recover early media for running tabs • 2026-12-28

- Baseline a19132cd passed all three push checks and Pages 52290141306. Live worker logic matched. Reviewed the earlier 52244311103 town click timeout, absent on baseline.
- Reproduced an A tab failing to fetch a map loaded before first control after the host switched to B. On a live lazy Cache Storage miss, probe the same-origin HTTP cache before revalidation. Accept only whole SHA-256 matching responses. A miss or wrong bytes still require verified host content. Bulk downloads and installs do not initiate probes. No reload, deletion, save, lock or gameplay changes.
- Local Node 7/7 and Chromium 143 synthetic gate passed. A kept its map with zero host map requests and B replaced stale bytes with one request. Also passed a19132cd worker → candidate → a19132cd with real local store/API modules and test saves, two tabs, interrupted update, migration backup, repeated login, offline and rollback reads. Candidate fixture shell to controller cold 409 ms / 38776 HTTP body bytes, warm 182 ms / 0, offline 861 ms / 0.
- Check this commit's Actions for deployment. Existing workers only gain recovery on normal activation. No recovery if matching bytes are absent from both caches and host. Measure the extra local lookup on cold media misses and full game startup on Supermium. Safe retention and versioned hosting still pending.

### Full download of pre-control media • 2026-12-28

- Verified 0abca826 and its live worker, all three push checks and Pages 52300181242 succeeded. Reviewed the prior town failure in 52244311103.
- Reproduced Version mismatch on a first full download in A with B waiting. A's map was only in the HTTP cache. The active worker now looks there before contacting the updated host for missing lazy media while B waits. Require SHA-256 and successful Cache Storage writes. No storage identifiers, saves, lock, game rules, eviction or activation changes.
- Node 8/8 and isolated Chromium 143 passed. One host map request for B, offline A and B read their respective maps and the test profile. Also ran deployed worker A → candidate B → A with two tabs, interrupted install, migration backup, repeated login and offline rollback using the real store/API with synthetic data. Candidate fixture shell to controller cold 192 ms / 39012 HTTP body bytes, warm 217 ms / 0, offline 1074 ms / 0.
- See this commit's push runs for final deployment. Existing workers need normal activation to gain this fix. Missing old bytes in both caches and host still require versioned hosting. Assess safe retention, extra lookup cost during full downloads with a waiting update, and full-game Supermium startup.

### Full download before update discovery • 2026-12-28

- Confirmed 9550b67a, all three push checks, Pages 52311182668 and matching live worker. Historical 52244311103 town click timeout did not recur on baseline.
- Reproduced a map version mismatch in Chromium when the host had switched to B but the browser had not discovered B. For active bulk media use force-cache on ordinary misses to preserve matching HTTP bytes in one fetch. Keep local-only probes with a waiting release. Revalidate stale responses, require SHA-256 and Cache.put. No changes to saves, lock, activation, eviction or gameplay.
- Local Node 8/8 and Chromium 143 isolated suite passed. A downloaded without requesting the changed map, B fetched it once, both read their map and test profile offline. Separate 9550b67a worker → candidate → 9550b67a fixture passed with real local store/API, synthetic saves, two tabs, interrupted install/migration, backup, repeated login and offline rollback reads. Candidate synthetic shell to controller cold 181 ms / 39176 HTTP body bytes, warm 151 ms / 0, offline 1019 ms / 0.
- Check push runs and live worker after deployment. Existing tabs need normal activation for this fix. Measure full-game Supermium startup and bulk transfer. Missing old bytes still need versioned hosting. Safe cache cleanup and broader solo coverage remain open.

### Repeated offline asset lookups • 2026-12-28

- Confirmed c532107b, three successful push checks, Pages 52322257713 and matching live worker. The previous town click timeout in 52244311103 did not recur on baseline.
- Reproduced extra Cache.match calls in full downloads and full-mode installs. Add a key to the per-pass inventory only after getFile succeeds. Keep MIME separation, SHA-256 verification, progress per path and sequential writes. No storage format, password, eviction, activation or game changes.
- Node 10/10 including two new regressions failing on baseline. Replayed the live 9,443-path manifest with simulated empty storage, network and digest results. Match calls fell from 9,443 to 6,803 with 6,803 fetches in both runs. This measures lookup counts only.
- Chromium 143 synthetic shell to controller cold 72 ms / 39,361 HTTP body bytes, warm 53 ms / 0, offline 996 ms / 0. Also passed c532107b worker → candidate → c532107b with two tabs, interrupted install and migration, migration backup, repeated login, offline and rollback reads using real store/API and synthetic profiles.
- Verify this push's Actions and live worker. Measure full-game Supermium startup, download time and memory on low-end hardware. Old media absent from both caches still needs versioned hosting. Retention and solo coverage remain open.

### Verify cache inventory after bulk writes • 2026-12-29

- Baseline 531df282 had three successful push checks, Pages 52331753219 and a byte-matched live worker. Reviewed the prior town click timeout from 52244311103.
- Reproduced false completion and acceptance of an incomplete full-mode update when an earlier entry vanished during later writes. Reuse the per-pass Cache handle, reopen by name after bulk writes and require all manifest keys before reporting success or finishing the update. Keep SHA-256 checks, serial downloads, natural activation and existing saves. This checks key presence at that point, not future eviction or silent corruption of stored bodies.
- Local Node 12/12. Both new loss tests failed on baseline. Simulated empty storage, fetch and digest using the live 9,443-path manifest: CacheStorage.open calls 6,804 → 2, key inventories 1 → 2, fetches unchanged at 6,803. No claim of equivalent time or memory savings.
- Chromium 143 fixture passed including missing write, selective repair and offline map. Synthetic shell to controller cold 128 ms / 40,100 HTTP body bytes, warm 70 ms / 0, offline 1,021 ms / 0. Separate 531df282 → candidate → 531df282 worker cycle passed with real store/API and synthetic progress, two tabs, interrupted install and migration, backup, repeated login, offline and rollback reads.
- Check this push's gates and live worker. Still need full-game Supermium measurements, versioned hosting for uncached old media, safe retention and expanded solo coverage.

### Reject incomplete first installs • 2026-12-29

- Confirmed de16ac81, all three successful push checks, Pages 52343858992 and matching live worker. Reviewed the historical 52244311103 click timeout.
- Chromium reproduced activation with a missing entry page on first install. Reopen the named cache and check every shell key before accepting even the first install. Share the shell cache handle for serial loading. Keep the existing SHA-256, media policy, activation, saves, lock and game behavior.
- Local Node 14/14. Both new tests failed on baseline. Empty cache simulation with the 9,443-path live manifest and mocked network/digest reduced CacheStorage.open calls from 46 to 2 on first install and 47 to 2 on update. First install adds one key scan. Each run fetched 46 files.
- Chromium 143 synthetic shell to controller cold 97 ms / 40,282 HTTP body bytes, warm 67 ms / 0, offline 1,002 ms / 0. Missing entry rejected, retry and offline entry passed. Also passed de16ac81 → candidate → de16ac81 workers with real store/API and test profiles, two tabs, interrupted update and migration, backup, repeated login and offline rollback reads.
- Check push gates and live sw.js. This checks key presence at install time only. Full-game Supermium timings, versioned hosting for uncached old media, safe retention and solo coverage still pending.

### Verify offline mode after the last write • 2026-12-29

- Baseline 8cd9f687 had three green checks, Pages 52353980055 and matching hosted worker. Reviewed the historical locator timeout in 52244311103.
- Reproduced missing full-download marker, asset loss during marker write and marker loss during a full-mode media update. Reopen the named cache after writing the marker and check all required keys including the marker. Reuse the inventory set and skip redundant marker writes. No change to saves, activation, game rules or lock.
- Node 17/17, all three new cases failed on baseline. Chromium 143 synthetic shell to controller cold 80 ms / 40,711 HTTP body bytes, warm 88 ms / 0, offline 994 ms / 0. Simulated marker loss triggered retry with no extra HTTP body bytes and successful offline reads. Separate 8cd9f687 → candidate → 8cd9f687 workers passed with real local store/API, synthetic progress, two tabs, interrupted install and migration, backup, repeated login and offline rollback reads.
- Check this push's gates and live worker. Extra inventory only on marker creation or repair. This cannot prevent later storage eviction. Still need full-game Supermium timings, versioned hosting of uncached old media, retention and more solo coverage.

### Preserve full downloads through interrupted shell updates • 2026-12-29

- Confirmed baseline 287a5b7d, three successful push checks, Pages 52365075880 and matching live worker. Historical 52244311103 stopped on the town click timeout.
- Reproduced in Chromium 143: after simulated marker loss on a shell write and a failed shell digest, a retry installed despite a corrupt map. Read existing full-mode intent before shell writes and restore it in the named cache even on failure. Check the resulting inventory before accepting the shell. No changes to activation, storage names, save schema, lock or gameplay.
- Local Node 21/21. Chromium fixture passed, synthetic shell to controller cold 175 ms / 41,125 HTTP body bytes, warm 172 ms / 0, offline 985 ms / 0. Separate 287a5b7d → candidate → 287a5b7d worker cycle passed with real store/API and test progress, two tabs, interruption, migration backup, repeat login, offline and rollback reads.
- Verify this push's checks and hosted worker. A missing repair rejects installation, but preference loss before install or after a failed repair cannot always be inferred on subsequent retries. Full-game Supermium measurements, old uncached media hosting, safe retention and solo coverage remain open.

### Keep full-mode intent after failed media writes • 2026-12-29

- Verified 805be613, three successful push checks, Pages 52374178868 and hosted worker. Historical 52244311103 failed on a 15 s click timeout.
- Reproduced in Chromium 143 on baseline. A simulated media quota failure with marker loss allowed the next install to accept a corrupt map. Share the sequential media loop and repair an existing opt-in on errors for both install and manual retry. First-time download failures do not create an opt-in. No changes to saves, worker activation, lock, game or cache identifiers.
- All four new Node cases failed on baseline. Candidate 25/25 plus Chromium fixture passed. Synthetic shell to controller cold 177 ms / 41,325 HTTP body bytes, warm 85 ms / 0, offline 978 ms / 0. Separately passed 805be613 → candidate → 805be613 workers with actual store/API, synthetic save, two tabs, interrupted updates and migration, backup, repeated login and offline rollback read.
- Push gates and publication pending at commit time. Check this commit's Actions and hosted sw.js. Repair still depends on writable storage and cannot recover intent already absent before the operation. Full-game Supermium measurements, old uncached media hosting, retention and solo coverage remain open.

### Recover identical media for existing tabs • 2026-12-29

- Verified 6b770ce6, three successful push runs including Pages 52385470529, hosted worker and 9,443-entry manifest. Reviewed historical 52244311103 click timeout. 3,519 lazy paths share a digest and type with another path.
- Reproduced offline map failure when only another URL was cached before control. After primary failure, live requests and active manual downloads probe at most two same-origin HTTP cache aliases with matching SHA-256 and type. Reject partial and wrong bytes, preserve primary error and keep update verification unchanged. No storage, activation, lock or gameplay changes.
- Five new Node cases and Chromium reproduction failed on baseline. Candidate 30/30, Chromium 143 cache gate and separate 6b770ce6 → candidate → 6b770ce6 worker cycle passed with synthetic profiles, real store/API, interruption, two tabs, backup, repeated migration/login, offline and rollback. Storage/API/preview/backup 12/98/8/17 passed, native 29 passed, low settings and password gate passed.
- Initial UI test timed out before town (one save 409). Retry passed. Replace one-shot visibility check with required normal play click after character save. Revised UI test passed through stage HUD and local journal. Investigate nonblocking POST env 501 and monitor save conflicts.
- Local staged root through visible password gate, one sample cold/warm/offline 254/139/113 ms, through controller 878/159/131 ms, HTTP body bytes through control 13008002/0/0. Not hosted, Supermium or battle timings. Check push runs and deployed worker. Media with no matching local copy, retention and solo coverage remain open.

### Preserve maps during cache read outages and stop env retries • 2026-12-29

- Verified 5fb1d1ba and all three push runs including Pages 52395780812. Hosted worker matched. Historical 52244311103 failure was a click timeout.
- Baseline failed two new Node cases and Chromium offline map retrieval. Allow the verified HTTP probe even when Cache Storage open/match throws. Never write on failed lookup or certify that download. Tested corrupt HTTP and host copies together.
- Match standalone.py's authenticated env acknowledgement without transmitting or storing reports. The original client retries failed queued reports after 120 s. New API tests failed before the fix. No save schema, worker lifecycle, lock, preference or game rule changes.
- Local Chromium 143 passed storage/API/preview/backup 12/102/8/17, native 29, Node cache 32, browser cache, low settings and password tests. Separately staged 5fb1d1ba worker/API → candidate → baseline with synthetic progress, actual IndexedDB, two tabs, interrupted update and migration, backup, repeat login, offline and rollback. Initial UI runs lacked WebGL. With SwiftShader the original UI reached stage HUD and local run journal with empty diagnostics.
- Three local staged root samples, median ms cold/warm/offline to password 136/112/121 and control 543/134/144. HTTP body bytes to control 13007511/0/0. Only local-api.mjs differs among 9443 manifest entries. Check push gates and hosted worker after publication. Supermium and battle timings, old media with no local copy, retention, save conflict monitoring and solo coverage remain open.

### Keep the active map available during a full-mode update • 2026-12-29
- Parent a88d27a9 passed all three push workflows including Pages 52404730482. Hosted worker matched parent. Reproduced in Chromium 143: after losing only A's content entry, installing B over the same URL evicted the remaining HTTP copy and broke offline A. Fetch replacement media with no-store while staging, retain digest verification and store B by content key. No save, lock, lifecycle or settings changes.
- Added browser regression with synthetic progress, selective eviction, one network map request, offline A and offline B after drain. Baseline failed on A. Candidate passed, including separate a88d27a9 → candidate → parent worker cycle with real IndexedDB, two tabs, interrupted migration and download, backup, repeated login and rollback. Node cache 32, storage/API/preview/backup 12/102/8/17, native 29, low settings and password tests passed. Both staged UI runs reached first-stage HUD and journal. First logged one save 409, second diagnostics empty. Continue tracing conflicts.
- Staged root in local Chromium, three runs each, cold/warm/offline medians to visible lock 237/204/185 ms, through control 1044/206/199 ms, HTTP body bytes to control 13008770/0/0. All 9443 manifest entries identical to deployed parent. Check push gates and hosted sw.js after deployment. Still open: Supermium and battle measurements, missing media without any matching copy, safe retention and solo coverage.

### Repair missing unchanged media during full-mode installation • 2026-12-29
- Parent 569d186d and hosted worker matched. All three push runs passed including Pages 52413513203. Historical 52244311103 logged a 15 s click timeout.
- Chromium reproduced a rejected install with a valid HTTP copy of an evicted shared file and corrupt host bytes. Probe the same-origin HTTP cache for missing media before staging from the host. Reuse only verified bytes. Changed map still makes one no-store network request, with A and B usable offline. No save, lock, preference, lifecycle or gameplay changes.
- Passed 33 Node cache tests, 3 JS and 3 Python low-setting tests, password gate, storage/API/preview/backup 12/102/8/17, native 29 and browser cache. Also ran 569d186d worker → candidate → parent in Chromium 143 using synthetic IndexedDB progress, two tabs, interrupted install and migration, backup, repeated login, offline restart and rollback.
- Local staged root with deployed shell and candidate worker, three runs each. Cold/warm/offline median ms to visible lock 158/135/125, through control 747/160/147, HTTP response body bytes to control 13008026/0/0. No manifest changes. Check push gates and hosted worker after publish. Still open: Supermium and battle measurements, intermittent save 409, missing media with no matching copy, safe retention and solo coverage.

### Keep shell files available across staged updates • 2026-12-29
- Parent 323a8763 matched the hosted worker. Three push checks passed, including Pages 52421766591. Earlier failed build 52244311103 logged a 15 s click timeout.
- Reproduced a failed offline fetch in the old tab on the parent after selectively evicting a shell key and staging B. Probe HTTP for missing shell bytes, verify whole responses against the worker's SHA-256, and avoid overwriting A's HTTP copy when fetching changed files for B. First installation uses force-cache to share downloads with the initial page. No manifest, lifecycle, lock, settings, gameplay or save format changes.
- Chromium 143 synthetic tests cover old and new offline reads, two tabs, interrupted download and migration, backup, repeated login and rollback. Also exercised parent worker → candidate → parent. Node cache 34, storage/API/preview/backup 12/102/8/17, native 29, password gate, low settings 3 JS and 3 Python passed.
- Local staged Pages root, three trials per worker, medians cold/warm/offline in ms. Visible lock parent 170/114/131, candidate 130/128/177. Through control parent 725/133/152, candidate 695/153/200. HTTP response bodies through control 13008026/0/0 → 9380268/0/0 bytes (56 → 48 cold requests). Warm/offline times varied, no speedup established. No Supermium or battle timing yet.
- Verify push checks and hosted sw.js after publication. Still open: intermittent save 409, safe retention, missing assets without matching copies and solo gameplay coverage.

### Recover removed media paths for existing tabs • 2026-12-29
- Parent 378a1fb7 matched the hosted worker. Three push checks succeeded including Pages 52430479565. Reviewed the historical click timeout in 52244311103.
- Reproduced an old tab failing to fetch a removed map with no local copy and B waiting. After 404/410 and local misses, try one same-origin sibling from the old manifest with matching type and digest. No redirects or HTTP cache writes. Verify the complete body before sharing it. No additional network fallback on offline errors, busy hosts or wrong digests. No changes to saves, lock, preferences, content manifest, gameplay or activation.
- Node cache 40 passed. Chromium 143 reproduced the parent failure and passed recovery, offline reuse and switch. Also passed parent → candidate → parent worker logic with synthetic progress, real IndexedDB/API, two tabs, interrupted install and migration, backup and repeated login. Storage/API/preview/backup 12/102/8/17, native 29, password gate, low settings 3 JS and 3 Python passed. Used the source backup template after a locally restaged copy duplicated the robots tag.
- Locally staged hosted shell with candidate worker, Chromium 143, three isolated trials. Median cold/warm/offline ms to visible lock 126/116/130, through control 714/134/158. HTTP body bytes to control 9380765/0/0. Concurrent regression load raised control medians to 1160/245/207. No battle or Supermium measurement.
- Verify push checks and hosted worker after publish. Still open: intermittent save 409, removed media without any matching copy, safe cache retention and remaining solo coverage.

### Bounded cold shell downloads • 2026-12-29
- Parent 11ff7c64 matched hosted sw.js. Three push checks passed including Pages 52437952723. Historical failure 52244311103 was a click timeout.
- First install pairs adjacent shell files up to 256 KiB each. Wait for both writes even on rejection. Large or unknown sizes, upgrades and full media remain sequential. No manifest, game, profile, password, preferences or activation changes.
- Two new test cases failed on parent as expected. Candidate passed 43 cache tests, Chromium 143 lifecycle and a separate parent → candidate → parent worker cycle with synthetic progress, IndexedDB, two tabs, interrupted install and migration, offline login, backup and rollback. Storage/API/preview/backup 12/102/8/17, native 29 on hosted modules, password gate and low settings 3 JS + 3 Python passed.
- Loopback Pages shell, 20 ms delay per response, 10 alternating trials per worker, median cold/warm/offline ms. Through visible lock and controller 1773/171.5/178 → 1430/184.5/157.5. Visible lock alone 276.5/168.5/169.5 → 332.5/181.5/154.5. HTTP body bytes 9380765/0/0 → 9381343/0/0. Cold control improved, no faster lock or warm start demonstrated. Measure on Supermium and in battle.
- Check this push's Pages run and hosted worker. Monitor time to lock, intermittent save 409, missing unique media, safe cache retention and remaining solo gameplay.

### Old tabs with changed media URLs • 2026-12-29
- Parent 6cc66634 matched hosted sw.js. Three push runs passed including Pages 52446300047. Reviewed historical 52244311103 (15 s click timeout).
- Chromium reproduced a failed old map read when B was waiting and the same URL now returned B. After local misses and a digest mismatch the active worker can try one same-origin sibling from A while B waits. Verify the full body, reject partial or changed bytes. No new activation, save, preference or lock behavior. All 9443 manifest entries match the parent.
- Node cache 48 passed. Chromium 143 verified both changed and removed paths, offline reuse and switch. Also tested parent → candidate → parent worker code with synthetic IndexedDB progress, two tabs, interrupted install/migration, backup, repeated login and offline rollback. Storage/API/preview/backup 12/102/8/17, native 29, password gate, low settings 3 JS + 3 Python passed. Original UI smoke reached solo first-stage HUD and journal with empty diagnostics.
- Loopback staged Pages root, three trials, median cold/warm/offline ms to visible lock 140/121/116, through control 668/151/153. HTTP body bytes through control 9382590/0/0. No Supermium or in-battle timings.
- Verify this push and hosted worker. Still open: unique media without matching bytes, intermittent save 409, safe retention and remaining solo coverage.

### Recover old-tab media during installation • 2026-12-29
- Parent c93d3cdc matched the hosted worker. Pages 52453140655, storage and native jobs succeeded. Historical 52244311103 stopped on a 15 s UI click timeout.
- Reproduced a failed old-map read in Node and Chromium while the new worker was still fetching its shell. Extend the waiting-worker fallback to that interval only. The active worker can try one same-origin alternate after a mismatch and local misses. Require identical type and verified whole bytes. No save, settings, activation or eviction changes.
- 49 worker tests passed. Chromium 143 held the new shell response, read the old map, reused it offline and switched after close. Separate parent → candidate → parent test with synthetic progress covered two tabs, interrupted install and migration, backup, repeated login and offline rollback. Storage/API/preview/backup 12/102/8/17, native 29 (hosted modules), password gate and low settings 3 JS + 3 Python passed.
- Three loopback Pages trials with the verified hosted shell and candidate worker. Median cold/warm/offline ms to visible lock 124/119/112, through control 590/139/137. HTTP body bytes through control 9381715/0/0. No Supermium or battle timing.
- Verify this push's Actions and hosted sw.js. A mismatch before the active worker sees the update or with no identical alternate may still fail. Keep investigating save 409, safe cache retention and remaining solo gameplay.

### Recover old media before update discovery • 2026-12-29
- Parent 714d3799 matched hosted sw.js. Pages 52461845900, storage and native passed. Historical 52244311103 logged a 15 s click timeout.
- Reproduced missing live map in Node and Chromium when the host changed before update discovery. Permit one same-origin alternate for active live reads after local misses, with the same media type and whole-file SHA-256. Keep bulk mismatch rules, save keys, settings, lifecycle and eviction unchanged.
- 49 worker tests and Chromium 143 lifecycle passed including before-discovery recovery, offline reuse and switch after close. Separate parent → candidate → parent worker cycle with synthetic IndexedDB progress passed two tabs, failed installation, interrupted migration, backup, repeated login and offline rollback. Storage/API/preview/backup 12/102/8/17, native parity 29 using hosted modules, password fixture and low settings 3 JS + 3 Python passed.
- Verified hosted shell on loopback with candidate worker. Three-run median cold/warm/offline ms to lock 160/142/130 and through control 681/169/161. HTTP body bytes through control 9381809/0/0. No Supermium or in-battle measurement.
- Check this push's UI and deployment gates and compare hosted sw.js. Still open: no surviving matching media, intermittent save 409, safe cache retention and solo coverage.

### Verify waiting-worker HTTP media on first full download • 2026-12-29
- Parent ea52a023 matched hosted sw.js. Push workflows passed including Pages 52469496439. Native workflow 52469496352 logged a 40 s UI wait timeout despite overall success. Pages required UI gate passed.
- Reproduced offline failure with A active, B waiting and B's map only in HTTP cache. Waiting manual downloads now probe locally and verify the digest before using no-store on a miss. No change to storage, activation or cleanup.
- Chromium 143 verified offline completion, old map until close, then new map and intact synthetic save. Separate parent → candidate → parent worker test passed two tabs, interrupted install and migration, backup, repeated login, offline restart and rollback. Node cache 49, storage/API/preview/backup 12/102/8/17, native parity 29 (hosted modules), password fixture and low settings 3 JS + 3 Python passed.
- Verified hosted shell with candidate worker on loopback, three trials. Median cold/warm/offline ms to visible lock 299/232/204, through controller 1005/264/247. HTTP body bytes through controller 9382042/0/0. No Supermium or gameplay timings.
- Verify this push's deployment, UI logs and hosted worker. Investigate intermittent UI timeout and save 409, safe cache retention and solo coverage.

### Retain full downloads across worker re-registration • 2026-12-29
- Parent a4efec21 matched hosted sw.js. Pages 52478459354, storage and native passed. Historical Pages job 161560711902 timed out on a 15 s click after town entry.
- Reproduced four Node failures and a Chromium install accepting a corrupt map after registration loss. Honor the existing full marker independently of the active worker. Fresh installs without a marker remain on demand. No changes to save data, settings, password, activation or eviction.
- 53 cache tests and Chromium 143 lifecycle passed. Test-only registration loss rejected corrupt media, retried only the changed map and reopened offline with synthetic progress intact. Separate parent → candidate → parent worker cycle passed two tabs, interrupted install and migration, backup, repeat login and offline rollback. Storage/API/preview/backup 12/102/8/17, native parity 29, password fixture and low settings 3 JS + 3 Python passed.
- All 9443 staged manifest entries matched hosted content metadata. Three Chromium loopback trials under load, median cold/warm/offline ms to lock 562/329/244, through control 1944/383/290. HTTP body bytes through control 9383014/0/0. No Supermium or battle timing.
- Staged UI timed out after town entry, then on character creation under concurrent load. Isolated rerun passed unchanged through first-stage HUD and open journal. Check this push's required UI, deploy and hosted worker. Investigate intermittent UI timing and save 409, safe cache retention and solo coverage.

### Recover media after two URLs disappear • 2026-12-29
- Parent d6a7e49c matched hosted sw.js and passed Pages 52487218170, storage and native. Historical 161560711902 had a 15 s click timeout with Ms008 visible. Current local staged UI reached first-stage HUD and open journal without errors.
- Reproduced five failing Node cases and Chromium map fetch failure. Reuse at most two matching local candidates, trying a second same-origin URL only if the first alternate returns 404/410. Keep no-store, no redirects and whole-body SHA-256. No extra retry on busy, partial or mismatched alternate. No save, cache eviction, lock, settings or activation changes.
- Node cache 59 passed. Chromium 143 verified recovery, offline reuse, unchanged progress and switch after close. Separate parent → candidate → parent worker cycle passed two tabs, interrupted install and migration, backup, repeated login, offline restart and rollback using synthetic data. Storage/API/preview/backup 12/102/8/17, native 29, password gate and low settings 3 JS + 3 Python passed.
- All 9443 manifest entries unchanged. Three loopback trials under load, median cold/warm/offline ms to visible lock 395/308/341 and through control 1364/382/371. HTTP body bytes through control 9383010/0/0. No Supermium or battle timing.
- Check push workflows and hosted sw.js (expected SHA-256 545f1a3801a652571089cb9d324b1255c7cecb26c4fab9d8f034d82f1db78445). Remaining: no surviving copy, intermittent UI timing and save 409, safe cache retention and solo coverage.

### Recheck the running version after a waiting download • 2026-12-29
- Parent b703a09c matched hosted sw.js. Pages 52497796075, native and storage passed. Job 161560711902 previously timed out with Ms008 visible after town entry. Handle that exact late overlay once via the normal close button during stage selection. Staged UI reached HUD and open journal. No timeouts extended or gates removed.
- Reproduced false completion in Chromium 143 by evicting the running A map during a successful waiting B write. After both downloads, audit A's keys and full marker without fetching or writing. Missing A now reports interruption. Verified offline retry from HTTP cache, activation after close, B offline and intact test progress. No cleanup, forced activation, storage, lock or game changes. This checks inventory at completion only. Already open old pages keep their prior behavior.
- Node cache 59, Chromium lifecycle, storage/API/preview/backup 12/102/8/17, native 29, password and low settings 3 JS + 3 Python passed. Separate b703a09c → candidate → b703a09c fixture passed two tabs, interrupted install and synthetic migration, backup, repeat login and offline rollback.
- Only offline-api-preview.html changed among 9443 manifest entries. Three staged loopback trials, median cold/warm/offline ms to visible password input 168/149/146, through controller 855/174/170. HTTP body bytes through control 9384026/0/0. No Supermium or battle timing.
- Check push workflows and hosted sw.js SHA-256 a6b01b814b29ff7b3c94aa34e1d808f1c29b3de45a1f4bd7bb27ca596991e891. Remaining: missing old bytes without HTTP fallback, retention, intermittent save 409 and solo coverage.

### Prefer local duplicate media while an update waits • 2026-12-29
- Parent edef1487 matched hosted sw.js and passed Pages 52507366335, storage and native. Earlier Pages job 161560711902 had a 15 s click timeout. No active push or manual run found on parent.
- Reproduced a redundant online map request in Chromium 143 and five ordering failures in Node. For live reads during install/wait, try up to two same-type HTTP copies with the expected SHA-256 before contacting the host. Lazily index duplicate media hashes. No changes to bulk order, network retry limit, storage, cache removal, lock, settings or activation.
- Chromium fixture served the old map with zero asset requests online and offline, then switched after close. Separate parent → candidate → parent worker cycle passed two tabs, interrupted install and migration, synthetic progress, backup, repeat login and offline rollback. Cache 60, storage/API/preview/backup 12/102/8/17, native 29, password, low defaults 3 JS + 3 Python and 40 Python workflow tests passed.
- Staged original UI reached first stage HUD and open journal. Isolated diagnostic traced one existing PUT save 409 busy followed by PUT save 200 (rev 0 → 1) and run 200. Investigate concurrent name reservation vs validated save, retaining all revision guards. This does not prove every conflicting write recovers.
- All 9443 manifest entries identical. Three isolated Chromium loopback runs, median cold/warm/offline ms to visible lock 184/136/154 and through controller 704/156/183. HTTP body bytes through control 9384953/0/0. No Supermium or battle timing.
- Verify push gates, Pages and hosted sw.js SHA-256 4e9f2eb1e94f8eb9c1967e8ce1ca0937c42ddcacad8c4ed1d0ea3784a4dc8f02. Still open: unavailable old media without matching copies, safe retention and solo coverage.

### Preserve a validated save racing a name reservation • 2026-12-29
- Parent 02c2def9 matched the live worker. Pages 52517192353, storage and native succeeded. Historical job 161560711902 logged a 15 s click timeout. No concurrent runs found on parent.
- Reproduced a lost first save attempt in Chromium with two IndexedDB connections. Only for validated PUT save after one intervening names-only commit, retain the new names and retry the revision-checked write once. Never rerun native validation or bypass the receipt, session or revision checks. No schema, key, backup, cache policy, lock or settings changes.
- Storage/API/preview/backup 12/107/8/17, native 29, cache 60 and Chromium lifecycle passed. Separate parent API → candidate → parent exercised two tabs, interrupted install and migration, synthetic progress, backup, repeat login and offline rollback. Additional injected second collision, metadata change, two revisions and quota failures preserved prior progress. Python 43 + 5 environment and low defaults JS 3 passed.
- Local Chromium 143 staged UI timed out once on create and twice on captain stability. Same test passed with deviceScaleFactor 0.5, normal clicks, unchanged viewport and deadlines through HUD and open journal, empty diagnostics. Password gate passed. Only offline-api/local-api.mjs changed among 9443 entries.
- Three fresh loopback profiles at default scale, median cold/warm/offline ms to lock 322/165/159, through controller 942/188/185. HTTP body bytes 9385845/0/0. No Supermium or battle timing.
- Check push gates, default-density UI and live sw.js SHA-256 5bbcaea30903b05b0e1fec2b725c3edc65b399fe176eab1ed62cd4fb03811097. Follow up on slow town rendering, other 409 sources, unavailable old media, safe cache retention and solo coverage.

### Local media reuse during manual full download • 2026-12-29
- Parent 8fdec394 matched hosted sw.js. Pages 52526641461, storage and native passed. Historical failure 161560711902 was a 15 s click timeout. No active branch run observed.
- Two Node scenarios and an isolated Chromium 143 reproduction found an unnecessary map fetch during full download with an update in progress. The active worker now probes local HTTP copies first while installing or waiting, including two bounded same-type aliases verified by SHA-256. Both versions completed with zero asset requests in the warm fixture (parent requested assets/map.txt once). No changes to activation, eviction, lock, preferences, game rules or save formats.
- Cache 61, storage/API/preview/backup 12/107/8/17, password, low defaults 3 JS + 3 Python and native 29 passed locally (native using verified Pages modules with Node import paths restored). Lifecycle and separate parent worker → candidate → parent passed including synthetic progress, two tabs, interrupted updates and migration, repeat login, backup and offline rollback.
- Three fresh profiles without concurrent test suites, loopback Pages shell (46 verified files plus candidate worker), median cold/warm/offline ms to visible lock 452/315/349 and through control 1497/402/417. HTTP body bytes 9385021/0/0. No Supermium, full asset download or battle timing. Full source transfer slow, staged original UI and full build remain required in CI.
- Verify push gates and hosted sw.js SHA-256 5d68463df5f3e47d1159131e404c00f3e57170fdd83e115c9fce868e7a8c5e5d. Still open: unavailable old media without matching copies, safe cache retention, town rendering, other 409s and solo coverage.

### Gameplay joining a full download before update discovery • 2026-12-29
- Parent 1e1481e9 matched hosted sw.js. Pages 52537101152, native and storage passed. Historical job 161560711902 timed out on a click. No current push or manual run in progress.
- Reproduced in Node and Chromium 143: a manual download sees a newer map on the host. A live request joining that download failed despite a matching sibling. Keep live demand on the shared task and check it after the local probe. Reuse only verified same-type content with existing alias bounds. No new bulk-only fallback, cache eviction, activation, save, settings, lock or game data changes.
- Node 3 failures on parent with new tests, 65/65 passed on candidate. Local Chromium held the first map request until a real fetch joined: parent failed to fetch, candidate served the old map via one sibling request, finished download and read offline with progress intact. Browser lifecycle and separate parent → candidate → parent passed (two tabs, interrupted update and migration, backup, repeat login, offline rollback). Storage/API/preview/backup 12/107/8/17 and native 29 passed with verified Pages engine and build modules linked locally.
- Isolated loopback Chromium 143, three fresh profiles, 46 hash-checked Pages shell files plus candidate worker. Median cold/warm/offline ms to password input 360/335/377, through control 1302/394/448. HTTP response body bytes 9385060/0/0. No full media, battle or Supermium timing.
- Check this push's Pages build, original UI, deployment and other gates in Actions. Expected sw.js SHA-256 5f6026e31afdf1c34de16500841ce1fabc304c5647298eafb82cbf441b67eeba. Continue unavailable old media without matching copies, safe retention, town performance, other 409s and solo coverage.
