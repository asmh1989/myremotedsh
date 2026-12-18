import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  highlightCode,
  parseInline,
  parseMarkdown,
  repairStreamingMarkdown,
  sanitizeHref,
} from '../../app/entry/src/main/ets/core/markdown/markdown.ts';

test('markdown: parses headings, paragraphs, rules and fenced code', () => {
  const src = [
    '# 标题一',
    '',
    '第一段 **粗体** 与 `code`。',
    '第二行。',
    '',
    '---',
    '',
    '```ts',
    'const a = 1;',
    '```',
  ].join('\n');
  const blocks = parseMarkdown(src);
  assert.deepEqual(blocks.map(b => b.kind), ['heading', 'paragraph', 'hr', 'code']);
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[0].spans.map(s => s.text).join(''), '标题一');
  assert.equal(blocks[1].spans.map(s => s.text).join(''), '第一段 粗体 与 code。\n第二行。');
  assert.equal(blocks[3].lang, 'ts');
  assert.equal(blocks[3].code, 'const a = 1;');
});

test('markdown: unclosed fence stays a code block while streaming', () => {
  const blocks = parseMarkdown('intro\n\n```arkts\nconst x = 1;\nconst y = 2', { streaming: true });
  assert.equal(blocks[0].kind, 'paragraph');
  assert.equal(blocks[1].kind, 'code');
  assert.equal(blocks[1].lang, 'arkts');
  assert.match(blocks[1].code, /const y = 2/);
});

test('markdown: inline styles, code spans, escapes and links', () => {
  const spans = parseInline('**粗** *斜* ~~删~~ `a*b` [链接](https://example.com/a) \\*转义\\*');
  assert.equal(spans.map(s => s.text).join(''), '粗 斜 删 a*b 链接 *转义*');
  assert.equal(spans.some(s => s.text === '粗' && s.bold && !s.italic), true);
  assert.equal(spans.some(s => s.text === '斜' && s.italic && !s.bold), true);
  assert.equal(spans.some(s => s.text === '删' && s.strike), true);
  assert.equal(spans.some(s => s.text === 'a*b' && s.code), true);
  assert.equal(spans.some(s => s.text === '链接' && s.href === 'https://example.com/a'), true);
  assert.equal(spans.map(s => s.text).join('').includes('*转义*'), true);
});

test('markdown: nested bold+italic and unsafe links are neutralised', () => {
  const nested = parseInline('***重要***');
  assert.equal(nested.some(s => s.text === '重要' && s.bold && s.italic), true);
  const bad = parseInline('[点我](javascript:alert(1))');
  assert.equal(bad.map(s => s.text).join(''), '点我');
  assert.equal(bad.some(s => s.href !== null), false);
  assert.equal(sanitizeHref('https://ok.example/x'), 'https://ok.example/x');
  assert.equal(sanitizeHref('javascript:alert(1)'), null);
  assert.equal(sanitizeHref('file:///etc/passwd'), null);
  assert.equal(sanitizeHref('data:text/html,x'), null);
  const bare = parseInline('见 https://example.com/docs。');
  assert.equal(bare.some(s => s.href === 'https://example.com/docs'), true);
});

test('markdown: snake_case underscore is not italic; images become placeholders', () => {
  const snake = parseInline('some_long_name and another_one');
  assert.equal(snake.some(s => s.italic), false);
  const img = parseInline('![架构图](https://example.com/a.png)');
  assert.equal(img.some(s => s.image && s.text.includes('架构图') && s.href === 'https://example.com/a.png'), true);
  const badImg = parseInline('![x](javascript:evil)');
  assert.equal(badImg.some(s => s.image && s.href === null), true);
});

test('markdown: blockquote, lists, task items and nested indent', () => {
  const blocks = parseMarkdown([
    '> 引用第一行',
    '> 引用 **第二行**',
    '',
    '- 第一项',
    '- [x] 已完成',
    '- [ ] 待办',
    '  - 子项',
    '1. 有序一',
    '2. 有序二',
  ].join('\n'));
  assert.deepEqual(blocks.map(b => b.kind), ['quote', 'list', 'list']);
  assert.equal(blocks[0].spans.some(s => s.bold && s.text === '第二行'), true);
  assert.equal(blocks[1].items.length, 4);
  assert.equal(blocks[1].items[0].checked, null);
  assert.equal(blocks[1].items[1].checked, true);
  assert.equal(blocks[1].items[2].checked, false);
  assert.equal(blocks[1].items[3].indent, 1);
  assert.equal(blocks[2].ordered, true);
  assert.equal(blocks[2].items[1].marker, '2.');
});

test('markdown: pipe table with alignment and inline content', () => {
  const blocks = parseMarkdown([
    '| 名称 | 数量 | 备注 |',
    '| :--- | ---: | :---: |',
    '| `a` | 12 | **粗** |',
    '| b | 3 | x |',
    'after',
  ].join('\n'));
  assert.deepEqual(blocks.map(b => b.kind), ['table', 'paragraph']);
  const table = blocks[0].table;
  assert.ok(table);
  assert.deepEqual(table!.aligns, ['left', 'right', 'center']);
  assert.equal(table!.header.cells.length, 3);
  assert.equal(table!.rows.length, 2);
  assert.equal(table!.header.cells[0].spans[0].text, '名称');
  assert.equal(table!.rows[0].cells[0].spans[0].code, true);
  assert.equal(table!.rows[0].cells[2].spans[0].bold, true);
});

test('markdown: streaming keeps unmatched emphasis literal and closes only code/link tails', () => {
  for (const raw of ['**粗体', '*斜体', '~~删除']) {
    const spans = parseInline(raw, true);
    assert.equal(spans.some(s => s.bold || s.italic || s.strike), false, raw + ' must stay literal');
  }
  assert.equal(parseInline('**粗体**', true).some(s => s.bold && s.text === '粗体'), true);
  assert.equal(parseInline('*斜体*', true).some(s => s.italic && s.text === '斜体'), true);
  assert.equal(parseInline('~~删除~~', true).some(s => s.strike && s.text === '删除'), true);
  assert.equal(parseInline('`code', true).some(s => s.code && s.text === 'code'), true);
  const link = parseInline('[标题](https://example.com/a', true);
  assert.equal(link.some(s => s.text === '标题' && s.href === 'https://example.com/a'), true);
  assert.equal(repairStreamingMarkdown('**a'), '**a');
  assert.equal(repairStreamingMarkdown('`a'), '`a`');
  assert.equal(repairStreamingMarkdown('[x](https://example.com/a'), '[x](https://example.com/a)');
  assert.equal(repairStreamingMarkdown('[x](https://example.com/a)'), '[x](https://example.com/a)');
  assert.equal(repairStreamingMarkdown('```ts\nconst a = 1').endsWith('```'), false);
});

test('markdown: literal markers in prose and completed code fences are never repaired as emphasis', () => {
  const literals = [
    '计算 2 * 3 的结果。',
    '公式：a * b + c',
    'int *p = &x;',
    'SELECT * FROM t;',
    '2 ** 3 = 8',
    '**kwargs 参数',
    '* 第一项\n',
    '列表：\n* 唯一一项',
  ];
  for (const raw of literals) {
    assert.equal(repairStreamingMarkdown(raw), raw, 'repair must not rewrite literal: ' + raw);
    const spans = parseInline(raw.replace(/^\* /, ''), true);
    assert.equal(spans.some(s => s.bold || s.italic || s.strike), false, 'literal must not be styled: ' + raw);
  }
  const fenced = [
    '```js\nconst x = 2 * 3;\n```\n\n接下来说明',
    '```sql\nSELECT * FROM t;\n```\n\n继续',
    '```py\ndef f(*args, **kwargs):\n  pass\n```\n\n继续',
    '```js\nconst x = 2 ** 3;\n```\n\n已完成段落',
    '```md\nUse **bold\n```\n\n继续',
    '```js\nconst s = "a`b";\n```\n\n继续',
  ];
  for (const raw of fenced) {
    assert.equal(repairStreamingMarkdown(raw), raw, 'repair must ignore completed fence: ' + raw);
    const blocks = parseMarkdown(raw, { streaming: true });
    assert.equal(blocks[0].kind, 'code');
    assert.equal(blocks[1].kind, 'paragraph');
    const tail = blocks[1].spans.map(s => s.text).join('');
    assert.equal(tail.includes('*') || tail.includes('`'), false, 'tail must stay clean: ' + tail);
    assert.equal(blocks[1].spans.some(s => s.bold || s.italic || s.strike), false);
  }
  const open = '说明\n\n```js\nconst x = 2 * 3;\nconst y = 2 ** 3';
  assert.equal(repairStreamingMarkdown(open), open);
});

test('markdown: streaming table appears only after a complete delimiter row', () => {
  const partial = parseMarkdown('| a | b |\n| -', { streaming: true });
  assert.equal(partial.every(b => b.kind !== 'table'), true);
  const full = parseMarkdown('| a | b |\n| --- | --- |\n| 1 | 2 |', { streaming: true });
  assert.equal(full[0].kind, 'table');
  assert.equal(full[0].table?.rows.length, 1);
});

test('markdown: highlightCode yields keywords, strings, comments and numbers', () => {
  const tokens = highlightCode('const x = "hi"; // 注释\nlet n = 42;', 'ts');
  assert.deepEqual(tokens.map(t => t.text).join(''), 'const x = "hi"; // 注释\nlet n = 42;');
  assert.equal(tokens.some(t => t.kind === 'keyword' && t.text === 'const'), true);
  assert.equal(tokens.some(t => t.kind === 'string' && t.text === '"hi"'), true);
  assert.equal(tokens.some(t => t.kind === 'comment' && t.text === '// 注释'), true);
  assert.equal(tokens.some(t => t.kind === 'number' && t.text === '42'), true);
  const unknown = highlightCode('const x = 1;', 'nosuchlang');
  assert.deepEqual(unknown, [{ text: 'const x = 1;', kind: 'plain' }]);
});

test('markdown: html is never executed and stays text', () => {
  const spans = parseInline('<script>alert(1)</script> **safe**');
  const text = spans.map(s => s.text).join('');
  assert.match(text, /<script>alert\(1\)<\/script>/);
  assert.equal(spans.some(s => s.bold && s.text === 'safe'), true);
});
