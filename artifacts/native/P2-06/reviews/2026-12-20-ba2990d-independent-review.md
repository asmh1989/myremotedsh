# MF-2 independent defect review — candidate `ba2990d`

Date: 2026-12-20 (Asia/Shanghai). Reviewers: two independent read-only
subagents; neither used the emulator or modified source. This is a defect
review, **not formal acceptance**. MF-2 remains OPEN; P2-04/P2-06 and all
acceptance boxes are unchanged; Web remains the default.

The review was requested after the user's direction to stop serial
hand-authored self-tests and review the finished candidate early. Findings
below are defects in the state machine; they are not proof of a duplicate
RPC on a real Host.

## High — D1 / F4: a queued stale snapshot can persist a marker for a
## request whose marker save failed (false `unconfirmed` after cold start)

`sendComposer` locks `posting` and calls `saveJournal(candidate with marker)`
(`NativeWorkspacePage.ets:6402`, source `ba2990d`). Before it settles, Back
calls `flushPersistedDrafts()` (`:5844-5847`). `beginDraftSave` does not
block another save while one is in flight, so a second snapshot built from
the still-`posting` map (also containing the marker) is queued behind the
first (per-login FIFO, `ComposerDraftStore.ets:51-57`; payload fixed before
enqueue at `:93-108`).

If the first save returns `false` or rejects, `abortUnsentComposerSend(...,
clearPersistedMarker=false)` (`:6427-6434`) marks the attempt failed but
does not write a sans-marker snapshot. The already-queued second snapshot
can then write successfully, leaving the never-dispatched marker in the
vault. Cold start calls `restoreUnconfirmedSend` and shows `unconfirmed`
forever although Host never saw that rpcId. No prompt RPC was issued after
the failed save.

The independent audit exercised the real reducer/payload part (posting
payload contains the rpcId; after `failed` a fresh payload omits it; the
serialized old snapshot still cold-restores to `unconfirmed`). The page
queueing step is proven from the source lines above. Existing tests never
run two overlapping snapshots with a false first result.

## High — D2 / F1: a Host-confirmed queue removal is dropped after
## navigation, leaving the queued guard unreleasable

An accepted queue send remains a durable guard. Tapping remove increments
`composerQueueRemoveToken` and sends `session/updateQueue`.
`backToList`/`openHistory` call `resetComposerQueue` and bump the token
(`:6668-6680`; called at `:5817`, `:5867`). The `{accepted:true}` callback
returns at the token/session/screen check (`:6771-6775`) before calling
`releaseQueueGuardAfterConfirmedRemoval` (`:6796`, `:6819-6839`).

The queue item is gone, so there is no row to retry; no `user/message` with
that rpcId can arrive. The pending entry stays `accepted/queued` (or
`unconfirmed/queued` after cold start; `rehydrateComposerPendingForMount`
keeps `queued`) and no other path calls `releaseQueuedSend`. Sessions remain
locked until a vault reset/logout. This became consequential after
`36ee20a` stopped releasing immediately on queue acceptance.

## High — F2: local `queued` is only a guess; confirmed removal cannot
## release a prompt Host actually queued (also missing optional rpcId)

All prompt args use `mode:'queue'` (`composer-attachments.ts:822`), but the
page stores `queueMode = this.composerTurnRunning` (`:6270`, `:6321-6323`).
During `openHistory` that flag is forced false (`:5786`) and during
reconnect/re-follow (`stopConversationFollow`/`startConversationFollow`) it
is also false until a refresh. If Host already has a running turn it
enqueues the prompt while the page stored `queued=false`. On
`accepted:true` the non-queue branch still leaves accepted and clears the
draft; a later queue-row removal is accepted, but
`releaseQueueGuardAfterConfirmedRemoval` requires `pending.queued`
(`:6821`) and `releaseQueuedSend` also requires it
(`composer-pending.ts:698`). The guard never clears.

Separately, queue parsing can accept an item with absent optional `rpcId`
as `''` (`composer-queue.ts:195`); equality with `pending.requestId` then
also fails. Tests always create queued sends with `beginSend(..., true)` and
do not exercise the racing flag or absent rpcId.

## High/Medium — F3: edit-to-empty during the opt-in load is lost, and an
## old draft version can be restored beside an idle guard

`setComposerJournalDraft(..., text='')` deletes the record
(`composer-journal.ts:527-530`). `mergeComposerJournalDrafts` overlays only
existing records (`:551-565`), so an empty edit made during the async vault
read is indistinguishable from "no overlay". After `loadJournalResult`
resolves, the page restores the loaded text whenever `composerDraft` is
empty (`NativeWorkspacePage.ets:1003-1016`); the user's delete is undone
and stale text can return and become sendable.

Related version variant: if memory pending is `unconfirmed` bound to v2
while the vault still holds marker v1 + draft T1 (the post-send edit save
never reached disk), reconciliation sees current draft version v1 !=
entry.draftVersion v2 and deliberately keeps T1 (`:5995-6016`). The pending
becomes idle, but T1 is now sendable and one tap can re-issue text already
accepted under rpcId v1. Existing journal tests cover non-empty overlays
only.

## Low — F5: attachment wording update never applies at aboutToAppear

`restoreRememberedComposerState` (`:893-907`) calls
`composerPendingForCurrent()` while `historySessionId` is still empty
(`:671`), so the branch that updates `unconfirmed.hadAttachments` wording
never runs. Current `composerStatusText` reconstructs the hint from
`pending.hadAttachments` (`:6945-6946`), so there is no visible effect
today; other consumers would see the wrong error field.

## Unverified hypothesis (needs instrumentation; not counted as a finding)

Logout while a marker save is unresolved could still let the save
continuation issue a prompt before ArkUI propagates the parent prop:
`connectionGeneration` increments and `stage='switching'` is set
synchronously (`:627-630`), but the captured generation in the save callback
is the old prop; logout clears `loginTag` in `finally` after cleanup awaits
(`:668`). `draftSafetyEpoch` is not bumped on logout. This is not proven.

## Reviewer conclusion and next gate

`ba2990d` is not safe to accept: F1/F4 are high-severity state-machine
defects; F2 and F3 are additional high-severity paths not covered by the
521-pass suite. Test-audit also flagged that most page wiring tests are
substring/index checks and that the MF-2 state tests mirror the page rather
than executing it. Fixes need focused regression tests, then another
independent review before a new candidate/HAP is built.

Candidate source, acceptance numbers, and the installed HAP are unchanged
by this review. Web stays default.

## 17:44 re-review of partial fix `abab13d`

The original independent reviewer re-read the uncommitted D1/D2/F2 diff and
ran `node --test tests/unit/composer-*.test.ts` (186 pass) and the full
suite (533 pass, 0 fail, 0 skipped at that point). Verdict:

- **F2 closed** by the safe exact-rpcId/exact-attempt reducer and helper
  truth-table changes. Missing/empty rpcId still conservatively cannot
  release a guard.
- **D1 original sequence closed** (barrier defers a Back/second-session flush
  snapshot while the send save is unresolved; false/reject rebuilds from
  failed/no-marker state). Residual: when the page is disposed before both
  an overlapping second-session send snapshot and the failed marker save
  settle, the deferred cleanup is dropped by the `!this.disposed` gate and a
  cold start can still show a false `unconfirmed` for A. No duplicate RPC.
- **D2 same-live-page sequence closed**; still open when a replacement page
  P2 recalled the guard before P1 receives accepted:true: P1 releases its
  dead map, P2 keeps its own guard and can write it back. The initial
  disposed release also caused a new stale-write risk; commit `abab13d`
  adds an early `disposed` return before release/remember/flush. This makes
  the disposed receipt a safe no-op, but does not close the cross-page gap.
- **F3 and F5 untouched**. Tests for page wiring remain substring assertions,
  not executed controller interleavings.

This is a partial fix, not acceptance. The installed HAP and old device
evidence remain `ba2990d`; no new build was made. MF-2 stays OPEN.

## 18:00 round-7 re-review — F3/F5 and R1 (commit `2e04288`)

Independent read-only re-review on `321aa85` plus the uncommitted F3/F5 diff:

- **F3 edit-to-empty during a pending opt-in load — fixed in-page and after a
  same-process remount, including remount while the load is still pending.**
  The successful merge suppresses loaded base records for explicitly cleared
  session ids; a newer non-empty overlay still wins, other sessions are
  unaffected, and failed/token-invalidated loads retain the tombstones.
- **R1 found mid-review and then closed**: the cleared-session tombstones
  originally lived only in a page field and were lost if the page unmounted
  before the load resolved. `ComposerMemorySnapshot.clearedSessions` now
  carries a clone through remember/recall; the page restores it before the
  new load, clears it after a successful merge, and later remember stores
  the consumed empty list. `forgetComposerMemory` still blocks late remember
  for that login. Fresh helper/memory regression tests cover remember →
  recall → merge, clone isolation, retype wins, and forget isolation.
- **F3 superseded-version drop** is correct at the reducer/page-call level:
  only loaded drafts bound to an older superseded send are removed by exact
  version; the current live version and its guard remain, and the later
  reconciliation cannot make the old text sendable. The regression is a
  helper-level synthetic sequence; the page's dynamic harness remains
  absent.
- **F5 attachment wording** is fixed by passing both wording variants into
  `rehydrateComposerPendingForMount` and selecting by each entry's
  `hadAttachments`; the old visible-session-dependent block is removed.

Full suite: **539 pass / 0 fail / 0 skipped**. No device/HAP verification was
done for this diff. The process-memory tombstone is still lost if the
process dies while an edit is unsaved — the ordinary durability boundary.
The D1/D2 disposed/cross-page residuals from the 17:44 review remain open.
MF-2 stays OPEN; this is not formal acceptance and no box is ticked.

## 18:10 round-8 re-review — D2 same-process cross-page bridge (commit `bf6f5d1`)

Two independent read-only reviews examined the bridge. The test audit first
found a fail-to-release window: a live page whose vault guard was not loaded
yet calls `releaseQueueGuardAfterConfirmedRemoval`, gets `false`, and used to
discard the verified accepted receipt. Fixed by recording the receipt via
`reportComposerQueueRemoval` when the live helper returns false; a direct
successful release records nothing, and the disposed path still only
records. The final re-review includes that fallback.

- `composer-memory.ts` now has a login-scoped, process-only ledger of
  Host-confirmed queue removals and a listener registry. Only
  `outcome.ok && accepted:true` with exact non-empty sessionId/rpcId can
  record or apply.
- `applyComposerQueueRemovals` releases only a durable same-session pending
  with exact non-empty rpcId via `releaseQueuedSend` using that entry's
  current attempt; the local `queued` guess is ignored. A second apply is a
  no-op. A ledger entry is consumed only after the first listener returns
  true: the page returns true only after state mutation, attachment settle,
  remember and flush.
- Page lifecycle: restore memory → attach listener → drain, then enable/load;
  after `restorePersistedSendGuards` the load drains again; detach is first
  in `aboutToDisappear`; the callback re-checks disposed and captured
  loginTag. A disposed accepted receipt only reports the confirmation, never
  touches its dead map or flushes stale state. All maps are cleared by
  `forgetComposerMemory` and forgotten tags cannot register/report/drain.
- **Verdict: D2 same-process cross-page residual closed**, including a page
  already mounted before the disposed receipt and a live page whose guard is
  only restored from the vault afterwards. No wrong-release or double
  side-effect path was found. Full suite: **547 pass / 0 fail / 0 skipped**.

Remaining boundaries recorded, not waived: the ledger is process memory
only (a process death after the accepted receipt but before the vault is
updated loses the confirmation; cold start can still load `unconfirmed`
with the queue row gone); unmatched ledger entries persist until
logout/process exit; after a confirmed removal the old draft can still be
shown/sent (same as the earlier live removal semantics; UX decision not
made); two simultaneously live page instances remain an untested assumption;
page wiring tests are source-string checks and there is no dynamic page
harness, HAP build, or device evidence. **D1/F4 disposed/cross-process
residual remains open. MF-2 stays OPEN; not formal acceptance.**

## 18:21 round-10 re-review — D1 disposed same-process closure (commit `1747876`)

Two independent read-only reviews checked the 4-file diff on `c479189`
(550 pass / 0 fail). An earlier idea to mark every `posting` entry failed at
page teardown was rejected as unsafe: `posting` also covers a prompt whose
save already completed and whose `session/prompt` RPC is still awaiting its
outcome. Converting that to `failed` would allow an explicit retry after a
remount and duplicate the RPC.

The accepted fix tracks `dispatchedComposerRequestIds` on the page.
`dispatchComposerPrompt` records the requestId immediately before its single
`sdk.call('session/prompt')`; the other RPC call sites are other components
and never use this composer map. At `aboutToDisappear` (synchronously,
before `rememberComposerState`/flush), pure `failUndispatchedPostingSends`
moves only posting entries with non-empty requestId **not** in that list to
`failed`, preserving text/attempt/draftVersion/flags; exact attachment
attempts are settled rejected. A remaining posting entry may be an in-flight
dispatched request and stays conservative (`unconfirmed` on remount).
`markSendOutcome` and `rehydrateComposerPendingForMount` keep a failed entry
failed and retryable only by explicit user action. The list is recorded
before the call; an exception between record and call can only leave a
conservative posting, never a false failed.

No path was found to mark a dispatched/possibly-dispatched attempt failed,
and no prompt path in this page bypasses `dispatchComposerPrompt`. With the
same-process remount and a stale vault snapshot, memory is failed;
`restorePersistedSendGuards` skips non-idle entries, so the marker cannot
become unconfirmed; the post-load scheduled save writes a marker-free
journal. Barrier/flush was not changed; the disposed-post-settle flush is
still dropped.

**Verdict: D1 disposed same-process remount residual closed; no new safety
regression.** True process death while the save is unresolved (or before a
cleanup save lands) remains: memory is lost and the stale vault marker
restores `unconfirmed` for a request never sent. This is conservative
(blocks, no duplicate). Tests are meaningful pure-helper/reducer/disk checks;
wiring remains source-string only and there is no dynamic page harness,
HAP-specific D1 evidence, or formal acceptance. MF-2 stays OPEN.

## 18:28 round-11 integration audit

Read-only audit of HEAD `24ec4b1` (source identical to `1747876`) found **no
new code defect or cross-fix integration regression**. It verified that
`git diff 1747876..24ec4b1` is docs/artifacts only, that the on-disk HAP
matches size 5,209,367, mtime 18:20:01 and SHA-256
`964626BD8391E8D1EF2A21875FC3E3D109A47F5C1E6CD60470DAFE7D2A537A0B`, and
that the suite is 550 pass / 0 fail / 0 skipped. It found one documentation
identity defect: the current Snapshot still showed `ba2990d`, 521 tests and
the old HAP while newer rows showed the current candidate. Fixed in
`04d6db5` (top snapshot now `1747876`, 550 tests, `964626BD…`; old
`ba2990d` 16:51–17:18 entries explicitly labelled historical). The duplicate
next-step sentence was also removed.

The audit rechecked D1 settle × D2 ledger/listener × F3 tombstones:
`aboutToDisappear` detach → settle undispatched posting → remember → flush,
with `disposed` set later and no await in between; `rememberComposerState`
still carries cleared sessions; a D2 removal cannot release a D1-failed
entry. No cross-clearing or path to dispatch an already-failed posting was
found. Minor non-blocking residuals remain: dispatched ID list is not pruned
within a page lifetime; safety relies on future prompt paths going through
`dispatchComposerPrompt`.

Still prevents acceptance: true process-death cold start can restore
`unconfirmed` from an old posting marker (conservative, no duplicate); D2
ledger is process-memory only; no dynamic page harness; automatic A3 on the
new HAP is one author-run 18-check subcase, not D1-specific coverage; no
independent acceptance and A1–A5 not overall validated. **MF-2 stays OPEN.**
