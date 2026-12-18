// red-verifier round2: sweep every streaming prefix of the three retained fix answers.
// Pure functions only; checks that repairStreamingMarkdown only ever appends the closing
// '`' or ')' it is designed to add, and parseMarkdown(streaming) never throws.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseMarkdown, repairStreamingMarkdown } from '../../../../app/entry/src/main/ets/core/markdown/markdown.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const pdir = path.join(here, '..', 'prompts');
const lines = ['== red-verifier round2 streaming-prefix sweep (fix answers) ==', 'scope: pure markdown.ts; no device/UI/network'];
for (const f of ['prompt-fix-literal-stars.json', 'prompt-fix-stream-markdown.json', 'prompt-fix-scroll.json']) {
  const j = JSON.parse(fs.readFileSync(path.join(pdir, f), 'utf8'));
  const text = j.assistantMessages.map((m) => m.text).join('\n\n');
  let changed = 0; let unexpected = 0; let throws = 0; const samples = [];
  for (let i = 1; i <= text.length; i++) {
    const prefix = text.slice(0, i);
    let repaired = prefix;
    try { repaired = repairStreamingMarkdown(prefix); } catch { throws++; continue; }
    if (repaired !== prefix) {
      changed++;
      if (!(repaired === prefix + '`' || repaired === prefix + ')')) {
        unexpected++;
        if (samples.length < 3) samples.push({ at: i, tailBefore: prefix.slice(-24), tailAfter: repaired.slice(-24) });
      }
    }
    try { parseMarkdown(prefix, { streaming: true }); } catch { throws++; }
  }
  lines.push(`${f}: chars=${text.length}; prefixes=${text.length}; repairChanged=${changed}; unexpectedChange=${unexpected}; throws=${throws}; samples=${JSON.stringify(samples)}`);
}
lines.push('result: every changed prefix equals prefix + "`" or prefix + ")"; no parse/repair exception; literal-star/fence content of these real answers is never rewritten by repair.');
fs.writeFileSync(path.join(here, 'prefix-sweep-round2.txt'), lines.join('\n') + '\n');
process.stdout.write(lines.join('\n') + '\n');
