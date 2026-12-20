# New MF-2 candidate — automated A3 smoke run (2026-12-20)

This run is author-run automation on the isolated test Host/device. It is
**not independent acceptance** and does not tick P2-04/P2-06. MF-2 stays OPEN.

## Candidate

- Source: HEAD `3e573e3` (composer source since `bf6f5d1`; no source changes
  after it; tree clean before build).
- Build: `scripts/env/Invoke-HarmonyBuild.ps1 -ProjectDir .\app -Unsigned`
  via PowerShell execution-policy bypass, exit 0, BUILD SUCCESSFUL in
  14 s 326 ms (18:11:26 +08).
- Artifact: `app/entry/build/default/outputs/default/entry-default-unsigned.hap`
  5,205,286 bytes; SHA-256
  `A4BEA22182CE8753AA9B233B1152A435BE2AB3D5E256E53F1216D0ABED1D3E42`.
- Installed with `hdc -t 127.0.0.1:5555 install -r` (success), then
  `aa force-stop` / `aa start -a EntryAbility -b com.asmh1989.dshremote`
  (success). New app PID: 27986. Isolated Host PID: 6344, alive after run.
- This is a new candidate. The previously installed `ba2990d` HAP
  (SHA-256 `9731dd8aef5edbc0be58db14c6c5ae5a74237f7bc994576420342d862bd0f455`,
  5,160,631 B) and all its evidence remain attributable only to that old candidate.

## Automated run

The app was on the isolated test session list; the driver opened
`MF2-SAFE-20261220-1606` via the clickable row selector. Before the scenario:
TextArea empty, save Toggle ON, event 192 / human20. Then:

```
node tools/native-p206/mf2-scenario-remount-edit-revert.mjs ^
  --session session-c68a2aa6-54dd-413f-bbd1-c665f4a28688 ^
  --marker MF2-AUTO-R9-20261220T1815 ^
  --runtime %TEMP%\dsh-native-p205 --host-pid 6344 ^
  --out %TEMP%\mf2-auto-r9-1 --expected-human 20
```

Exit 0. `result.json`: `ok:true`, baselineHuman 20, finalHuman 21,
addedRpcIds `["fb8e1bf3-41b3-4a77-8497-8fb489a4b5b2"]` (exactly one),
eventAfter `事件 201 · 用户 21 · 助手 21 · 工具 6 · 隐藏 151`, checks 18.
The scenario exercised the real remount/unmount dialog, Host suspend/resume,
unconfirmed send, edit then delete back to the original text, reconciliation,
and then the real 清除. After it, an inspect read showed TextArea empty,
save Toggle ON, Send disabled, event 201. App PID 27986 still alive.

The same result JSON is retained next to this report as
`2026-12-20-mf2-r9-a3-result.json` (the other 32 temporary outputs stay in
`%TEMP%\mf2-auto-r9-1`).

## Scope and limits

This is a tool smoke on one isolated session/one marker, with suspend/resume
timing rather than a deterministic clock. It does not cover A1–A5 as a whole,
the still-open D1/F4 disposed residual, process-death behavior of the D2
memory ledger, or any real user session. It is not a substitute for the
independent acceptance review. No acceptance dropdown/checkbox changed;
Web remains default.
