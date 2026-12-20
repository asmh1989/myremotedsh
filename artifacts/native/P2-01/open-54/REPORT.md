# OPEN-54 inline Markdown fix candidate (P2-01 reader)

Status: **fix candidate for independent review; not accepted until reviewed**. No commit/stage was done.
v2 adds the follow-up for the reviewer-found quadratic unmatched-opener regression (below).
Scope: OPEN-54 only (`parseInline` emphasis pairing + streaming inline-code masking). Composer,
NativeWorkspacePage, acceptance checkboxes, default mode and the untracked `tools/native-p206/mf2-*`
automation files were not touched.

## Files changed

- `app/entry/src/main/ets/core/markdown/markdown.ts`
  - `collectEmphasisRuns` collects the delimiter runs for one (marker char, marker length)
    pair once per `parseInlineDepth` call: opener/closer runs need a non-whitespace
    character on their inner edge (a whitespace-only, flanking-like rule); the scan skips
    escapes, inline code spans, complete bracket links and bare http(s) URLs; a single `*`
    still never matches inside `**`. A stack pass pairs runs and builds an answer table so
    each `findClosing` lookup is O(log n) instead of rescanning the suffix. The pairing
    keeps the v1 semantics (nearest nested opener consumes its own closer before the outer
    run can close), verified by the differential check below.
  - `parseInlineDepth` rejects a space-adjacent opener before calling `findClosing`.
  - `stripInlineCode` is now a scan: backslash escape pairs are consumed as a unit and an
    escaped backtick is masked out of the odd-backtick count, while the old
    ``/`+[^`\n]*`+/``-equivalent matching (including a run of 2+ backticks pairing with
    itself) is preserved. The bare-URL matcher was extracted to `bareUrlAt` so the closer
    scan and the main inline loop share the same current-construct recognition.
  - Module signatures, exports and span/block data shapes are unchanged. Streaming repair
    still only appends `)` or `` ` ``; emphasis is never repaired.
- `tests/unit/markdown.test.ts` — four appended `OPEN-54` test blocks: the three functional
  regressions from v1 plus a long unmatched-opener performance guard (80k chars, < 1000 ms
  and literal-output assertions), and nested emphasis controls. No existing test was modified.
- `artifacts/native/P2-01/open-54/` — this report and the before/after evidence below.

## Tests (regressions were added first)

Node: `D:\HarmonyOS\command-line-tools\tool\node\node.exe` (v24.14.1).

| Step | Result | Evidence |
|---|---|---|
| Baseline `node --test tests/unit/markdown.test.ts` (before any edit) | **12 tests / 12 pass / 0 fail** | `before-markdown-tests.txt` |
| After adding the 3 regression tests, before the fix | **15 tests / 12 pass / 3 fail** (all 3 new tests failed) | `tests-with-regressions-before-fix.txt` |
| After the fix `node --test tests/unit/markdown.test.ts` | **15 tests / 15 pass / 0 fail** | `after-markdown-tests.txt` |
| After the fix `node --test tests/unit/*.test.ts` | **524 tests / 524 pass / 0 fail** | `after-full-unit-tests.txt` |
| After the performance follow-up (v2) `node --test tests/unit/markdown.test.ts` | **16 tests / 16 pass / 0 fail** | `after-v2-markdown-tests.txt` |
| After the performance follow-up (v2) `node --test tests/unit/*.test.ts` | **533 tests / 533 pass / 0 fail** | `after-v2-full-unit-tests.txt` |

The three new tests cover: literal `*`/`**` before paired emphasis in the same paragraph
(plus `int *p`, `**kwargs 和 **粗体**`, `a * b * c`, and `parseMarkdown` streaming);
escaped backtick prose (plus real/escaped-backslash backticks and old code-span controls);
and escape/code-aware closer scanning with existing paired emphasis/code/fence controls.

## Probe before -> after (`probe-open54.mjs`, outputs `before.txt` / `after.txt`)

| Input | Before | After |
|---|---|---|
| `计算 2 * 3 的结果，*重点* 说明` | italic ` 3 的结果，`, text leaves `重点* 说明` | only italic `重点`; `2 * 3` literal |
| `2 ** 3 = 8 和 **粗体**` | bold ` 3 = 8 和 `, text leaves `粗体**` | only bold `粗体`; `2 ** 3` literal |
| `变量 int *p 和 *重点* 说明` | italic `p 和 `, text leaves `重点* 说明` | only italic `重点`; `int *p` literal |
| `**kwargs 和 **粗体**` | bold `kwargs 和 `, text leaves `粗体**` | only bold `粗体`; leading `**kwargs` literal |
| `a * b * c` | italic ` b ` | no styling, text unchanged |
| `反引号 \` 示例` (streaming repair) | repair appended a trailing `` ` `` | repair unchanged |
| `- 列表 \` 和 **粗**` (streaming repair) | repair appended a trailing `` ` `` | repair unchanged; `粗` still bold |
| Paired controls (`**粗体** 和 *斜体*`, `***重要***`, `~~删除~~`, inline code, fenced code) | correct | unchanged (same styled spans / block kinds) |

The escalation probes (`int *p` / `**kwargs`) also pass because the scan lets the nearest
nested opener take its own closer; they are covered by the new unit test.

## Performance follow-up (v2, unmatched openers)

The v1 `findClosing` rescanned the remaining suffix for every unmatched opener, so
`parseInline('*.ts '.repeat(n), true)` was quadratic (reviewer measured 78.95 ms at 2000
tokens / 10k chars and 311 ms at 20k chars). v2 collects the runs once per (marker char,
marker length) per inline parse and answers each opener lookup from the precomputed stack
pairing / answer table.

`bench-open54.mjs` (same streaming `parseInline` call, median of 1-3 timed rounds after one
warm-up; node v24.14.1; `*.ts `.repeat(n)`, no valid closer):

| tokens | chars | v1 before (median ms) | v2 after (median ms) |
|---|---|---|---|
| 2000 | 10000 | 126.967 | 0.798 |
| 4000 | 20000 | 369.820 | 1.581 |
| 8000 | 40000 | 1649.727 | 1.948 |
| 16000 | 80000 | 5942.528 | 5.492 |

Evidence: `bench-v1-before.txt`, `bench-v2-after.txt` (`bench-head-reference.txt` records the
pre-OPEN-54 HEAD implementation at 0.90/0.68/1.95/1.44 ms; that implementation mis-styles the
same input, so it is context only). Scaling is now near-linear: 8x chars costs ~7x time
instead of ~47x. The new test's 80k-char input took 5942 ms on v1 and is asserted under
1000 ms; the v2 markdown test file (including this test's extra `parseMarkdown` pass) runs in
~33 ms for that test.

Equivalence to v1: a throwaway 60,000-string randomized differential check (delimiter runs,
escapes, code spans, brackets/URLs, spaces) found **0 differences** between v1 and v2 for
`parseInline` (streaming and non-streaming), `parseMarkdown` (streaming and non-streaming)
and `repairStreamingMarkdown`; a further 9,000 longer strings (20-49 tokens, streaming and
non-streaming inline + streaming block parse) also gave 0 differences. `after-v2.txt` is
byte-identical to `after.txt`; the retained answer prefix sweep is unchanged
(`prefix-sweep-after-v2.txt`; summary in `equivalence-v2.txt`).

## Retained-answer regression sweep

`prefix-sweep-open54.mjs` -> `prefix-sweep-after.txt` (every streaming prefix of the three
retained fix answers, 682 prefixes total):

```
prompt-fix-literal-stars.json: prefixes=108; repairChanged=1; unexpectedChange=0; throws=0
prompt-fix-stream-markdown.json: prefixes=562; repairChanged=123; unexpectedChange=0; throws=0
prompt-fix-scroll.json: prefixes=12; repairChanged=0; unexpectedChange=0; throws=0
```

Counts are identical to `red-audit/prefix-sweep-round2.txt`; every changed prefix is still
exactly `prefix + "`"` or `prefix + ")"`, and no parse/repair throws. An additional local
throwaway differential check (not retained) found no streaming styled-span change over any
prefix of the retained fix answers and `prompt-rich.json`, and no `repairStreamingMarkdown`
difference on random token strings that lack an escaped backtick.

## Residual gaps / remaining behavioural risk

- **Not full CommonMark.** This is the requested minimal delimiter-run / flanking-like scan.
  Edges use whitespace only (no Unicode punctuation classes), there is no delimiter-stack
  "rule of three" or general run splitting, and the existing `_` intraword approximation is
  kept. Existing asymmetric-run limitations remain (e.g. `**粗 *斜***` still follows the old
  result). Supported inline constructs (code spans, bracket links/images, bare http(s)
  URLs, escapes) are skipped while looking for a closer; their own parsing is unchanged.
- **Intentional flanking change:** markers adjacent to whitespace no longer pair. Loose
  source such as `** 粗 **` now stays literal (previously bold). Nested controls such as
  `*斜 **粗** 体*` and `**粗 *斜* 体**` were re-checked and stay green. Some mixed/malformed
  delimiter combinations therefore render differently than before.
- `stripInlineCode` intentionally changes only inputs with escaped backticks (e.g. `\``
  no longer counts; `\\`` still leaves a live backtick). Its non-escape masking matches
  the old regex outcomes, and all retainer-prefix repair counts are unchanged.
- **Performance residual (v2):** the run collection is O(n) per (marker char, marker length)
  per `parseInlineDepth` call (at most 9 marker kinds), and each lookup is O(log n). Inline
  recursion is bounded by the existing `depth > 8` literal cutoff, so no quadratic path from
  unmatched openers is known to remain. The reviewer-noted bare-URL boundary edge
  (`*https://x.test/a*b*`) is pre-existing and was left untouched.
- No HAP/ArkTS build or device test was run by this subagent (Node-only unit evidence).
  `artifacts/native/P2-01/README.md:73` and the OPEN-54 ledger entries are left untouched
  for the lead to update after independent review/acceptance; they still say OPEN-54 is open.
