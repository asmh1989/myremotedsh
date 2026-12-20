# P2-06 T5 synthetic long-history fixture

`make-t5-session.cjs <isolated-runtime-dir>` adds one `session-<uuid>` folder to
that runtime's `home/sessions` directory. It is a **test-only** fixture: use an
isolated runtime such as `%TEMP%\dsh-native-p205`, never a real user runtime.
The generated session has 500 rounds (3005 stored records): 500 user and 500
assistant visible messages, plus hidden turn/step/meta events. The last answer
contains a 420-line code fence, a 12-column table, an image placeholder and
the text `P206 T5 末尾锚点。`.

The script emits the session id; refresh the native list, search by the id and
open the row. Records need `step/start` before `assistant/message`, a model
`message.source`, and `data.turn`/`data.step`/`data.stream: []`, because the
Host validates restored session logs. A `session/title` `messageSeqs` entry
must cite a real earlier human `user/message`.

Add `--unknown` to append a `{type:'p206-unknown-block',payload:{...}}` block
to every assistant message. On the 2026-12-20 HAP `fa3159a7…` session
`session-812a41f1-cf24-41b8-b68c-4630f6939c3d`, its first page loaded 360
events / 60 user / 60 assistant in 40 ms and rendered the placeholder
`[暂不支持的内容块：p206-unknown-block]` at the expected row; the payload
text did not appear in the UI dump. That variant was only checked on page 1
(not re-paginated through all 9 pages).

Observed on the 2026-12-20 isolated 3093 Host / HAP `cef75fdf…` after raising
`HISTORY_PAGE_SIZE` from 6 to 120: the first page was 360 events / 60 user /
60 assistant, and one `加载更早消息` click gave page 2 at 720 events / 120
user / 120 assistant (62 ms). The first visible question/answer anchors stayed
at the same rows after that 120-message prepend (new answer 440 appeared above;
question 441 remained at y924). Continuing older loads gave pages 3..9 at
1080, 1440, 1800, 2160, 2520, 2880, **3005 events** respectively; page 9 had
`用户 500 · 助手 500 · 隐藏 2005`, no load-older control, and the earliest
round 1 was reachable. Each older click added 240 visible messages (60 rounds)
except the last partial page.

The list must be scrolled back to its top before each `加载更早消息` click. A
`uitest uiInput swipe` on the heavy 420-line code / 12-column table view took
22.65 s and moved only two rounds; `uitest uiInput fling 660 700 660 1500 5000
10000` took about 0.8 s and moved 2-3 rounds, so the full pass used fling. This
is an HDC/uitest driver observation, not an app frame-rate measurement.

Still not covered: unknown content-block fixtures, duplicate/reconciled
revision injection, memory/frame metrics, and a formal p50/p95 run. Do not
mark T5 fully accepted from this fixture alone.

No runtime secrets, cookies, owner URLs or session content from real users
belong in this directory.

## MF-2 timing automation (2026-12-20)

The manual Host-suspend runs are now encoded as a reusable driver instead of
being repeated click-by-click:

- `mf2-host-hold.ps1` — the isolated-Host timing control. It calls
  `NtSuspendProcess`/`NtResumeProcess`, signals ready/done files, and resumes
  at its timeout if the driver fails. Only use it with the isolated test Host,
  never the user's real Host.
- `mf2-device-driver.mjs` — HDC/uitest wrapper with UI-tree parsers and
  **text/bounds-based selectors** (`tapButton`, `tapClickableText`,
  `tapRowContaining`, `waitFor`), named UI captures, JSONL trace, and
  count-only Host snapshots via `mf2-truth.mjs`. Use `inspect` to print the
  current TextArea/save-toggle/event/button state read-only. The driver does
  not read or print the owner URL/token.
- `mf2-scenario-remount-edit-revert.mjs` — the automated A3 subcase: save a
  marker, hold Host, Send, unmount via the real dialog → Connect page, resume
  and check exactly one new rpcId/human; continue/reopen, hold Host again,
  assert the unconfirmed guard, insert `X`, KEYCODE_DEL back to the original
  text, resume, assert “已回读确认” preserves the newer-version draft, check
  Host counts, then clear. It reaches the controls by their current text and
  bounds, not fixed coordinates.

Example final smoke (isolated runtime and session only):

```
node tools/native-p206/mf2-scenario-remount-edit-revert.mjs \
  --session session-c68a2aa6-54dd-413f-bbd1-c665f4a28688 \
  --marker MF2-AUTO-A3-20261220T1734 \
  --runtime %TEMP%\dsh-native-p205 --host-pid 6344 \
  --out %TEMP%\mf2-auto-a3-4 --expected-human 19
```

Result on the `ba2990d` HAP: 18 checks passed, baseline human19 → human20,
exactly one added rpcId (`e446a1c4-e635-4de2-b7a2-fac028756ba2`), event192,
and the scenario ended after the real 清除. This validates the driver; it is
still author-run timing evidence, not independent acceptance, and the
candidate is not changed by the run. The script runs one request, so never
run it against a real user session.

The driver has its own Node parser tests:
`node --test tools/native-p206/mf2-device-driver.test.mjs`.

Known limit: scripted ACK/history ordering uses Host suspend time windows, not
a deterministic virtual clock. D1/D2 independent-review defects are code
defects in the current candidate, not drivers; they require code fixes and
new regression tests before another candidate is built.
