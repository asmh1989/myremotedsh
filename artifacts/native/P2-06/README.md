# P2-06 native workspace release verification — interim evidence

**Status 2026-12-20: NOT ACCEPTED. Default entry remains Web.** This directory is
only an interim evidence bundle; it is not the final release sign-off and none
of the P2-04 / P2-05 / P1-05 / P2-06 acceptance boxes may be ticked from it.

## Candidate facts

- App code: `fcad266` (`fix(native): guard IME preview and add Ctrl+Enter send`).
  Current main `5d7be57` adds only the T5 fixture tool change (`--unknown` and
  the `.mjs` → `.cjs` fix); it does not change the app.
- Installed HAP: SHA-256
  `fa3159a7ecea80870b0fb8da33d936d370e21b02b9951516080c1930f9466960`,
  4,980,154 bytes, mtime 2026-12-20 10:33:40.636, coldstart
  10:33:42.141–.476. Device `127.0.0.1:5555`, package
  `com.asmh1989.dshremote`, EntryAbility.
- Unit tests: **476 pass, 0 fail** (`evidence/p2-06-unit-476.log`);
  `hvigorw assembleHap` succeeded in 12.481 s (`evidence/p2-06-build-hap.log`).
- Host used for the T5 / draft / timed work: isolated 3093 runtime
  `%TEMP%\dsh-native-p205` (no real API key).
- `evidence/SHA256SUMS.txt` covers every file in `evidence/` except itself.

## Evidence captured so far

| Area | Evidence in `evidence/` | What it actually shows |
|---|---|---|
| P2-05 timed engage | `p2-05-timed-engaged.xml`, `p2-05-timed-e2e.log` | After an option was clicked before the deadline, UI reported the countdown stopped / attachWait held; the Host accepted a timed answer after 10,030 ms. This run predates the last draft-truth/IME/page-size HAP; those later diffs do not touch the timed path, but the current HAP was not re-run for timed. |
| P2-06 T4 main-page read reconnect | `p2-06-t4-fg1-disconnected.xml`, `p2-06-t4-fg4-background.xml`, `p2-06-t4-fg8-recovered.xml` | Stop 3093 Host → disconnected banner / list; foreground after background → immediate read reconnect; Host restart → list and workspace/follow labels recovered without a manual refresh. Backoff timings and attempt numbers were in the session notes, not these dumps. |
| P2-04 draft-save truth | `p2-04-draft-truth-memory-only.xml`, `p2-04-draft-truth-saved.xml`, `p2-04-draft-truth-cleared.xml` | `DraftTruth11` first showed `12 字 · 草稿仅本次运行（未开启本机保存）`; enabling showed `已加密保存本机…`; disabling showed `已关闭并清除本机保存的草稿` while keeping the in-memory TextArea text. It was tested on the draft-truth HAP before the final IME/page-size changes. |
| T5 1000-message full pagination | `p2-06-t5-page1-360.xml`, `p2-06-t5-page1-top-before-load.xml`, `p2-06-t5-page2-720-anchor.xml`, `p2-06-t5-page9-3005-final.xml`, `p2-06-t5-round1-earliest.xml` | Page size 120: page 1 360 events / 60 user / 60 assistant; page 2 720 / 120 / 120 in 62 ms, with question 441 still at y924 and answer 441 at y1272 (new answer 440 appears above). Pages 3–9 loaded 1080, 1440, 1800, 2160, 2520, 2880, 3005 events; page 9 showed 500 user / 500 assistant / 2005 hidden and no load-older control; round 1 was reachable. This run was on the `cef75fdf…` HAP before the queue-token/IME changes; those changes do not alter pagination, but T5 was not re-run after them. |
| T5 unknown content block | `p2-06-t5-unknown-block-page1.xml` | `--unknown` variant `session-812a41f1…` loaded page 1 (360 events / 60+60, 40 ms) and rendered `未知内容` + `[暂不支持的内容块：p206-unknown-block]`; the raw payload string did not appear and there was no crash. Only page 1 was checked. |
| P1-05 max system font | `p1-05-font145-shell.xml`, `p1-05-font145-keyboard-draft.xml`, `p1-05-font-restored-draft.xml` | System font “特大” (1.45 on this emulator) with keyboard closed/open: shell, TextArea, send button, and draft footer stayed on-screen; draft `FontCur145` was `10 字 · 草稿仅本次运行（未开启本机保存）`. After restoring “标准”, the draft was still present. Only portrait 440vp at 1.45 was covered here. |
| P2-04 Ctrl+Enter | `p2-04-ctrl-enter-sent.xml` | After `uitest uiInput keyEvent 2072 2054` (Ctrl then Enter), UI showed the sent `CtrlEnterSmoke` user bubble and a Host prompt log with 15 chars; the Host has no API key so the following model call failed as expected. The plain-Enter attempt inserted a newline. No physical keyboard was tested. |

## Still required before release acceptance

- Real Chinese IME candidate/preview verification (the `previewText` guard is
  only compiled + static-tested); real hardware keyboard; full large-font,
  rotation, foldable, and TalkBack matrix.
- T5 unknown event kind, duplicate/reconciled revision injection, frame/memory
  metrics and a formal p50/p95 run.
- T4 401/403 stop-and-keep-credentials behavior, write-freeze device proof,
  workspace/follow-only loss, stale-frame races and before-receipt disconnect.
- Current-HAP T9/T10 end-to-end regression; final capability table, acceptance
  records and release notes; independent red-team review.
- Only after those gates pass may the default entry switch to native with a
  manual fallback to Web. Do not change the default from this evidence.

Reproduction notes for the fixture are in
[`../../../tools/native-p206/README.md`](../../../tools/native-p206/README.md).
