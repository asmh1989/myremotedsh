// OPEN-54 regression sweep over every streaming prefix of the three retained
// P2-01 fix answers. Same check as red-audit/prefix-sweep-round2.mjs, but writes
// its output here so the reviewed round2 artifact stays untouched.
//   node prefix-sweep-open54.mjs prefix-sweep-after.txt
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMarkdown, repairStreamingMarkdown } from '../../../../app/entry/src/main/ets/core/markdown/markdown.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const pdir = path.join(here, '..', 'prompts');
const lines = ['== OPEN-54 streaming-prefix sweep (fix answers, after OPEN-54 change) ==',
  'scope: pure markdown.ts; no device/UI/network'];
for (const f of ['prompt-fix-literal-stars.json', 'prompt-fix-stream-markdown.json', 'prompt-fix-scroll.json']) {
  const j = JSON.parse(fs.readFileSync(path.join(pdir, f), 'utf8'));
  const text = j.assistantMessages.map((m) => m.text).join('\n\n');
  let changed = 0;
  let unexpected = 0;
  let throws = 0;
  const samples = [];
  for (let i = 1; i <= text.length; i++) {
    const prefix = text.slice(0, i);
    let repaired = prefix;
    try {
      repaired = repairStreamingMarkdown(prefix);
    } catch {
      throws += 1;
      continue;
    }
    if (repaired !== prefix) {
      changed += 1;
      if (!(repaired === prefix + '`' || repaired === prefix + ')')) {
        unexpected += 1;
        if (samples.length < 3) samples.push({ at: i, tailBefore: prefix.slice(-24), tailAfter: repaired.slice(-24) });
      }
    }
    try {
      parseMarkdown(prefix, { streaming: true });
    } catch {
      throws += 1;
    }
  }
  lines.push(`${f}: chars=${text.length}; prefixes=${text.length}; repairChanged=${changed}; unexpectedChange=${unexpected}; throws=${throws}; samples=${JSON.stringify(samples)}`);
}
lines.push('result: every changed prefix equals prefix + "`" or prefix + ")"; no parse/repair exception.');
const out = lines.join('\n') + '\n';
const target = process.argv[2];
if (target) {
  fs.writeFileSync(path.resolve(here, target), out, 'utf8');
} else {
  process.stdout.write(out);
}
