# P2-06 native workspace release verification — interim evidence

**Status 2026-12-20: NOT ACCEPTED. Default entry remains Web.** This directory is
only an interim evidence bundle; it is not the final release sign-off and none
of the P2-04 / P2-05 / P1-05 / P2-06 acceptance boxes may be ticked from it.

## Candidate facts (latest, 11:01)

- App code: main `566ec3e` on top of `3103903`; it adds the compact
  large-font landscape composer (one-line Preset/model options, hide only
  helper/limit copy, keep add-image) so the history strip and primary composer
  no longer overlap at system font 1.45 in 744×440vp.
- Installed HAP: SHA-256
  `c08281240343891ca323b4a82586fc8716061bf3476b3123cf6c46348fddfa63`,
  4,988,227 bytes, mtime 2026-12-20 11:01:51.959. Device `127.0.0.1:5555`,
  package `com.asmh1989.dshremote`, EntryAbility; coldstart after install was
  followed by DMS Rotation 3/landscape, and it was returned to Rotation 0 and
  标准 font after the test.
- Unit tests: **480 pass, 0 fail** (`evidence/p2-06-unit-480.txt`);
  `hvigorw assembleHap` succeeded in 12.252 s (`evidence/p2-06-build-566ec3e.txt`).
- Previous candidate (kept as provenance for rows below): main `3103903`, HAP
  `cf446b8b93ee959f7da40894ce087975c8ea9623bb4007f4cc4ba55fc434fe3e`,
  4,982,376 bytes, mtime 10:56:20.231, 479 tests. Evidence captured on that or
  earlier HAPs is not a current-candidate gate result unless re-run above.
- Host used for the T5 / draft / timed work: isolated 3093 runtime
  `%TEMP%\dsh-native-p205` (no real API key).
- `evidence/SHA256SUMS.txt` covers every file in `evidence/` except itself.

## Evidence captured so far

| Area | Evidence in `evidence/` | What it actually shows |
|---|---|---|
| P2-05 timed engage | `p2-05-timed-engaged.xml`, `p2-05-timed-e2e.txt` | After an option was clicked before the deadline, UI reported the countdown stopped / attachWait held; the Host accepted a timed answer after 10,030 ms. This run predates the last draft-truth/IME/page-size HAP; those later diffs do not touch the timed path, but the current HAP was not re-run for timed. |
| P2-06 T4 main-page read reconnect | `p2-06-t4-fg1-disconnected.xml`, `p2-06-t4-fg4-background.xml`, `p2-06-t4-fg8-recovered.xml` | Stop 3093 Host → disconnected banner / list; foreground after background → immediate read reconnect; Host restart → list and workspace/follow labels recovered without a manual refresh. Backoff timings and attempt numbers were in the session notes, not these dumps. |
| P2-04 draft-save truth | `p2-04-draft-truth-memory-only.xml`, `p2-04-draft-truth-saved.xml`, `p2-04-draft-truth-cleared.xml` | `DraftTruth11` first showed `12 字 · 草稿仅本次运行（未开启本机保存）`; enabling showed `已加密保存本机…`; disabling showed `已关闭并清除本机保存的草稿` while keeping the in-memory TextArea text. It was tested on the draft-truth HAP before the final IME/page-size changes. |
| T5 1000-message full pagination | `p2-06-t5-page1-360.xml`, `p2-06-t5-page1-top-before-load.xml`, `p2-06-t5-page2-720-anchor.xml`, `p2-06-t5-page9-3005-final.xml`, `p2-06-t5-round1-earliest.xml` | Page size 120: page 1 360 events / 60 user / 60 assistant; page 2 720 / 120 / 120 in 62 ms, with question 441 still at y924 and answer 441 at y1272 (new answer 440 appears above). Pages 3–9 loaded 1080, 1440, 1800, 2160, 2520, 2880, 3005 events; page 9 showed 500 user / 500 assistant / 2005 hidden and no load-older control; round 1 was reachable. This run was on the `cef75fdf…` HAP before the queue-token/IME changes; those changes do not alter pagination, but T5 was not re-run after them. |
| T5 unknown content block | `p2-06-t5-unknown-block-page1.xml` | `--unknown` variant `session-812a41f1…` loaded page 1 (360 events / 60+60, 40 ms) and rendered `未知内容` + `[暂不支持的内容块：p206-unknown-block]`; the raw payload string did not appear and there was no crash. Only page 1 was checked. |
| P1-05 max system font | `p1-05-font145-shell.xml`, `p1-05-font145-keyboard-draft.xml`, `p1-05-font-restored-draft.xml` | System font “特大” (1.45 on this emulator) with keyboard closed/open: shell, TextArea, send button, and draft footer stayed on-screen; draft `FontCur145` was `10 字 · 草稿仅本次运行（未开启本机保存）`. After restoring “标准”, the draft was still present. Only portrait 440vp at 1.45 was covered here. |
| P2-04 Ctrl+Enter | `p2-04-ctrl-enter-sent.xml` | After `uitest uiInput keyEvent 2072 2054` (Ctrl then Enter), UI showed the sent `CtrlEnterSmoke` user bubble and a Host prompt log with 15 chars; the Host has no API key so the following model call failed as expected. The plain-Enter attempt inserted a newline. No physical keyboard was tested. |
| P1-05 sensor rotation on fc1397c | `p1-05-rotation-ledger.txt`, `p1-05-rotation-landscape-list.xml`, `p1-05-rotation-landscape-draft.xml`, `p1-05-rotation-portrait-return.xml`, `p1-05-rotation-dms.txt`, `p1-05-rotation-hilog.txt` | After adding `orientation: auto_rotation`, emulator rotation actually changed DMS from rotation 0 (440x744) to 90 (2232x1320) and the app's dump coordinates showed the landscape layout. In landscape the filtered list showed 55f; the 55f history showed header/events/composer/send within 1320px height, accepted draft `ROT20`, and the draft survived rotation 90→180→270→0 (portrait return). Before the config change repeated emulator rotation commands left DMS at 0. Only one light session at standard font was tested; keyboard-open landscape, 1.45+rotation, foldable widths, TalkBack and per-orientation scroll anchor remain untested. |
| P1-05 landscape keyboard on 3103903 | `p1-05-keyboard-offset-ledger.txt`, `p1-05-keyboard-resize-failure.xml`, `p1-05-keyboard-offset-landscape-open.xml`, `p1-05-keyboard-offset-landscape-typed.xml`, `p1-05-keyboard-offset-landscape-closed.xml`, `p1-05-keyboard-offset-portrait-return.xml`, `p1-05-keyboard-offset-portrait-keyboard.xml` | Found a real regression on fc1397c: with RESIZE, opening the landscape keyboard cut the tree at 654px and the TextArea/draft/send disappeared. Switched EntryAbility to OFFSET (main 3103903). Retest: landscape TextArea stayed at y490–634 with send at 536–589 above the keyboard; typed `ROT21`, footer `5 字`; Back restored the layout; portrait rotation kept `ROT21`, and opening portrait keyboard kept the TextArea at y1129–1273 with send visible. Still one baseline device/light session/standard font; not foldable, 1.45+keyboard, TalkBack or rotation-while-keyboard-open. |
| P1-05 font 1.45 + landscape on 566ec3e | `p1-05-font145-landscape-ledger.txt`, `p1-05-font145-landscape-overlap.xml`, `p1-05-font145-landscape-overlap.png`, `p1-05-font145-landscape-compact.xml`, `p1-05-font145-landscape-compact.png`, `p1-05-font145-landscape-compact-scrolled.xml`, `p1-05-font145-landscape-compact-keyboard.xml`, `p1-05-font145-landscape-compact-keyboard.png`, `p1-05-font145-landscape-portrait-return.xml`, `p1-05-font-standard-restored.xml` | Found a real 1.45-font landscape overlap: Session ID hit the preset row and the conversation disappeared. Final fix adds compact-large-font landscape mode: one clickable Preset/model line plus add-image, hides only helper/limit copy. Retest: header/live/footer/options/add-image/TextArea/send all non-overlapping; error message reachable by scrolling; keyboard open leaves TextArea/send/compact controls visible, `FNT145` entered (`6 字`); compact Preset/model both open their pickers; rotation back to portrait keeps the draft. Restored 标准 via Settings: normal preset/model rows and limits text return, compact options gone, draft kept. Only one light session/440vp phone; attachment drafts, queue, streaming, TalkBack not covered in compact mode. |
| P1-05 rotation while keyboard open (standard font) | `p1-05-rotation-keyboard-ledger.txt`, `p1-05-rotationkeyboard-portrait-open.xml`, `p1-05-rotationkeyboard-landscape.xml`, `p1-05-rotationkeyboard-landscape.png`, `p1-05-rotationkeyboard-landscape-typed.xml`, `p1-05-rotationkeyboard-portrait-return.xml`, `p1-05-rotationkeyboard-portrait-closed.xml` | Opened the portrait keyboard on 55f with `FNT145`, then rotated left: keyboard stayed open, TextArea stayed at [60,493][1967,637] in landscape, send/preset/add-image/footer visible. Typed `x` → `FNT145x`; rotated right back to portrait: value still present with keyboard open; Back hid keyboard and preserved `FNT145x`. Covers both directions, standard font only (1.45 keyboard was opened after rotation rather than rotated while open). |
| P1-05 filtered zero-result list state | `p1-05-empty-search-ledger.txt`, `p1-05-empty-search.xml`, `p1-05-empty-search-cleared.xml` | Typed nonexistent `NoSuchSessionZ9` in portrait search: list showed 共0 group / 匹配0 of11, 没有匹配的会话 plus explanation and 清除搜索与筛选. Clicking clear restored 共11, 空对话7, CtrlEnterSmoke and empty search field. This is the filtered-list empty state, not a Host with zero sessions nor loading/error empty states. |
| T5 full pagination on current 566ec3e | `p2-06-t5-current-full-ledger.txt`, `p2-06-t5-current-page1.xml` … `p2-06-t5-current-page9.xml`, `p2-06-t5-current-page1-top.xml`, `p2-06-t5-current-page8-top.xml`, `p2-06-t5-current-top.xml`, `p2-06-t5-current-bottom.xml` | Current HAP clicked 加载更早消息 through all 9 pages of the no-unknown 1000-message fixture: 360→720→1080→1440→1800→2160→2520→2880→3005 events (500 user, 500 assistant, 2005 hidden), UI times 113→478 ms. After page 9 top has no load-older button and shows 合成问题 1; bottom footer says 已到最早：共 9 页、3005 条事件. Anchor held: question441 at y924 before/after page1→2; question21 at y924 before/after page8→9 while answer20 appeared above. UI elapsedMs only, no formal p50/p95 or frame/memory metrics; unknown-block variant not re-opened in this run. |
| P1-05 widefold 460↔940 on 566ec3e | `p1-05-widefold-ledger.txt`, `p1-05-widefold-open-list.xml`, `p1-05-widefold-open-list.png`, `p1-05-widefold-close-list.xml`, `p1-05-widefold-close-list.png`, `p1-05-widefold-close-history.xml`, `p1-05-widefold-close-draft.xml`, `p1-05-widefold-close-draft.png`, `p1-05-widefold-open-draft.xml`, `p1-05-widefold-open-draft.png`, `p1-05-widefold-close-again-draft.xml`, `p1-05-widefold-close-again-draft.png` | Real widefold state transitions on the 3092-paired widefold instance: DMS 2584×1828 (939.6×664.7vp, Rotation3, fixed sidebar) ↔ 1264×1848 (459.6×672vp, Rotation0, single column). Opened session 814ba92c at 460, typed `Fold460`, unfolded/refolded with the exact draft retained; 24 events / page1 44 ms stayed unchanged around the fold and sidebar switched at 940. A noWindow start+foldedState attempt crashed the emulator and contributes no geometry; normal window succeeded. Uses host 3092 (24 sessions/2 projects), not 3093; one short single-page session, no anchor beyond one page, no keyboard/font/theme on widefold. |
| P1-05 rapid draft/anchor switching on f237 | `p1-05-switch-loop-ledger.txt`, `p1-05-switch-loop-A11.xml`, `p1-05-switch-loop-B10.xml` | 21 visits across two light sessions (20 transitions = 10 A→B→A round trips): every visit re-read the exact TextArea text (A: 0→11 `a`; B: 0→10 `b`), confirmed the top message anchor (`P204pendingcheck` / `CtrlEnterSmoke`), appended exactly one ASCII char, and returned to the list. Counts stayed 20 (A) and 22 (B); no message was sent. This was portrait 440vp/default font with non-scrolled light sessions, so it does not prove T5 scrolled-anchor isolation, other widths, fonts or TalkBack. |
| T4 write freeze on f237 | `p2-06-t4-write-freeze-f237.xml` | With the Host stopped and draft `FreezeRO17` present, the read-reconnect banner showed; the send Button was disabled (`enabled=false` in the dump) and Ctrl+Enter showed `实时通道正在重连，暂时不能发送；草稿已保留，恢复后请再确认发送。` while the draft stayed. This was the first subsequent Host restart that produced the 401 row below, not a successful recovery. |
| T4 401 / re-pair on f237 | `p2-06-t4-401-connect-page.xml`, `p2-06-t4-401-re-paired.xml`, `p2-06-t4-401-hilog.txt` | After stop/start of the same isolated 3093 runtime, the next auth check logged `phase=unauthorized status=401`; no further read reconnect attempts followed. The app cleared its stale credential, showed `登录状态已失效，请重新申请配对以继续。`, issued a one-time pairing request approved via owner-rpc, and returned to session 55f connected after re-pair. Draft `FreezeRO17` was not present after the re-pair flow. This is one 401 path only; 403 was not exercised. |

## Still required before release acceptance

- Real Chinese IME candidate/preview verification (the `previewText` guard is
  only compiled + static-tested); real hardware keyboard; full large-font,
  rotation, foldable, and TalkBack matrix.
- T5 unknown event kind, duplicate/reconciled revision injection, frame/memory
  metrics and a formal p50/p95 run.
- T4 403 keep-credentials behavior, write freeze for the other write entry
  points (only prompt send was device-checked on f237), workspace/follow-only
  loss, stale-frame races and before-receipt disconnect.
- Current-HAP T9/T10 end-to-end regression; final capability table, acceptance
  records and release notes; independent red-team review.
- Only after those gates pass may the default entry switch to native with a
  manual fallback to Web. Do not change the default from this evidence.

Reproduction notes for the fixture are in
[`../../../tools/native-p206/README.md`](../../../tools/native-p206/README.md).
