# P2-06 T5 synthetic long-history fixture

`make-t5-session.mjs <isolated-runtime-dir>` adds one `session-<uuid>` folder to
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

Observed on the 2026-12-20 isolated 3093 Host / HAP `5319af62…` (before the
draft-save truth reinstall; the history code was unchanged): the first
page was 150 events / 25 user / 25 assistant; one load-older click gave page 2
at 168 events / 28 user / 28 assistant. The first visible question/answer
anchors stayed at the same rows after prepend (new answer 475 appeared above).
The list has to be scrolled back to its top and `加载更早消息` tapped; with
`HISTORY_PAGE_SIZE = 6` each older click adds only about 3 rounds (18 events).
An automated run reached page 10 (312 events, 52 user/assistant) but was
stopped: the heavy code/table page was slow (a single 250–300 ms swipe command
took about 4.5 s wall time), so the full 3005-record / ~157-page walk was not
completed and no p50/p95 claim is made. No unknown-content-block fixture was
generated yet.

No runtime secrets, cookies, owner URLs or session content from real users
belong in this directory.
