# D1-fix candidate — automated A3 smoke run (2026-12-20, round 10)

Author-run automation on the isolated test Host/device. **Not independent
acceptance**; no P2-04/P2-06 box is ticked; MF-2 stays OPEN.

## Candidate

- Source: HEAD `1747876` (includes the re-reviewed D1 same-process disposed
  fix; no source changes after the commit before build; tree clean).
- Build: `scripts/env/Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`
  via execution-policy bypass, exit 0, BUILD SUCCESSFUL in 12 s 916 ms
  (18:20:01 +08).
- Artifact: `app/entry/build/default/outputs/default/entry-default-unsigned.hap`
  **5,209,367 bytes**; SHA-256
  `964626BD8391E8D1EF2A21875FC3E3D109A47F5C1E6CD60470DAFE7D2A537A0B`.
- Installed with `hdc -t 127.0.0.1:5555 install -r` (success), relaunched via
  `aa force-stop` / `aa start -a EntryAbility -b com.asmh1989.dshremote`
  (success). New app PID: **2546**. Isolated Host PID 6344 alive after run.
- Supersedes the round-9 candidate `A4BEA22182CE8753AA9B233B1152A435BE2AB3D5E256E53F1216D0ABED1D3E42`
  / 5,205,286 B (source `3e573e3`), which does **not** contain D1 fix
  `1747876`. Evidence remains attached to its own candidate.

## Automated run

The driver opened the isolated test session by clickable-row text after
launch. Baseline before the scenario: TextArea empty, save Toggle ON, event
201 / human21. Command:

```
node tools/native-p206/mf2-scenario-remount-edit-revert.mjs ^
  --session session-c68a2aa6-54dd-413f-bbd1-c665f4a28688 ^
  --marker MF2-AUTO-R10-20261220T1820 ^
  --runtime %TEMP%\dsh-native-p205 --host-pid 6344 ^
  --out %TEMP%\mf2-auto-r10-1 --expected-human 21
```

Exit 0. `result.json`: `ok:true`, baselineHuman 21, finalHuman 22,
addedRpcIds `["889bf2ad-34b2-40af-8078-5633ed393144"]` (exactly one),
eventAfter `事件 209 · 用户 22 · 助手 22 · 工具 6 · 隐藏 157`, checks 18.
The reused scenario covered real remount/unmount dialog, Host suspend/resume,
unconfirmed send, edit then delete back to text, reconciliation, and the real
清除. Afterwards inspect showed TextArea empty, save Toggle ON, Send disabled,
event 209; app PID 2546 still alive.

Result JSON retained beside this report as
`2026-12-20-mf2-r10-a3-result.json` (the other 32 temporary outputs stay in
`%TEMP%\mf2-auto-r10-1`).

## Scope and limits

This is a regression smoke of the same A3 subcase, not D1-specific device
evidence (the scenario's known save resolves before its Host-suspended send).
The D1 same-process disposed fix is supported by the pure/helper tests and
independent code re-review; a true cold-start boundary remains: process death
before a marker-free cleanup write still restores a stale posting marker as
`unconfirmed`. Still open also: D2 ledger is process-memory only; no A1–A5
matrix; no dynamic page harness; no independent acceptance. Web stays default.
