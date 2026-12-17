#!/usr/bin/env node
/**
 * P0-06 workspace guard: prepare the read-only tool fixture file and record
 * content hashes before/after the native run, to prove the read tool (and the
 * whole native run) did not modify the test workspace.
 *
 * The workspace is the dedicated P0 test cwd a\same-name under
 * %TEMP%\dsh-p0-test\native-p04 (same cwd as the S_STREAM session; the native
 * UI picks that cwd from the session list). A single test file p06-note.txt
 * with a P0-06 nonce is added before the run; notes.txt is the P0-04 fixture.
 *
 * Usage:
 *   node tools/native-p06/workspace-guard.mjs --mode before --out artifacts/native/P0-06/host/workspace-before.json
 *   node tools/native-p06/workspace-guard.mjs --mode after --before <before.json> --out <after.json>
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, '..', '..');
const NONCE = 'P0-06-ONLY-READ-NONCE-4b9e';
const NOTE_NAME = 'p06-note.txt';
const NOTE_CONTENT = `P0-06 read-only tool fixture note: ${NONCE}\n`;

function arg(name, fallback) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf(name);
  return at >= 0 && at + 1 < argv.length ? argv[at + 1] : fallback;
}

const mode = arg('--mode', 'before');
const workspace = resolve(arg('--workspace', join(tmpdir(), 'dsh-p0-test', 'native-p04', 'a', 'same-name')));
const out = resolve(arg('--out', join(REPO, 'artifacts', 'native', 'P0-06', 'host', `workspace-${mode}.json`)));
const beforePath = arg('--before', join(REPO, 'artifacts', 'native', 'P0-06', 'host', 'workspace-before.json'));

function sha256(data) {
  return createHash('sha256').update(data).digest('hex');
}

function snapshot() {
  const files = readdirSync(workspace)
    .filter((name) => !name.startsWith('.'))
    .sort()
    .map((name) => {
      const abs = join(workspace, name);
      const st = statSync(abs);
      const bytes = readFileSync(abs);
      return {
        name,
        size: st.size,
        mtimeMs: st.mtimeMs,
        sha256: sha256(bytes),
        text: st.size <= 4096 && /\.(txt|md|json)$/i.test(name) ? bytes.toString('utf8') : null,
      };
    });
  const manifest = files.map((f) => `${f.name}\t${f.size}\t${f.sha256}`).join('\n');
  return {
    workspace,
    exists: existsSync(workspace),
    files,
    fileCount: files.length,
    treeSha256: sha256(manifest),
    notes: files.map((f) => ({ name: f.name, size: f.size, sha256: f.sha256 })),
  };
}

if (mode === 'before') {
  if (!existsSync(workspace)) mkdirSync(workspace, { recursive: true });
  const notePath = join(workspace, NOTE_NAME);
  if (!existsSync(notePath)) writeFileSync(notePath, NOTE_CONTENT, 'utf8');
  const existing = readFileSync(notePath, 'utf8');
  if (existing !== NOTE_CONTENT) throw new Error(`${NOTE_NAME} exists with unexpected content; refusing to overwrite`);
  const snap = snapshot();
  const result = {
    schema: 'dsh-native-p06/workspace-guard@1',
    generatedAt: new Date().toISOString(),
    mode: 'before',
    nonce: NONCE,
    noteName: NOTE_NAME,
    noteContent: NOTE_CONTENT,
    noteCreatedBeforeRun: true,
    snapshot: snap,
  };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
  console.log(`workspace before: ${snap.fileCount} files, tree=${snap.treeSha256.slice(0, 16)}… -> ${out}`);
} else if (mode === 'after') {
  if (!existsSync(beforePath)) throw new Error(`missing --before ${beforePath}`);
  const before = JSON.parse(readFileSync(beforePath, 'utf8'));
  const snap = snapshot();
  const beforeFiles = new Map(before.snapshot.files.map((f) => [f.name, f]));
  const afterFiles = new Map(snap.files.map((f) => [f.name, f]));
  const changed = [];
  const added = [];
  const removed = [];
  for (const [name, b] of beforeFiles) {
    const a = afterFiles.get(name);
    if (!a) removed.push(name);
    else if (a.sha256 !== b.sha256 || a.size !== b.size) changed.push(name);
  }
  for (const name of afterFiles.keys()) if (!beforeFiles.has(name)) added.push(name);
  const checks = [
    { name: 'no files added', ok: added.length === 0, actual: added, expected: [] },
    { name: 'no files removed', ok: removed.length === 0, actual: removed, expected: [] },
    { name: 'no file content/size changed', ok: changed.length === 0, actual: changed, expected: [] },
    { name: 'tree sha256 unchanged', ok: snap.treeSha256 === before.snapshot.treeSha256, actual: snap.treeSha256, expected: before.snapshot.treeSha256 },
    { name: 'p06-note.txt still exists', ok: afterFiles.has(NOTE_NAME), actual: afterFiles.has(NOTE_NAME), expected: true },
    { name: 'p06-note.txt text unchanged', ok: afterFiles.get(NOTE_NAME)?.text === before.noteContent, actual: afterFiles.get(NOTE_NAME)?.text ?? null, expected: before.noteContent },
  ];
  const result = {
    schema: 'dsh-native-p06/workspace-guard@1',
    generatedAt: new Date().toISOString(),
    mode: 'after',
    beforeGeneratedAt: before.generatedAt,
    nonce: NONCE,
    snapshot: snap,
    diff: { added, removed, changed },
    checks,
    pass: checks.every((c) => c.ok),
  };
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + '\n');
  console.log(`workspace after: ${snap.fileCount} files, changed=${changed.length}, added=${added.length}, removed=${removed.length}, tree=${snap.treeSha256.slice(0, 16)}… pass=${result.pass} -> ${out}`);
  if (!result.pass) process.exit(1);
} else {
  throw new Error(`unknown --mode ${mode}`);
}
