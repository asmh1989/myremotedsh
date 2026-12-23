import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TERMINAL_DEFAULT_COLS,
  TERMINAL_DEFAULT_ROWS,
  TERMINAL_DEFAULT_SCROLLBACK,
  TerminalScreen,
  createTerminalScreen,
  terminalScreenSize,
  terminalTextWidth,
} from '../../app/entry/src/main/ets/core/terminal/terminal-screen.ts';
import { parseTerminalFrame } from '../../app/entry/src/main/ets/core/terminal/terminal-protocol.ts';

function screen(cols: number, rows: number, scrollback?: number): TerminalScreen {
  return createTerminalScreen(cols, rows, scrollback === undefined ? undefined : { scrollback: scrollback });
}

test('createTerminalScreen: defaults, custom size, minimum clamping and initial state', () => {
  const defaults = createTerminalScreen();
  assert.equal(defaults.cols, TERMINAL_DEFAULT_COLS);
  assert.equal(defaults.rows, TERMINAL_DEFAULT_ROWS);
  assert.equal(defaults.lines().length, TERMINAL_DEFAULT_ROWS);
  assert.equal(defaults.lines().every((line: string) => line === ''), true);
  assert.deepEqual(defaults.cursor, { col: 0, row: 0, visible: true });
  assert.deepEqual(defaults.getCursor(), { col: 0, row: 0, visible: true });
  assert.deepEqual(defaults.cursorInfo(), { col: 0, row: 0, visible: true });
  assert.equal(defaults.isAlternateScreen(), false);
  assert.equal(defaults.isAutoWrap(), true);
  assert.equal(defaults.isCursorVisible(), true);
  assert.equal(defaults.isBracketedPaste(), false);

  const custom = screen(42, 7);
  assert.equal(custom.cols, 42);
  assert.equal(custom.rows, 7);
  assert.equal(custom.lines().length, 7);
  assert.deepEqual(terminalScreenSize(custom), { cols: 42, rows: 7 });

  // The screen model clamps to at least one cell; the Host still enforces
  // cols >= 2 / rows >= 1 for real terminals.
  const tiny = screen(-5, 0);
  assert.equal(tiny.cols, 1);
  assert.equal(tiny.rows, 1);
  assert.deepEqual(tiny.lines(), ['']);

  const revision = custom.revision;
  custom.feed('x');
  assert.equal(custom.revision, revision + 1);
});

test('CRLF, CR, LF and BS semantics', () => {
  const s = screen(10, 4);
  s.feed('ab\r\ncd');
  assert.deepEqual(s.lines(), ['ab', 'cd', '', '']);
  assert.deepEqual(s.getCursor(), { col: 2, row: 1, visible: true });

  // CR alone returns to column 0 on the same row; the next text overwrites.
  s.feed('\rX');
  assert.deepEqual(s.lines(), ['ab', 'Xd', '', '']);
  assert.deepEqual(s.getCursor(), { col: 1, row: 1, visible: true });

  // LF alone indexes down and keeps the column.
  s.feed('\nY');
  assert.deepEqual(s.lines(), ['ab', 'Xd', ' Y', '']);
  assert.deepEqual(s.getCursor(), { col: 2, row: 2, visible: true });

  // BS moves left; writing overwrites the previous character.
  const back = screen(10, 2);
  back.feed('abc\bX');
  assert.deepEqual(back.lines(), ['abX', '']);
  assert.deepEqual(back.getCursor(), { col: 3, row: 0, visible: true });
  back.feed('\b\b\b\b\bZ');
  // Backspace stops at column 0; Z overwrites the first cell.
  assert.deepEqual(back.lines(), ['ZbX', '']);
  assert.equal(back.cursor.col, 1);

  // Deferred wrap: after a full row, BS clears the pending wrap first.
  const wrapped = screen(5, 2);
  wrapped.feed('abcde\bX');
  assert.deepEqual(wrapped.lines(), ['abcXe', '']);
  assert.deepEqual(wrapped.getCursor(), { col: 4, row: 0, visible: true });
});

test('TAB advances to 8-column tab stops and clamps at the right margin', () => {
  const s = screen(20, 2);
  s.feed('a\tb');
  assert.equal(s.lines()[0], 'a       b');
  assert.deepEqual(s.getCursor(), { col: 9, row: 0, visible: true });

  s.feed('\r\tX');
  // CR returns to column 0, so TAB goes to the first stop (column 8) and X
  // overwrites the earlier b there.
  assert.equal(s.lines()[0], 'a       X');
  assert.deepEqual(s.getCursor(), { col: 9, row: 0, visible: true });

  // A tab at the last column cannot move past the margin.
  const edge = screen(10, 1);
  edge.feed('\x1b[1;10H\tQ');
  assert.equal(edge.lines()[0], '         Q');
  assert.equal(edge.cursor.col, 9);
});

test('CSI cursor positioning: H/f/G/A/B/C/D/E/F/d and clamping', () => {
  const s = screen(25, 6);
  s.feed('\x1b[4;20HX');
  assert.equal(s.lines()[3], ' '.repeat(19) + 'X');
  assert.deepEqual(s.getCursor(), { col: 20, row: 3, visible: true });

  s.feed('\x1b[2;3H');
  assert.deepEqual(s.getCursor(), { col: 2, row: 1, visible: true });
  s.feed('\x1b[2;3f');
  assert.deepEqual(s.getCursor(), { col: 2, row: 1, visible: true });

  s.feed('\x1b[3G');
  assert.deepEqual(s.getCursor(), { col: 2, row: 1, visible: true });
  s.feed('\x1b[G');
  assert.deepEqual(s.getCursor(), { col: 0, row: 1, visible: true });
  s.feed('\x1b[7G');
  assert.deepEqual(s.getCursor(), { col: 6, row: 1, visible: true });

  s.feed('\x1b[5;5H\x1b[2A\x1b[3D');
  assert.deepEqual(s.getCursor(), { col: 1, row: 2, visible: true });
  s.feed('\x1b[3B\x1b[2C');
  assert.deepEqual(s.getCursor(), { col: 3, row: 5, visible: true });
  s.feed('\x1b[H');
  assert.deepEqual(s.getCursor(), { col: 0, row: 0, visible: true });

  // E/F move to the start/end of a line; d addresses a row; a/e are aliases.
  s.feed('\x1b[3;9H\x1b[2E');
  assert.deepEqual(s.getCursor(), { col: 0, row: 4, visible: true });
  s.feed('\x1b[2F');
  assert.deepEqual(s.getCursor(), { col: 0, row: 2, visible: true });
  s.feed('\x1b[6d\x1b[4G');
  assert.deepEqual(s.getCursor(), { col: 3, row: 5, visible: true });
  s.feed('\x1b[2a');
  assert.deepEqual(s.getCursor(), { col: 5, row: 5, visible: true });
  s.feed('\x1b[2e');
  assert.deepEqual(s.getCursor(), { col: 5, row: 5, visible: true });

  // Out-of-range positions clamp to the grid instead of wrapping.
  s.feed('\x1b[999;999H');
  assert.deepEqual(s.getCursor(), { col: 24, row: 5, visible: true });
  s.feed('\x1b[1;1H\x1b[999A\x1b[999D');
  assert.deepEqual(s.getCursor(), { col: 0, row: 0, visible: true });
  s.feed('\x1b[999B\x1b[999C');
  assert.deepEqual(s.getCursor(), { col: 24, row: 5, visible: true });

  // Typical cmd.exe/pwsh-style positioning on a small grid (clamped).
  const small = screen(10, 3);
  small.feed('\x1b[4;20HZ');
  assert.deepEqual(small.lines(), ['', '', '         Z']);
  assert.deepEqual(small.getCursor(), { col: 9, row: 2, visible: true });
});

test('erase in display (J) and erase in line (K)', () => {
  const s = screen(10, 3);
  s.feed('abcdefghij\r\nklmnopqrst\r\nuvwxyz');

  s.feed('\x1b[2;5H\x1b[K');
  assert.deepEqual(s.lines(), ['abcdefghij', 'klmn', 'uvwxyz']);
  assert.deepEqual(s.getCursor(), { col: 4, row: 1, visible: true });

  s.feed('\x1b[2;5H\x1b[1K');
  assert.deepEqual(s.lines(), ['abcdefghij', '', 'uvwxyz']);
  s.feed('\x1b[2;5H\x1b[2K');
  assert.deepEqual(s.lines(), ['abcdefghij', '', 'uvwxyz']);

  // ED 2 clears the whole viewport but does not move the cursor.
  s.feed('\x1b[2;5H\x1b[2J');
  assert.deepEqual(s.lines(), ['', '', '']);
  assert.deepEqual(s.getCursor(), { col: 4, row: 1, visible: true });

  // ED 0 clears from the cursor to the end of the screen.
  const below = screen(6, 3);
  below.feed('111111\r\n222222\r\n333333\x1b[2;4H\x1b[J');
  assert.deepEqual(below.lines(), ['111111', '222', '']);
  assert.deepEqual(below.getCursor(), { col: 3, row: 1, visible: true });

  // ED 1 clears from the start of the screen through the cursor.
  const above = screen(6, 3);
  above.feed('111111\r\n222222\r\n333333\x1b[2;4H\x1b[1J');
  // The cursor cell is included: columns 0-3 of row 1 are cleared, while the
  // remaining "22" stays in columns 4 and 5.
  assert.deepEqual(above.lines(), ['', '    22', '333333']);

  // ED 3 drops only the retained scrollback.
  const history = screen(6, 2);
  history.feed('one\r\ntwo\r\nthree');
  assert.equal(history.scrollbackCount(), 1);
  history.feed('\x1b[3J');
  assert.equal(history.scrollbackCount(), 0);
  assert.deepEqual(history.lines(), ['two', 'three']);
});

test('ED 2 followed by CUP home is the common cmd.exe clear-screen sequence', () => {
  const s = screen(20, 4);
  s.feed('old line 1\r\nold line 2\r\nold line 3');
  s.feed('\x1b[2J\x1b[H');
  assert.deepEqual(s.lines(), ['', '', '', '']);
  assert.deepEqual(s.getCursor(), { col: 0, row: 0, visible: true });
  s.feed('new prompt> ');
  assert.deepEqual(s.lines(), ['new prompt>', '', '', '']);
  assert.deepEqual(s.getCursor(), { col: 12, row: 0, visible: true });
});

test('SGR parameters and sub-parameters are consumed without changing plain text', () => {
  const s = screen(30, 2);
  s.feed('\x1b[31mred\x1b[0m \x1b[1;4;38;5;196mgreen\x1b[22;39m!\x1b[38:2::255:0:0m?');
  assert.deepEqual(s.lines(), ['red green!?', '']);
  assert.deepEqual(s.getCursor(), { col: 11, row: 0, visible: true });
  // The same row is available as styled spans; plain text above is unchanged.
  assert.deepEqual(s.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [
    ['red', 1],
    [' ', -1],
    ['green', 196],
    ['!', -1],
    ['?', 0x1000000 | 0xFF0000],
  ]);

  // Empty SGR parameters and resets do not write anything visible.
  const empty = screen(10, 1);
  empty.feed('a\x1b[m\x1b[;m\x1b[0mb');
  assert.equal(empty.lines()[0], 'ab');
});

test('OSC, DCS, APC, PM, charset designation and unknown escapes are ignored', () => {
  const s = screen(30, 2);
  s.feed('\x1b]0;窗口标题\x07ok');
  assert.equal(s.lines()[0], 'ok');
  s.feed('\x1b]2;title\x1b\\!');
  assert.equal(s.lines()[0], 'ok!');
  s.feed('\x1b(BZ');
  assert.equal(s.lines()[0], 'ok!Z');
  s.feed('\x1b)0Q');
  assert.equal(s.lines()[0], 'ok!ZQ');
  s.feed('\x1bPignored\x1b\\R');
  assert.equal(s.lines()[0], 'ok!ZQR');
  s.feed('\x1b_apc\x07S');
  assert.equal(s.lines()[0], 'ok!ZQRS');
  s.feed('\x1b^pm\x1b\\T');
  assert.equal(s.lines()[0], 'ok!ZQRST');
  s.feed('\x1b#8\x1b%G\x1bZ');
  assert.equal(s.lines()[0], 'ok!ZQRST');
  assert.deepEqual(s.getCursor(), { col: 8, row: 0, visible: true });
});

test('DEC private modes: ?25 cursor visibility, ?7 autowrap, ?1004 focus, ?2004 bracketed paste', () => {
  const s = screen(5, 2);
  s.feed('\x1b[?25l');
  assert.equal(s.isCursorVisible(), false);
  assert.deepEqual(s.cursor, { col: 0, row: 0, visible: false });
  s.feed('\x1b[?25h');
  assert.equal(s.isCursorVisible(), true);
  assert.equal(s.cursor.visible, true);

  // ?7l disables wrapping: extra characters overwrite the last column.
  s.feed('\x1b[?7l');
  assert.equal(s.isAutoWrap(), false);
  s.feed('abcdefg');
  assert.deepEqual(s.lines(), ['abcdg', '']);
  assert.deepEqual(s.getCursor(), { col: 4, row: 0, visible: true });

  s.feed('\x1b[?7h\x1b[1;1H');
  assert.equal(s.isAutoWrap(), true);
  s.feed('abcdefg');
  assert.deepEqual(s.lines(), ['abcde', 'fg']);
  assert.deepEqual(s.getCursor(), { col: 2, row: 1, visible: true });

  // Focus reporting and bracketed paste do not print anything.
  s.feed('\x1b[?1004h\x1b[?2004h');
  assert.equal(s.isBracketedPaste(), true);
  s.feed('Z');
  assert.equal(s.lines()[1], 'fgZ');
  s.feed('\x1b[?2004l\x1b[?1004l');
  assert.equal(s.isBracketedPaste(), false);
  s.feed('W');
  assert.equal(s.lines()[1], 'fgZW');
});

test('alternate screen (?1049) preserves the normal buffer and cursor', () => {
  const s = screen(10, 3);
  s.feed('normal\r\nline2');
  const before = s.getCursor();
  assert.deepEqual(before, { col: 5, row: 1, visible: true });

  s.feed('\x1b[?1049h');
  assert.equal(s.isAlternateScreen(), true);
  assert.deepEqual(s.lines(), ['', '', '']);
  assert.deepEqual(s.getCursor(), { col: 0, row: 0, visible: true });

  s.feed('\x1b[2J\x1b[Halt text');
  assert.deepEqual(s.lines(), ['alt text', '', '']);
  s.feed('\r\nmore');
  assert.equal(s.scrollbackCount(), 0, 'alternate-screen scrolling must not enter scrollback');

  s.feed('\x1b[?1049l');
  assert.equal(s.isAlternateScreen(), false);
  assert.deepEqual(s.lines(), ['normal', 'line2', '']);
  assert.deepEqual(s.getCursor(), before);
  assert.equal(s.scrollbackCount(), 0);

  // ?1047 and ?47 provide the same basic switch for snapshots that use them.
  const quick = screen(10, 2);
  quick.feed('base');
  quick.feed('\x1b[?47hALT');
  assert.equal(quick.isAlternateScreen(), true);
  assert.deepEqual(quick.lines(), ['ALT', '']);
  quick.feed('\x1b[?47l');
  assert.deepEqual(quick.lines(), ['base', '']);
  assert.equal(quick.getCursor().col, 4);
});

test('an xterm snapshot that opens the alternate buffer feeds correctly', () => {
  const s = screen(20, 4);
  s.feed('normal prompt');
  const normalCursor = s.getCursor();
  s.feed('\x1b[?1049h\x1b[Halt screen content\x1b[?25h');
  assert.equal(s.isAlternateScreen(), true);
  assert.deepEqual(s.lines(), ['alt screen content', '', '', '']);
  s.feed('\x1b[?1049l');
  assert.deepEqual(s.lines(), ['normal prompt', '', '', '']);
  assert.deepEqual(s.getCursor(), normalCursor);
  assert.equal(s.scrollbackCount(), 0);
});

test('East Asian wide characters occupy two cells; combining marks are zero width', () => {
  const s = screen(6, 3);
  s.feed('中文AB');
  assert.deepEqual(s.lines(), ['中文AB', '', '']);
  assert.deepEqual(s.getCursor(), { col: 5, row: 0, visible: true });
  assert.equal(terminalTextWidth('中文AB'), 6);
  assert.equal(terminalTextWidth(''), 0);
  assert.equal(terminalTextWidth('abc'), 3);
  assert.equal(terminalTextWidth('A中B'), 4);
  assert.equal(terminalTextWidth('e\u0301'), 1);
  assert.equal(terminalTextWidth('😀'), 2);
  assert.equal(terminalTextWidth('\u001b'), 0);

  // Padded rows have a display width of exactly cols.
  const padded = s.paddedLines();
  assert.equal(padded.length, 3);
  assert.equal(terminalTextWidth(padded[0]), 6);
  assert.equal(padded[1], '      ');
  assert.equal(padded[2], '      ');

  // Writing on a continuation cell clears the whole wide glyph first.
  const cont = screen(6, 2);
  cont.feed('中文XY');
  cont.feed('\x1b[1;4HZ');
  assert.deepEqual(cont.lines(), ['中 ZXY', '']);
  assert.deepEqual(cont.getCursor(), { col: 4, row: 0, visible: true });

  // Writing on the lead cell also clears its continuation.
  const lead = screen(6, 2);
  lead.feed('中文');
  lead.feed('\x1b[1;1HQ');
  assert.deepEqual(lead.lines(), ['Q 文', '']);
  assert.deepEqual(lead.getCursor(), { col: 1, row: 0, visible: true });

  // Erase operations never leave an orphaned continuation cell behind.
  const erased = screen(6, 2);
  erased.feed('中文AB');
  erased.feed('\x1b[1;2H\x1b[1X');
  assert.deepEqual(erased.lines(), ['  文AB', '']);
  assert.equal(terminalTextWidth(erased.lines()[0]), 6);
});

test('wide characters wrap at the right margin and never split across rows', () => {
  const wrapped = screen(4, 2);
  wrapped.feed('abc中');
  assert.deepEqual(wrapped.lines(), ['abc', '中']);
  assert.deepEqual(wrapped.getCursor(), { col: 2, row: 1, visible: true });

  // With autowrap disabled a wide glyph that cannot fit is not written.
  const noWrap = screen(4, 2);
  noWrap.feed('\x1b[?7labc中');
  assert.deepEqual(noWrap.lines(), ['abc', '']);
  assert.deepEqual(noWrap.getCursor(), { col: 3, row: 0, visible: true });

  // Exact fit leaves a deferred wrap; the next character starts row 1.
  const exact = screen(4, 2);
  exact.feed('中文中');
  assert.deepEqual(exact.lines(), ['中文', '中']);
  assert.deepEqual(exact.getCursor(), { col: 2, row: 1, visible: true });

  // Shrinking columns drops an orphaned wide glyph instead of trailing junk.
  const shrunk = screen(4, 3);
  shrunk.feed('中文');
  shrunk.resize(3, 3);
  assert.deepEqual(shrunk.lines(), ['中', '', '']);
  assert.equal(terminalTextWidth(shrunk.lines()[0]), 2);
});

test('autowrap, scrolling and bounded scrollback; allLines is scrollback + visible rows', () => {
  const s = screen(3, 2);
  s.feed('abcdefg');
  assert.deepEqual(s.lines(), ['def', 'g']);
  assert.deepEqual(s.scrollbackLines(), ['abc']);
  assert.deepEqual(s.allLines(), ['abc', 'def', 'g']);
  assert.deepEqual(s.getCursor(), { col: 1, row: 1, visible: true });
  assert.equal(s.scrollbackCount(), 1);

  // Scrollback is bounded; the oldest lines are dropped first.
  const bounded = screen(4, 2, 3);
  bounded.feed('1\r\n2\r\n3\r\n4\r\n5\r\n6');
  assert.deepEqual(bounded.lines(), ['5', '6']);
  assert.deepEqual(bounded.scrollbackLines(), ['2', '3', '4']);
  assert.deepEqual(bounded.allLines(), ['2', '3', '4', '5', '6']);
  assert.equal(bounded.scrollbackCount(), 3);

  // scrollback: 0 keeps no history but still scrolls the visible grid.
  const none = screen(4, 2, 0);
  none.feed('1\r\n2\r\n3\r\n4\r\n5\r\n6');
  assert.deepEqual(none.lines(), ['5', '6']);
  assert.deepEqual(none.scrollbackLines(), []);
  assert.deepEqual(none.allLines(), ['5', '6']);

  // scrollbackLines() returns a fresh copy.
  const copy = bounded.scrollbackLines();
  copy.push('mutated');
  assert.equal(bounded.scrollbackCount(), 3);
});

test('snapshot + multiple output increments: prompt, echo, SGR and exit output', () => {
  const s = createTerminalScreen(60, 8);
  const snapshot = '\x1b[?25lMicrosoft Windows [Version 10.0.26100.1]\r\n'
    + '(c) Microsoft Corporation. All rights reserved.\r\n\r\n'
    + 'C:\\Users\\me>\x1b[1C\x1b[?25h\x1b[?2004h';
  s.feed(snapshot);
  assert.deepEqual(s.lines().slice(0, 4), [
    'Microsoft Windows [Version 10.0.26100.1]',
    '(c) Microsoft Corporation. All rights reserved.',
    '',
    'C:\\Users\\me>',
  ]);
  assert.deepEqual(s.getCursor(), { col: 13, row: 3, visible: true });
  assert.equal(s.isBracketedPaste(), true);
  assert.equal(s.scrollbackCount(), 0);

  s.feed('dir');
  // The snapshot's CUF left column 12 blank; "dir" starts at column 13.
  assert.equal(s.lines()[3], 'C:\\Users\\me> dir');
  assert.deepEqual(s.getCursor(), { col: 16, row: 3, visible: true });

  s.feed('\r\n');
  s.feed('hello world');
  assert.equal(s.lines()[4], 'hello world');
  assert.deepEqual(s.getCursor(), { col: 11, row: 4, visible: true });

  s.feed('\r\nC:\\Users\\me> ');
  assert.equal(s.lines()[5], 'C:\\Users\\me>');
  assert.deepEqual(s.getCursor(), { col: 13, row: 5, visible: true });

  // A later frame with SGR starts a new row.
  s.feed('\r\n');
  s.feed('\x1b[32mok\x1b[0m\r\n');
  assert.equal(s.lines()[6], 'ok');
  assert.deepEqual(s.getCursor(), { col: 0, row: 7, visible: true });
});

test('xterm snapshot cursor restoration with relative escapes and trailing CUF', () => {
  // xterm serialize may end with CSI n A/B/C/D to restore the exact cursor
  // after the last content row, and uses CUF for blank runs.
  const relative = screen(10, 4);
  relative.feed('line1\r\nline2\x1b[1A\x1b[2D');
  assert.equal(relative.cursor.row, 0);
  assert.equal(relative.cursor.col, 3);

  const gap = screen(12, 2);
  gap.feed('a\x1b[3Cb');
  assert.equal(gap.lines()[0], 'a   b');
  assert.deepEqual(gap.getCursor(), { col: 5, row: 0, visible: true });

  // Snapshot with a trailing prompt space and cursor-forward: the trimmed
  // row loses the blank but the cursor still lands after it.
  const prompt = screen(20, 3);
  prompt.feed('PS>\x1b[1C');
  assert.equal(prompt.lines()[0], 'PS>');
  assert.deepEqual(prompt.getCursor(), { col: 4, row: 0, visible: true });
});

test('a multi-row snapshot (scrollback + viewport) fills history and leaves the right grid', () => {
  const rows: string[] = [];
  for (let index = 0; index < 30; index++) {
    rows.push('row-' + (index < 10 ? '0' : '') + String(index));
  }
  const s = screen(10, 5);
  s.feed(rows.join('\r\n'));

  assert.deepEqual(s.lines(), rows.slice(25));
  assert.deepEqual(s.scrollbackLines(), rows.slice(0, 25));
  assert.equal(s.scrollbackCount(), 25);
  assert.deepEqual(s.allLines(), rows);
  assert.deepEqual(s.getCursor(), { col: 6, row: 4, visible: true });
  assert.equal(s.snapshotText(), rows.slice(25).join('\n'));
  assert.equal(s.transcriptText(), rows.join('\n'));
});

test('resize: columns, rows, scrollback retention, cursor clamping and reset', () => {
  const s = screen(10, 3);
  s.feed('abcdefghij\r\nklmno\r\npqrst\r\nuvwxy');
  assert.deepEqual(s.lines(), ['klmno', 'pqrst', 'uvwxy']);
  assert.deepEqual(s.scrollbackLines(), ['abcdefghij']);
  assert.deepEqual(s.getCursor(), { col: 5, row: 2, visible: true });

  // Shrinking rows scrolls the top row off to keep the cursor visible.
  s.resize(10, 2);
  assert.deepEqual(s.lines(), ['pqrst', 'uvwxy']);
  assert.deepEqual(s.scrollbackLines(), ['abcdefghij', 'klmno']);
  assert.deepEqual(s.getCursor(), { col: 5, row: 1, visible: true });

  // Shrinking columns truncates rows and clamps the cursor.
  s.resize(5, 2);
  assert.deepEqual(s.lines(), ['pqrst', 'uvwxy']);
  assert.deepEqual(s.getCursor(), { col: 4, row: 1, visible: true });

  // Growing pads rows with blanks; growing rows appends blank rows.
  s.resize(12, 4);
  assert.equal(s.cols, 12);
  assert.equal(s.rows, 4);
  assert.deepEqual(s.lines(), ['pqrst', 'uvwxy', '', '']);
  assert.deepEqual(s.getCursor(), { col: 4, row: 1, visible: true });
  assert.equal(s.scrollbackCount(), 2);

  // A no-op resize leaves the revision untouched.
  const revision = s.revision;
  s.resize(12, 4);
  assert.equal(s.revision, revision);

  // reset clears the grid, scrollback, cursor and modes but keeps the size.
  s.feed('\x1b[?25l\x1b[?1049hALT');
  s.feed('\x1b[2;3H');
  assert.equal(s.isAlternateScreen(), true);
  s.reset();
  assert.equal(s.cols, 12);
  assert.equal(s.rows, 4);
  assert.deepEqual(s.lines(), ['', '', '', '']);
  assert.deepEqual(s.scrollbackLines(), []);
  assert.deepEqual(s.getCursor(), { col: 0, row: 0, visible: true });
  assert.equal(s.isAlternateScreen(), false);
  assert.equal(s.isCursorVisible(), true);
  assert.equal(s.isAutoWrap(), true);
  assert.equal(s.isBracketedPaste(), false);
  s.feed('ok');
  assert.equal(s.lines()[0], 'ok');
});

test('scroll regions: DECSTBM, LF at the bottom margin, RI and SU/SD', () => {
  const s = screen(6, 4);
  s.feed('l1\r\nl2\r\nl3\r\nl4');
  s.feed('\x1b[2;3r\x1b[3;1H\nX');
  assert.deepEqual(s.lines(), ['l1', 'l3', 'X', 'l4']);
  assert.deepEqual(s.getCursor(), { col: 1, row: 2, visible: true });

  s.feed('\x1b[2;1H\x1bM');
  assert.deepEqual(s.lines(), ['l1', '', 'l3', 'l4']);
  assert.deepEqual(s.getCursor(), { col: 0, row: 1, visible: true });

  s.feed('\x1b[r\x1b[1;1H\x1b[3S');
  assert.deepEqual(s.lines(), ['l4', '', '', '']);
  assert.deepEqual(s.scrollbackLines(), ['l1', '', 'l3']);
  assert.deepEqual(s.getCursor(), { col: 0, row: 0, visible: true });

  // DECSTBM homes the cursor; resize resets the region to the full screen.
  const region = screen(6, 4);
  region.feed('\x1b[2;3r');
  assert.deepEqual(region.getCursor(), { col: 0, row: 0, visible: true });
  region.resize(6, 3);
  region.feed('\x1b[3;1H\nX');
  assert.deepEqual(region.lines(), ['', '', 'X']);
});

test('insert/delete characters and lines, and ECH', () => {
  const s = screen(8, 4);
  s.feed('abcdef\r\nghijkl\r\nmnopqr\r\nstuvwx');

  s.feed('\x1b[2;4H\x1b[2@');
  assert.deepEqual(s.lines(), ['abcdef', 'ghi  jkl', 'mnopqr', 'stuvwx']);
  assert.deepEqual(s.getCursor(), { col: 3, row: 1, visible: true });

  s.feed('\x1b[2;4H\x1b[2P');
  assert.deepEqual(s.lines(), ['abcdef', 'ghijkl', 'mnopqr', 'stuvwx']);

  s.feed('\x1b[2;4H\x1b[1L');
  assert.deepEqual(s.lines(), ['abcdef', '', 'ghijkl', 'mnopqr']);
  assert.deepEqual(s.getCursor(), { col: 3, row: 1, visible: true });

  s.feed('\x1b[2;4H\x1b[2M');
  assert.deepEqual(s.lines(), ['abcdef', 'mnopqr', '', '']);

  // ECH erases N cells from the cursor without moving it.
  const ech = screen(8, 1);
  ech.feed('abcdefgh\x1b[1;3H\x1b[2X');
  assert.equal(ech.lines()[0], 'ab  efgh');
  assert.deepEqual(ech.getCursor(), { col: 2, row: 0, visible: true });
});

test('escape sequences and surrogate pairs split across feed calls', () => {
  const s = screen(20, 3);
  s.feed('a\x1b[2;');
  s.feed('3Hb\x1b]0;ti');
  s.feed('tle\x07c\x1b(');
  s.feed('Bd\x1b[31');
  s.feed('mE');
  assert.deepEqual(s.lines(), ['a', '  bcdE', '']);
  assert.deepEqual(s.getCursor(), { col: 6, row: 1, visible: true });

  const emoji = screen(8, 2);
  emoji.feed('A\ud83d');
  emoji.feed('\ude00B');
  assert.deepEqual(emoji.lines(), ['A😀B', '']);
  assert.deepEqual(emoji.getCursor(), { col: 4, row: 0, visible: true });

  const csi = screen(10, 2);
  csi.feed('\x1b[?25');
  csi.feed('l');
  assert.equal(csi.cursor.visible, false);
  csi.feed('\x1b[2;5');
  csi.feed('HZ');
  assert.equal(csi.lines()[1], '    Z');
});

test('malformed and hostile input is ignored without throwing', () => {
  const s = screen(10, 2);
  s.feed('\x1b[?;999999999999999999999h\x1b[999999999H\x1b[<u\x1b[>0;276;0c');
  assert.deepEqual(s.lines(), ['', '']);
  assert.deepEqual(s.getCursor(), { col: 0, row: 1, visible: true });

  // An unterminated OSC swallows everything until BEL or ST, then recovers.
  s.feed('\x1b]unterminated');
  s.feed('still title\x07OK');
  assert.equal(s.lines()[1], 'OK');
  assert.deepEqual(s.getCursor(), { col: 2, row: 1, visible: true });

  // An unterminated CSI is dropped by reset; control bytes never print.
  s.feed('\x1b[');
  s.reset();
  s.feed('ok\x00\x07\x0e\x0f\x7f');
  assert.equal(s.lines()[0], 'ok');
  assert.deepEqual(s.getCursor(), { col: 2, row: 0, visible: true });

  // Non-string feed values are harmless at runtime.
  (s as unknown as { feed: (data: string) => void }).feed(null as unknown as string);
  assert.equal(s.lines()[0], 'ok');
});

test('allLines/transcriptText after many scrolling outputs', () => {
  const s = screen(6, 3);
  let out: string = '';
  for (let index = 0; index < 50; index++) {
    out += 'L' + String(index) + '\r\n';
  }
  s.feed(out);
  assert.deepEqual(s.lines(), ['L48', 'L49', '']);
  assert.equal(s.scrollbackCount(), 48);
  assert.equal(s.allLines().length, 51);
  assert.equal(s.allLines()[0], 'L0');
  assert.equal(s.allLines()[49], 'L49');
  assert.equal(s.allLines()[50], '');
  assert.equal(s.transcriptText().endsWith('L49\n'), true);
});

test('attach-stream frames (snapshot, output, state) drive the screen end to end', () => {
  const info = {
    id: 'native-term-1',
    title: 'cmd.exe',
    shell: { path: 'C:\\Windows\\System32\\cmd.exe', name: 'cmd.exe', args: [] },
    cwd: 'D:\\work',
    cols: 20,
    rows: 3,
    state: 'running',
    exitCode: null,
    origin: 'user',
    control: 'user',
  };
  const snapshot = parseTerminalFrame({
    type: 'snapshot',
    sequence: 0,
    screen: 'C:\\work>\x1b[1C\x1b[?25h',
    info: info,
    writable: true,
    inputWindow: { maxBytes: 49152, frameOverheadBytes: 512 },
  });
  assert.notEqual(snapshot, null);
  if (snapshot === null || snapshot.type !== 'snapshot') {
    assert.fail('expected a valid snapshot frame');
  }
  const screen = createTerminalScreen(snapshot.info.cols, snapshot.info.rows);
  screen.feed(snapshot.screen);
  assert.deepEqual(screen.lines(), ['C:\\work>', '', '']);
  assert.deepEqual(screen.getCursor(), { col: 9, row: 0, visible: true });

  // First output frame: echo + result + prompt.
  const output = parseTerminalFrame({ type: 'output', sequence: 1, data: 'dir\r\nfile.txt\r\nC:\\work> ' });
  assert.notEqual(output, null);
  if (output === null || output.type !== 'output') {
    assert.fail('expected a valid output frame');
  }
  screen.feed(output.data);
  assert.deepEqual(screen.lines(), ['C:\\work> dir', 'file.txt', 'C:\\work>']);
  assert.deepEqual(screen.getCursor(), { col: 9, row: 2, visible: true });

  // A state frame from the Host can disable input without touching the grid.
  const state = parseTerminalFrame({
    type: 'state',
    info: { ...info, state: 'exited', exitCode: 0 },
    writable: false,
  });
  assert.notEqual(state, null);
  if (state === null || state.type !== 'state') {
    assert.fail('expected a valid state frame');
  }
  assert.equal(state.writable, false);
  assert.equal(state.info.state, 'exited');
  assert.deepEqual(screen.lines(), ['C:\\work> dir', 'file.txt', 'C:\\work>']);

  // A following output frame still appends after the state frame.
  screen.feed('\r\nbye');
  assert.deepEqual(screen.allLines(), ['C:\\work> dir', 'file.txt', 'C:\\work>', 'bye']);
});
