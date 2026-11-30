# Raven synchronization audit

| Location | Responsibility |
| --- | --- |
| `assets/app.js` · `save` | Persists the local view and draft cache. Updates the editor save message and records local storage failure. It does not enqueue cloud operations. |
| `assets/app.js` · `commitSync`, `syncResource`, `saveResourceSettingsToCloud` | Submit actual edits to the scope's IndexedDB outbox. Other document, flashcard, deck, taxonomy and resource actions also use this path. |
| `assets/app.js` · `connectApiAt`, disconnect, `stopSyncNetwork` | Validate the Cloudflare Access session, select the scope, and invalidate requests on a scope change. |
| `assets/app.js` · `applySyncProjection`, `activateView`, filters | Render the local projection and preferences. View activity does not enqueue synchronization. |
| `assets/app.js` · `pushAllToCloud`, `refreshSyncWhenAvailable`, `syncTransport` | Run one global flight and refresh on network availability, foregrounding and BFCache restore. |
| `assets/app.js` · `combinedSyncStatus`, `syncState`, `updateSyncIndicator` | Derive and display the global status from module results, the pending queue, connectivity and local persistence. |
| `assets/sync-v2.js` · `_pull`, `_run`, `_ack`, `_ackCommand` | Preserve the queue and revisions, validate acknowledgements and record the last completed sync after the queue drains. |

The previous `Synced` condition treated preserved legacy candidates as pending cloud work. A device with manual recovery candidates could successfully publish a resource, and a second device could read it, while the first continued to display `Saved locally`. A dormant Collections client could also be discarded during startup, which left manual retry unable to discover it without a reload. Local cache writes were not creating cloud edits.

Sync API requests and responses already use `no-store`. Vite emits hashed JS/CSS. The app has no registered service worker. Production CDN asset delivery and real-device cache freshness were outside the local verification.

Recovery candidates remain visible in the status popover. Revisions, command order, tombstones, and existing conflict resolution are preserved. The displayed confirmation time is the oldest last-completed time among active modules. It is recorded by the client when the server response has been applied.

Verification uses a running Raven build in two isolated browser contexts sharing a simulated protocol-v2 backend. Worker tests exercise the existing SQLite/D1-compatible projections and conflict handling. No production content was used by these tests.

## Follow-up on the residual mobile Notebook mutation

The reported device still has an actual pending Notebook mutation. Its type, revision, and relationship to the recovery item cannot be inferred from the aggregate counts. Open the sync popover on the affected device, then **Details → Download sync diagnostics**. This export contains queue IDs, UUID entity IDs, revisions, operation types, attempts, HTTP status, acknowledgement state and recovery links. It excludes content, endpoints and credentials. Older rows have no historical timestamps for attempts made before this change.

Two queue paths were verified locally. An invalid acknowledgement is retained and retried with the original frozen mutation ID, and is retired only after a matching valid receipt. A conflict at the head previously stopped the Notebook loop without classifying the pending mutation as blocked. The engine now reports the blocker, exposes the recovery action, and can retry an independent document or card without bypassing taxonomy or command ordering barriers. An orphaned predecessor opens a reviewable conflict and retains the pending edit. Existing recovery and backup history are preserved.

Flashcards use the existing layout measurement utility without invoking the Looseleaf renderer. Paper components and stock definitions used by the other views remain intact.
