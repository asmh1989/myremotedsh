/**
 * P2-02 (pull-forward): a small, dependency-free Markdown parser for the
 * native conversation reader. It renders a safe block model with ArkUI text
 * spans; no HTML is executed and no host credentials are involved.
 *
 * Supported blocks: paragraphs, headings 1-6, fenced code, simple blockquotes,
 * flat/nested-indent lists with task checkboxes, pipe tables and horizontal
 * rules. Inline: bold/italic/strike, code spans, links, images (placeholder
 * in this slice) and bare http(s) links.
 *
 * `parseMarkdown(text, { streaming: true })` repairs an unfinished tail so a
 * streaming reply does not flash raw markers (`**bold`, backticks, links).
 * Unsupported constructs (math, HTML, mermaid) stay as source text.
 */

export type MdBlockKind = 'paragraph' | 'heading' | 'code' | 'quote' | 'list' | 'table' | 'hr';

export interface MdInlineSpan {
  readonly text: string;
  readonly bold: boolean;
  readonly italic: boolean;
  readonly strike: boolean;
  readonly code: boolean;
  readonly href: string | null;
  readonly image: boolean;
}

export interface MdListItem {
  readonly key: string;
  readonly indent: number;
  readonly ordered: boolean;
  readonly marker: string;
  readonly checked: boolean | null;
  readonly spans: MdInlineSpan[];
}

export interface MdCell {
  readonly key: string;
  readonly spans: MdInlineSpan[];
}

export interface MdTableRow {
  readonly key: string;
  readonly cells: MdCell[];
}

export interface MdTable {
  readonly aligns: string[];
  readonly header: MdTableRow;
  readonly rows: MdTableRow[];
}

export interface MdBlock {
  readonly kind: MdBlockKind;
  readonly key: string;
  readonly spans: MdInlineSpan[];
  readonly level: number;
  readonly lang: string;
  readonly code: string;
  readonly ordered: boolean;
  readonly items: MdListItem[];
  readonly table: MdTable | null;
}

interface RawListItem {
  indent: number;
  ordered: boolean;
  marker: string;
  text: string;
}

export interface MdParseOptions {
  readonly streaming?: boolean;
}

const SAFE_LINK = /^https?:\/\/[^\s]+$/i;
const INLINE_ESCAPABLE: string = '\\`*_{}[]()#+-.!~>|';

export function sanitizeHref(raw: string): string | null {
  const trimmed: string = raw.trim().replace(/^<|>$/g, '');
  if (trimmed.length === 0 || trimmed.length > 2048) {
    return null;
  }
  if (!SAFE_LINK.test(trimmed)) {
    return null;
  }
  return trimmed;
}

function plainSpan(text: string): MdInlineSpan {
  return { text, bold: false, italic: false, strike: false, code: false, href: null, image: false };
}

function styledSpan(
  text: string,
  bold: boolean,
  italic: boolean,
  strike: boolean,
  code: boolean,
  href: string | null,
  image: boolean,
): MdInlineSpan {
  return { text, bold, italic, strike, code, href, image };
}

function pushSpan(out: MdInlineSpan[], span: MdInlineSpan): void {
  if (span.text.length === 0) {
    return;
  }
  if (out.length > 0) {
    const last: MdInlineSpan = out[out.length - 1];
    if (last.bold === span.bold && last.italic === span.italic && last.strike === span.strike
      && last.code === span.code && last.href === span.href && last.image === span.image) {
      out[out.length - 1] = styledSpan(
        last.text + span.text, span.bold, span.italic, span.strike, span.code, span.href, span.image,
      );
      return;
    }
  }
  out.push(span);
}

function countRun(text: string, start: number, ch: string): number {
  let n: number = 0;
  while (start + n < text.length && text[start + n] === ch) {
    n += 1;
  }
  return n;
}

interface EmphasisRun {
  readonly start: number;
  readonly canOpen: boolean;
  readonly canClose: boolean;
  matchIndex: number;
}

interface EmphasisScan {
  readonly runs: EmphasisRun[];
  readonly answer: number[];
}

/**
 * Collect the delimiter runs that participate in a closer scan for one
 * (marker char, marker length) pair and pair them in a single stack pass.
 *
 * This is the same delimiter-run / flanking-like rule as the OPEN-54 probe fix
 * (whitespace-aware edges, escape/code/link-aware scanning, the nearest nested
 * opener consuming its own closer first; not full CommonMark). The pairing is
 * computed once per marker kind instead of rescanning the suffix for every
 * unmatched opener, so a long paragraph of literal `*` stays linear.
 */
function collectEmphasisRuns(text: string, ch: string, markerLen: number, streaming: boolean): EmphasisScan {
  const runs: EmphasisRun[] = [];
  let i: number = 0;
  while (i < text.length) {
    const c: string = text[i];
    if (c === '\\' && i + 1 < text.length && INLINE_ESCAPABLE.indexOf(text[i + 1]) >= 0) {
      i += 2;
      continue;
    }
    if (c === '`') {
      const n: number = countRun(text, i, '`');
      const close: number = text.indexOf('`'.repeat(n), i + n);
      if (close > i + n) {
        i = close + n;
        continue;
      }
      if (streaming && i + n < text.length) {
        break;
      }
      i += n;
      continue;
    }
    if (c === '[') {
      const link: BracketLink | null = parseBracketLink(text, i);
      if (link !== null) {
        i = link.end;
        continue;
      }
      if (streaming && text.indexOf('](', i + 1) > i) {
        break;
      }
      i += 1;
      continue;
    }
    const bare: BareUrl | null = c === 'h' ? bareUrlAt(text, i) : null;
    if (bare !== null) {
      i += bare.url.length;
      continue;
    }
    if (c === ch) {
      const run: number = countRun(text, i, ch);
      // Preserve the existing rule that a single marker never matches inside
      // a longer run (`*` must not close on part of `**`).
      const singleInLongRun: boolean = markerLen === 1 && run >= 2;
      if (run >= markerLen && !singleInLongRun) {
        const before: string = i > 0 ? text[i - 1] : '';
        const after: string = i + run < text.length ? text[i + run] : '';
        const canClose: boolean = before.length > 0 && !/\s/.test(before);
        const canOpen: boolean = after.length > 0 && !/\s/.test(after)
          && (ch !== '_' || cursorBoundary(text, i));
        if (canOpen || canClose) {
          runs.push({ start: i, canOpen, canClose, matchIndex: -1 });
        }
      }
      i += run;
      continue;
    }
    i += 1;
  }
  const stack: EmphasisRun[] = [];
  for (let k = 0; k < runs.length; k++) {
    const run: EmphasisRun = runs[k];
    if (run.canClose) {
      if (stack.length > 0) {
        const opener: EmphasisRun | undefined = stack.pop();
        if (opener !== undefined) {
          opener.matchIndex = k;
        }
      }
    } else if (run.canOpen) {
      stack.push(run);
    }
  }
  // answer[k] is the closing run index a scan starting at run k would return:
  // a closer returns itself; an opener skips its own match and looks for the
  // next closer after that balance, exactly like the old suffix depth scan.
  const answer: number[] = [];
  for (let k = 0; k < runs.length; k++) {
    answer.push(-1);
  }
  for (let k = runs.length - 1; k >= 0; k--) {
    const run: EmphasisRun = runs[k];
    if (run.canClose) {
      answer[k] = k;
    } else if (run.matchIndex >= 0) {
      const afterMatch: number = run.matchIndex + 1;
      answer[k] = afterMatch < runs.length ? answer[afterMatch] : -1;
    }
  }
  return { runs, answer };
}

/**
 * Answer one closer lookup from the precomputed run list in O(log n): find the
 * first run at/after `from` and return the closer its answer entry points at
 * (the run itself, or the next closer after a nested pair balances).
 */
function findClosing(scan: EmphasisScan, from: number): number {
  const runs: EmphasisRun[] = scan.runs;
  let lo: number = 0;
  let hi: number = runs.length;
  while (lo < hi) {
    const mid: number = (lo + hi) >> 1;
    if (runs[mid].start < from) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  if (lo >= runs.length) {
    return -1;
  }
  const close: number = scan.answer[lo];
  return close >= 0 ? runs[close].start : -1;
}

/**
 * A delimiter run needs a non-whitespace character on its inner side to open
 * (`2 * 3` and `2 ** 3` therefore stay literal). Closers need the same check
 * on their other edge; this is deliberately a whitespace-only, flanking-like
 * simplification for the supported inline constructs, not full CommonMark.
 */
function delimiterCanOpen(text: string, at: number, run: number): boolean {
  const after: string = at + run < text.length ? text[at + run] : '';
  return after.length > 0 && !/\s/.test(after);
}

interface InlineStyle {
  readonly bold: boolean;
  readonly italic: boolean;
  readonly strike: boolean;
}

function parseInlineDepth(text: string, style: InlineStyle, depth: number, streaming: boolean): MdInlineSpan[] {
  if (depth > 8 || text.length === 0) {
    return text.length > 0 ? [styledSpan(text, style.bold, style.italic, style.strike, false, null, false)] : [];
  }
  const out: MdInlineSpan[] = [];
  const closingScans: Map<string, EmphasisScan> = new Map<string, EmphasisScan>();
  let buf: string = '';
  const flush = (): void => {
    if (buf.length > 0) {
      pushSpan(out, styledSpan(buf, style.bold, style.italic, style.strike, false, null, false));
      buf = '';
    }
  };
  let i: number = 0;
  while (i < text.length) {
    const ch: string = text[i];
    if (ch === '\\' && i + 1 < text.length && INLINE_ESCAPABLE.indexOf(text[i + 1]) >= 0) {
      buf += text[i + 1];
      i += 2;
      continue;
    }
    if (ch === '`') {
      const n: number = countRun(text, i, '`');
      const close: number = text.indexOf('`'.repeat(n), i + n);
      if (close > i + n) {
        flush();
        const raw: string = text.substring(i + n, close);
        const content: string = raw.replace(/\n/g, ' ');
        pushSpan(out, styledSpan(content, style.bold, style.italic, style.strike, true, null, false));
        i = close + n;
        continue;
      }
      if (streaming && i + n < text.length) {
        flush();
        const content: string = text.substring(i + n).replace(/\n/g, ' ');
        pushSpan(out, styledSpan(content, style.bold, style.italic, style.strike, true, null, false));
        i = text.length;
        continue;
      }
      buf += '`'.repeat(n);
      i += n;
      continue;
    }
    if (ch === '!' && text[i + 1] === '[') {
      const parsed = parseBracketLink(text, i + 1);
      if (parsed !== null) {
        flush();
        const alt: string = parsed.label.length > 0 ? parsed.label : '图片';
        const href: string | null = sanitizeHref(parsed.url);
        pushSpan(out, styledSpan('图片：' + alt, style.bold, style.italic, style.strike, false, href, true));
        i = parsed.end;
        continue;
      }
    }
    if (ch === '[') {
      const parsed = parseBracketLink(text, i);
      if (parsed !== null) {
        flush();
        const href: string | null = sanitizeHref(parsed.url);
        const inner: MdInlineSpan[] = parseInlineDepth(parsed.label, style, depth + 1, streaming);
        if (href !== null) {
          for (const part of inner) {
            pushSpan(out, styledSpan(part.text, part.bold, part.italic, part.strike, part.code, href, part.image));
          }
        } else {
          for (const part of inner) {
            pushSpan(out, part);
          }
        }
        i = parsed.end;
        continue;
      }
      // Streaming unfinished link: show the label that has arrived, without
      // leaking the half-written URL into the visible paragraph.
      if (streaming) {
        const open: number = text.indexOf('](', i + 1);
        if (open > i) {
          flush();
          const inner: MdInlineSpan[] = parseInlineDepth(text.substring(i + 1, open), style, depth + 1, streaming);
          const partialHref: string | null = sanitizeHref(text.substring(open + 2));
          for (const part of inner) {
            if (partialHref !== null) {
              pushSpan(out, styledSpan(part.text, part.bold, part.italic, part.strike, part.code, partialHref, part.image));
            } else {
              pushSpan(out, part);
            }
          }
          i = text.length;
          continue;
        }
      }
      buf += '[';
      i += 1;
      continue;
    }
    if (ch === '*' || ch === '_' || ch === '~') {
      const run: number = countRun(text, i, ch);
      const double: boolean = run >= 2;
      if (ch === '~' && !double) {
        buf += ch;
        i += 1;
        continue;
      }
      if (ch === '_' && !cursorBoundary(text, i)) {
        buf += ch;
        i += 1;
        continue;
      }
      const marker: string = run >= 3 ? ch + ch + ch : (double ? ch + ch : ch);
      if (!delimiterCanOpen(text, i, run)) {
        buf += marker;
        i += marker.length;
        continue;
      }
      const key: string = ch + ':' + marker.length;
      let scan: EmphasisScan | undefined = closingScans.get(key);
      if (scan === undefined) {
        scan = collectEmphasisRuns(text, ch, marker.length, streaming);
        closingScans.set(key, scan);
      }
      const close: number = findClosing(scan, i + marker.length);
      if (close >= 0) {
        flush();
        const innerText: string = text.substring(i + marker.length, close);
        let next: InlineStyle = style;
        if (marker.length === 3) {
          next = { bold: true, italic: true, strike: style.strike };
        } else if (double && ch === '~') {
          next = { bold: style.bold, italic: style.italic, strike: true };
        } else if (double) {
          next = { bold: true, italic: style.italic, strike: style.strike };
        } else {
          next = { bold: style.bold, italic: true, strike: style.strike };
        }
        const inner: MdInlineSpan[] = parseInlineDepth(innerText, next, depth + 1, streaming);
        for (const part of inner) {
          pushSpan(out, part);
        }
        i = close + marker.length;
        continue;
      }
      // Unmatched emphasis at the streaming edge stays literal. A bare `*`
      // from `2 * 3`, `int *p`, `SELECT *` or a list bullet is indistinguishable
      // from an unfinished emphasis opener; guessing styles the rest of the
      // paragraph wrongly. Paired emphasis renders as soon as its closer
      // arrives, while code spans / links still have their own tail handling.
      buf += marker;
      i += marker.length;
      continue;
    }
    const bare: BareUrl | null = ch === 'h' ? bareUrlAt(text, i) : null;
    if (bare !== null) {
      flush();
      pushSpan(out, styledSpan(bare.url, style.bold, style.italic, style.strike, false, bare.href, false));
      i += bare.url.length;
      continue;
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

function cursorBoundary(text: string, at: number): boolean {
  const before: string = at > 0 ? text[at - 1] : '';
  const after: string = at + 1 < text.length ? text[at + 1] : '';
  const beforeWord: boolean = /[A-Za-z0-9]/.test(before);
  const afterWord: boolean = /[A-Za-z0-9]/.test(after);
  return !(beforeWord && afterWord);
}

interface BareUrl {
  readonly url: string;
  readonly href: string;
}

function bareUrlAt(text: string, at: number): BareUrl | null {
  if (text[at] !== 'h' || (at > 0 && '/ \n\t('.indexOf(text[at - 1]) < 0)) {
    return null;
  }
  const match: RegExpMatchArray | null = text.substring(at).match(/^https?:\/\/[^\s]+/i);
  if (match === null) {
    return null;
  }
  let url: string = match[0];
  while (/[.,;:!?)\]}。，；：！？]$/.test(url) && url.length > 8) {
    url = url.substring(0, url.length - 1);
  }
  const href: string | null = sanitizeHref(url);
  return href !== null ? { url, href } : null;
}

interface BracketLink {
  readonly label: string;
  readonly url: string;
  readonly end: number;
}

function parseBracketLink(text: string, openBracket: number): BracketLink | null {
  let closeBracket: number = -1;
  let depth: number = 0;
  for (let j: number = openBracket; j < text.length; j++) {
    const c: string = text[j];
    if (c === '\\') {
      j += 1;
      continue;
    }
    if (c === '[') {
      depth += 1;
    } else if (c === ']') {
      depth -= 1;
      if (depth === 0) {
        closeBracket = j;
        break;
      }
    }
  }
  if (closeBracket < 0 || text[closeBracket + 1] !== '(') {
    return null;
  }
  let closeParen: number = -1;
  let parens: number = 0;
  for (let j: number = closeBracket + 1; j < text.length; j++) {
    const c: string = text[j];
    if (c === '\\') {
      j += 1;
      continue;
    }
    if (c === '(') {
      parens += 1;
    } else if (c === ')') {
      parens -= 1;
      if (parens === 0) {
        closeParen = j;
        break;
      }
    }
  }
  if (closeParen < 0) {
    return null;
  }
  const label: string = text.substring(openBracket + 1, closeBracket);
  let url: string = text.substring(closeBracket + 2, closeParen).trim();
  // Drop an optional Markdown title: [x](https://x "title").
  const titleAt: number = url.search(/\s+["']/);
  if (titleAt > 0) {
    url = url.substring(0, titleAt).trim();
  }
  return { label, url, end: closeParen + 1 };
}

export function parseInline(text: string, streaming: boolean = false): MdInlineSpan[] {
  return parseInlineDepth(text, { bold: false, italic: false, strike: false }, 0, streaming);
}

/**
 * Conservative repair for the unfinished tail of a streaming reply. Only a
 * half-written link target and an unclosed inline-code tail are completed.
 * Fenced code blocks and inline code are masked out before any inspection, so
 * `SELECT *`, `2 * 3`, `**kwargs` or backticks inside code can never append a
 * stray marker to following prose. Emphasis (`*`, `**`, `_`, `~~`) is NOT
 * guessed: unmatched markers stay literal until the closing marker arrives,
 * because literal multiplication / list bullets / pointer syntax is
 * indistinguishable from an unfinished opener. Unclosed fences stay code to
 * EOF (handled by the parser).
 */
export function repairStreamingMarkdown(text: string): string {
  if (text.length === 0 || hasUnclosedFence(text)) {
    return text;
  }
  let out: string = text;
  // Inspect prose only: completed fenced blocks and inline code spans are
  // masked so their literal stars/backticks cannot influence the tail.
  let prose: string = stripInlineCode(stripFencedBlocks(out));
  // Close an unfinished link/image tail: [label](https://...
  if (/\[[^\]\n]*\]\([^\s)]*$/.test(prose) && !/\[[^\]\n]*\]\([^\s)]*\)$/.test(prose)) {
    out += ')';
    prose += ')';
  }
  // Backticks: close an odd unmatched count in prose only.
  if (countOccurrences(prose, '`') % 2 === 1) {
    out += '`';
  }
  return out;
}

function countOccurrences(text: string, marker: string): number {
  let count: number = 0;
  let from: number = 0;
  while (from < text.length) {
    const at: number = text.indexOf(marker, from);
    if (at < 0) {
      break;
    }
    count += 1;
    from = at + marker.length;
  }
  return count;
}

function hasUnclosedFence(text: string): boolean {
  const lines: string[] = text.split(/\r?\n/);
  let fence: string = '';
  for (const line of lines) {
    const m: RegExpMatchArray | null = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (m === null) {
      continue;
    }
    if (fence.length === 0) {
      fence = m[1].charAt(0).repeat(m[1].length);
    } else if (m[1].charAt(0) === fence.charAt(0) && m[1].length >= fence.length) {
      fence = '';
    }
  }
  return fence.length > 0;
}

/** Blank out fenced code blocks (including their info/fence lines). */
function stripFencedBlocks(text: string): string {
  const lines: string[] = text.split(/\r?\n/);
  const kept: string[] = [];
  let fenceChar: string = '';
  let fenceLen: number = 0;
  for (const line of lines) {
    const m: RegExpMatchArray | null = line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if (fenceChar.length === 0) {
      if (m !== null) {
        fenceChar = m[1].charAt(0);
        fenceLen = m[1].length;
        kept.push('');
      } else {
        kept.push(line);
      }
    } else {
      kept.push('');
      if (m !== null && m[1].charAt(0) === fenceChar && m[1].length >= fenceLen) {
        fenceChar = '';
        fenceLen = 0;
      }
    }
  }
  return kept.join('\n');
}

/** Remove completed inline code spans; an unclosed tail backtick remains. */
function stripInlineCode(text: string): string {
  let out: string = '';
  let i: number = 0;
  while (i < text.length) {
    const ch: string = text[i];
    // Escaped backticks are prose, not code delimiters (OPEN-54 probe 5e):
    // they must not contribute an unmatched backtick to the odd-count repair.
    // Consume the whole escape pair so `\\`` still leaves its backtick live.
    if (ch === '\\' && i + 1 < text.length && INLINE_ESCAPABLE.indexOf(text[i + 1]) >= 0) {
      out += text[i + 1] === '`' ? ' ' : text.substring(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === '`') {
      const n: number = countRun(text, i, '`');
      let j: number = i + n;
      while (j < text.length && text[j] !== '`' && text[j] !== '\n') {
        j += 1;
      }
      if (j < text.length && text[j] === '`') {
        i = j + countRun(text, j, '`');
        continue;
      }
      // A run of two or more backticks also pairs with itself, as the old
      // /`+[^`\n]*`+/ masking did; only a lone tail backtick stays visible.
      if (n === 1) {
        out += '`';
        i += 1;
        continue;
      }
      i += n;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function makeBlock(
  kind: MdBlockKind,
  key: string,
  spans: MdInlineSpan[] = [],
  level: number = 0,
  lang: string = '',
  code: string = '',
  ordered: boolean = false,
  items: MdListItem[] = [],
  table: MdTable | null = null,
): MdBlock {
  return {
    kind, key, spans, level, lang, code, ordered, items, table,
  };
}

function isTableDelimiter(line: string): boolean {
  const trimmed: string = line.trim();
  if (trimmed.indexOf('-') < 0) {
    return false;
  }
  return /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed)
    || /^\|?\s*:?-{2,}:?\s*\|$/.test(trimmed);
}

function splitTableCells(line: string): string[] {
  let s: string = line.trim();
  if (s.startsWith('|')) {
    s = s.substring(1);
  }
  if (s.endsWith('|') && !s.endsWith('\\|')) {
    s = s.substring(0, s.length - 1);
  }
  const cells: string[] = [];
  let current: string = '';
  for (let i: number = 0; i < s.length; i++) {
    if (s[i] === '\\' && i + 1 < s.length) {
      current += s[i + 1];
      i += 1;
    } else if (s[i] === '|') {
      cells.push(current.trim());
      current = '';
    } else {
      current += s[i];
    }
  }
  cells.push(current.trim());
  return cells;
}

function isHr(line: string): boolean {
  return /^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line);
}

function isFenceStart(line: string): RegExpMatchArray | null {
  return line.match(/^\s{0,3}(`{3,}|~{3,})\s*([^\s`~]*)\s*$/);
}

function isHeadingStart(line: string): RegExpMatchArray | null {
  return line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
}

function isQuoteStart(line: string): boolean {
  return /^\s{0,3}>\s?/.test(line);
}

function isListStart(line: string): RegExpMatchArray | null {
  return line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
}

function startsBlock(lines: string[], index: number): boolean {
  if (index >= lines.length) {
    return true;
  }
  const line: string = lines[index];
  if (line.trim().length === 0) {
    return true;
  }
  if (isFenceStart(line) !== null || isHeadingStart(line) !== null || isQuoteStart(line)
    || isListStart(line) !== null || isHr(line)) {
    return true;
  }
  if (index + 1 < lines.length && line.indexOf('|') >= 0 && isTableDelimiter(lines[index + 1])) {
    return true;
  }
  return false;
}

/**
 * Parse markdown into a safe, renderer-friendly block array. Keys are stable
 * by block index within one parse; streaming tail changes only its last key.
 */
export function parseMarkdown(source: string, options: MdParseOptions = {}): MdBlock[] {
  const streaming: boolean = options.streaming === true;
  let text: string = source.replace(/\r\n?/g, '\n');
  if (streaming) {
    text = repairStreamingMarkdown(text);
  }
  const lines: string[] = text.split('\n');
  const blocks: MdBlock[] = [];
  let index: number = 0;
  let blockNo: number = 0;
  const nextKey = (): string => `b${blockNo++}`;

  while (index < lines.length) {
    const line: string = lines[index];
    if (line.trim().length === 0) {
      index += 1;
      continue;
    }
    const fence: RegExpMatchArray | null = isFenceStart(line);
    if (fence !== null) {
      const markerChar: string = fence[1].charAt(0);
      const markerLen: number = fence[1].length;
      const lang: string = fence[2].trim().toLowerCase();
      index += 1;
      const codeLines: string[] = [];
      while (index < lines.length) {
        const close: RegExpMatchArray | null = lines[index].match(/^\s{0,3}(`{3,}|~{3,})\s*$/);
        if (close !== null && close[1].charAt(0) === markerChar && close[1].length >= markerLen) {
          index += 1;
          break;
        }
        codeLines.push(lines[index]);
        index += 1;
      }
      blocks.push(makeBlock('code', nextKey(), [], 0, lang, codeLines.join('\n')));
      continue;
    }
    const heading: RegExpMatchArray | null = isHeadingStart(line);
    if (heading !== null) {
      const level: number = heading[1].length;
      let content: string = heading[2].trim();
      content = content.replace(/\s+#+\s*$/, '');
      blocks.push(makeBlock('heading', nextKey(), parseInline(content, streaming), level));
      index += 1;
      continue;
    }
    if (isHr(line)) {
      blocks.push(makeBlock('hr', nextKey()));
      index += 1;
      continue;
    }
    if (index + 1 < lines.length && line.indexOf('|') >= 0 && isTableDelimiter(lines[index + 1])) {
      const headerCells: string[] = splitTableCells(line);
      const alignCells: string[] = splitTableCells(lines[index + 1]);
      const aligns: string[] = [];
      for (const raw of alignCells) {
        const t: string = raw.trim();
        if (t.startsWith(':') && t.endsWith(':')) {
          aligns.push('center');
        } else if (t.endsWith(':')) {
          aligns.push('right');
        } else {
          aligns.push('left');
        }
      }
      index += 2;
      const rowLines: string[] = [];
      while (index < lines.length && lines[index].trim().length > 0 && lines[index].indexOf('|') >= 0) {
        rowLines.push(lines[index]);
        index += 1;
      }
      const columnCount: number = headerCells.length;
      const header: MdTableRow = {
        key: 'h',
        cells: headerCells.map((cell: string, cellIndex: number): MdCell => ({
          key: 'h' + cellIndex, spans: parseInline(cell, streaming),
        })),
      };
      const rows: MdTableRow[] = rowLines.map((rowLine: string, rowIndex: number): MdTableRow => {
        const rawCells: string[] = splitTableCells(rowLine);
        const cells: MdCell[] = [];
        for (let c: number = 0; c < columnCount; c++) {
          cells.push({ key: 'r' + rowIndex + 'c' + c, spans: parseInline(c < rawCells.length ? rawCells[c] : '', streaming) });
        }
        return { key: 'r' + rowIndex, cells };
      });
      blocks.push(makeBlock('table', nextKey(), [], 0, '', '', false, [], { aligns, header, rows }));
      continue;
    }
    if (isQuoteStart(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && isQuoteStart(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s{0,3}>\s?/, ''));
        index += 1;
      }
      blocks.push(makeBlock('quote', nextKey(), parseInline(quoteLines.join('\n'), streaming)));
      continue;
    }
    if (isListStart(line) !== null) {
      const rawItems: RawListItem[] = [];
      let current: RawListItem | null = null;
      let listOrdered: boolean | null = null;
      while (index < lines.length) {
        const m: RegExpMatchArray | null = isListStart(lines[index]);
        if (m !== null) {
          const marker: string = m[2];
          const ordered: boolean = /^\d/.test(marker);
          if (listOrdered === null) {
            listOrdered = ordered;
          } else if (ordered !== listOrdered) {
            break;
          }
          current = {
            indent: Math.min(4, Math.floor(m[1].replace(/\t/g, '  ').length / 2)),
            ordered,
            marker: ordered ? marker.replace(/[.)]$/, '.') : '•',
            text: m[3],
          };
          rawItems.push(current);
          index += 1;
          continue;
        }
        if (lines[index].trim().length === 0) {
          break;
        }
        if (startsBlock(lines, index)) {
          break;
        }
        if (current !== null) {
          current.text += '\n' + lines[index].trim();
          index += 1;
          continue;
        }
        break;
      }
      const items: MdListItem[] = rawItems.map((raw: RawListItem, itemIndex: number): MdListItem => {
        let content: string = raw.text;
        let checked: boolean | null = null;
        const task: RegExpMatchArray | null = content.match(/^\[( |x|X)\]\s+([\s\S]*)$/);
        if (task !== null) {
          checked = task[1] !== ' ';
          content = task[2];
        }
        return {
          key: 'i' + itemIndex,
          indent: raw.indent,
          ordered: raw.ordered,
          marker: raw.marker,
          checked,
          spans: parseInline(content, streaming),
        };
      });
      blocks.push(makeBlock('list', nextKey(), [], 0, '', '', rawItems.length > 0 && rawItems[0].ordered, items));
      continue;
    }
    const paragraphLines: string[] = [line.trim()];
    index += 1;
    while (index < lines.length && !startsBlock(lines, index)) {
      paragraphLines.push(lines[index].trim());
      index += 1;
    }
    blocks.push(makeBlock('paragraph', nextKey(), parseInline(paragraphLines.join('\n'), streaming)));
  }
  return blocks;
}

// ---------------------------------------------------------------- highlighting

export type CodeTokenKind = 'plain' | 'comment' | 'string' | 'number' | 'keyword' | 'punctuation';

export interface CodeToken {
  readonly text: string;
  readonly kind: CodeTokenKind;
}

const HASH_COMMENT_LANGS: string[] = ['sh', 'bash', 'zsh', 'shell', 'python', 'py', 'yaml', 'yml', 'toml', 'ini'];
const KEYWORDS: string[] = [
  'const', 'let', 'var', 'function', 'return', 'async', 'await', 'import', 'export', 'from', 'type',
  'interface', 'extends', 'implements', 'class', 'new', 'if', 'else', 'for', 'while', 'switch', 'case',
  'default', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'true', 'false', 'null', 'undefined',
  'public', 'private', 'protected', 'readonly', 'static', 'void', 'number', 'string', 'boolean', 'this',
  'def', 'return', 'lambda', 'None', 'True', 'False', 'and', 'or', 'not', 'in', 'is', 'with', 'as',
  'fn', 'pub', 'use', 'mod', 'match', 'impl', 'struct', 'enum', 'trait', 'mut', 'package', 'func', 'go',
  'select', 'range', 'defer', 'chan', 'map', 'echo', 'then', 'fi', 'done', 'do', 'elif', 'local',
];

export function highlightCode(code: string, lang: string): CodeToken[] {
  if (code.length === 0) {
    return [];
  }
  const language: string = lang.trim().toLowerCase();
  const known: boolean = language.length > 0 && (
    ['js', 'javascript', 'ts', 'typescript', 'arkts', 'ets', 'json', 'jsonc', 'python', 'py',
      'sh', 'bash', 'zsh', 'shell', 'go', 'rust', 'rs', 'java', 'kotlin', 'kt', 'c', 'cpp', 'c++',
      'css', 'scss', 'html', 'xml', 'yaml', 'yml', 'toml', 'sql', 'dart', 'swift'].indexOf(language) >= 0
  );
  if (!known || code.length > 24000) {
    return [{ text: code, kind: 'plain' }];
  }
  const hashComment: boolean = HASH_COMMENT_LANGS.indexOf(language) >= 0;
  const markup: boolean = ['html', 'xml', 'css', 'scss'].indexOf(language) >= 0;
  const parts: string[] = [];
  if (hashComment) {
    parts.push('#[^\\n]*', '"(?:\\\\.|[^"\\\\\\n])*"', "'(?:\\\\.|[^'\\\\\\n])*'", '\\b\\d+(?:\\.\\d+)?\\b');
  } else if (markup) {
    parts.push('<!--[\\s\\S]*?-->', '"(?:\\\\.|[^"\\\\\\n])*"', "'(?:\\\\.|[^'\\\\\\n])*'", '</?[A-Za-z][A-Za-z0-9-]*');
  } else {
    parts.push('//[^\\n]*', '/\\*[\\s\\S]*?\\*/', '"(?:\\\\.|[^"\\\\\\n])*"', "'(?:\\\\.|[^'\\\\\\n])*'",
      '`(?:\\\\.|[^`\\\\])*`', '\\b\\d+(?:\\.\\d+)?\\b');
  }
  const keywordPattern: RegExp = new RegExp('\\b(?:' + KEYWORDS.map((k: string): string => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'g');
  const tokenPattern: RegExp = new RegExp(parts.join('|'), 'g');
  const out: CodeToken[] = [];
  let last: number = 0;
  let match: RegExpExecArray | null = tokenPattern.exec(code);
  while (match !== null) {
    if (match.index > last) {
      pushCodePlain(out, code.substring(last, match.index), keywordPattern);
    }
    const raw: string = match[0];
    let kind: CodeTokenKind = 'plain';
    if (raw.startsWith('//') || raw.startsWith('/*') || raw.startsWith('#') || raw.startsWith('<!--')) {
      kind = 'comment';
    } else if (raw.startsWith('"') || raw.startsWith("'") || raw.startsWith('`')) {
      kind = 'string';
    } else if (/^\d/.test(raw)) {
      kind = 'number';
    } else if (raw.startsWith('<')) {
      kind = 'keyword';
    }
    out.push({ text: raw, kind });
    last = match.index + raw.length;
    match = tokenPattern.exec(code);
  }
  if (last < code.length) {
    pushCodePlain(out, code.substring(last), keywordPattern);
  }
  return out;
}

function pushCodePlain(out: CodeToken[], text: string, keywordPattern: RegExp): void {
  keywordPattern.lastIndex = 0;
  let last: number = 0;
  let match: RegExpExecArray | null = keywordPattern.exec(text);
  while (match !== null) {
    if (match.index > last) {
      out.push({ text: text.substring(last, match.index), kind: 'plain' });
    }
    out.push({ text: match[0], kind: 'keyword' });
    last = match.index + match[0].length;
    keywordPattern.lastIndex = last;
    match = keywordPattern.exec(text);
  }
  if (last < text.length) {
    out.push({ text: text.substring(last), kind: 'plain' });
  }
}
