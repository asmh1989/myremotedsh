import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TERMINAL_COLOR_DEFAULT,
  TERMINAL_COLOR_RGB_FLAG,
  TERMINAL_DEFAULT_BACKGROUND,
  TERMINAL_DEFAULT_FOREGROUND,
  TERMINAL_DEFAULT_STYLE,
  applyTerminalSgr,
  createTerminalScreen,
  terminalColorHex,
  terminalResolvedColors,
} from '../../app/entry/src/main/ets/core/terminal/terminal-screen.ts';

test('SGR basic attributes: colours, bold/dim/italic, underline, inverse, strike and resets', () => {
  let style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '31');
  assert.equal(style.fg, 1);
  assert.equal(style.bg, TERMINAL_COLOR_DEFAULT);

  style = applyTerminalSgr(style, '1;2;3;4;7;9;44');
  assert.deepEqual(style, {
    fg: 1, bg: 4, bold: true, dim: true, italic: true, underline: true, inverse: true, strikethrough: true,
  });

  // 22-29 disable the corresponding attributes without touching colours.
  style = applyTerminalSgr(style, '22;23;24;27;29');
  assert.deepEqual(style, {
    fg: 1, bg: 4, bold: false, dim: false, italic: false, underline: false, inverse: false, strikethrough: false,
  });

  // 39/49 return to the terminal defaults; 21 still means underline here.
  style = applyTerminalSgr(style, '39;49;21');
  assert.equal(style.fg, TERMINAL_COLOR_DEFAULT);
  assert.equal(style.bg, TERMINAL_COLOR_DEFAULT);
  assert.equal(style.underline, true);

  // Basic and bright foreground/background ranges.
  style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '36;43');
  assert.equal(style.fg, 6);
  assert.equal(style.bg, 3);
  style = applyTerminalSgr(style, '96;104');
  assert.equal(style.fg, 14);
  assert.equal(style.bg, 12);

  // SGR 0, an empty body and empty semicolon fields all reset everything.
  const decorated = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '1;3;7;9;31;42');
  assert.deepEqual(applyTerminalSgr(decorated, '0'), TERMINAL_DEFAULT_STYLE);
  assert.deepEqual(applyTerminalSgr(decorated, ''), TERMINAL_DEFAULT_STYLE);
  assert.deepEqual(applyTerminalSgr(decorated, ';'), TERMINAL_DEFAULT_STYLE);
});

test('SGR 256-colour and truecolour in semicolon form', () => {
  let style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '38;5;196;48;5;21');
  assert.equal(style.fg, 196);
  assert.equal(style.bg, 21);

  style = applyTerminalSgr(style, '38;2;12;34;56;48;2;255;0;128');
  assert.equal(style.fg, TERMINAL_COLOR_RGB_FLAG | 0x0C2238);
  assert.equal(style.bg, TERMINAL_COLOR_RGB_FLAG | 0xFF0080);

  // Extended background does not disturb the foreground.
  style = applyTerminalSgr(style, '48;5;231');
  assert.equal(style.bg, 231);
  assert.equal(style.fg, TERMINAL_COLOR_RGB_FLAG | 0x0C2238);
});

test('SGR colon sub-parameters: 38:5:N, 38:2:R:G:B and 38:2::R:G:B', () => {
  let style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '38:5:46;48:5:235');
  assert.equal(style.fg, 46);
  assert.equal(style.bg, 235);

  // Five sub-parameters: no explicit colour space.
  style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '38:2:9:8:7');
  assert.equal(style.fg, TERMINAL_COLOR_RGB_FLAG | 0x090807);

  // Six sub-parameters with an empty colour-space field, as xterm emits it.
  style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '38:2::10:20:30;48:2:0:1:2:3');
  assert.equal(style.fg, TERMINAL_COLOR_RGB_FLAG | 0x0A141E);
  assert.equal(style.bg, TERMINAL_COLOR_RGB_FLAG | 0x010203);

  // Mixed with ordinary attributes and resets in one sequence.
  style = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '1;38:2::255:0:0;4;48:5:17;22;24');
  assert.equal(style.fg, TERMINAL_COLOR_RGB_FLAG | 0xFF0000);
  assert.equal(style.bg, 17);
  assert.equal(style.bold, false);
  assert.equal(style.underline, false);
});

test('malformed or unsupported SGR parameters are consumed without corrupting the style', () => {
  const base = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '1;32;44');
  // Out-of-range palette, missing truecolour channels and unknown modes keep
  // the previous colours and swallow the whole extended sequence.
  const badPalette = applyTerminalSgr(base, '38;5;999;48;5;-4');
  assert.equal(badPalette.fg, 2);
  assert.equal(badPalette.bg, 4);
  assert.equal(badPalette.bold, true);
  const truncated = applyTerminalSgr(base, '38;2;1;2');
  assert.equal(truncated.fg, 2);
  assert.equal(truncated.strikethrough, false);
  // Unknown / unsupported codes (blink, hidden, 58 underline colour, fonts).
  const ignored = applyTerminalSgr(base, '5;6;8;53;58;5;12;38:9:1;59;73;74');
  assert.deepEqual(ignored, base);
  // Non-numeric fields behave as empty parameters and never throw.
  assert.doesNotThrow(() => applyTerminalSgr(base, '31;abc;4:3;38:2:::'));
  assert.equal(applyTerminalSgr(base, '31;abc;39').fg, TERMINAL_COLOR_DEFAULT);
});

test('terminalColorHex resolves ANSI, bright, 256-colour cube, grayscale and truecolour', () => {
  assert.equal(terminalColorHex(TERMINAL_COLOR_DEFAULT, '#fallback'), '#fallback');
  assert.equal(terminalColorHex(-5, '#fallback'), '#fallback');
  assert.equal(terminalColorHex(Number.NaN, '#fallback'), '#fallback');
  assert.equal(terminalColorHex(1, '#fallback'), '#FF7B72');
  assert.equal(terminalColorHex(9, '#fallback'), '#FFA198');
  assert.equal(terminalColorHex(15, '#fallback'), '#F0F6FC');
  assert.equal(terminalColorHex(16, '#fallback'), '#000000');
  assert.equal(terminalColorHex(21, '#fallback'), '#0000FF');
  assert.equal(terminalColorHex(196, '#fallback'), '#FF0000');
  assert.equal(terminalColorHex(231, '#fallback'), '#FFFFFF');
  assert.equal(terminalColorHex(232, '#fallback'), '#080808');
  assert.equal(terminalColorHex(255, '#fallback'), '#EEEEEE');
  assert.equal(terminalColorHex(TERMINAL_COLOR_RGB_FLAG | 0x123456, '#fallback'), '#123456');
});

test('terminalResolvedColors handles default colours, bold brightening, inverse and dim', () => {
  assert.deepEqual(terminalResolvedColors(TERMINAL_DEFAULT_STYLE), {
    fg: TERMINAL_DEFAULT_FOREGROUND,
    bg: TERMINAL_DEFAULT_BACKGROUND,
  });

  // Bold ANSI foregrounds 0..7 use the bright palette entry; truecolour is not altered.
  const boldRed = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '1;31');
  assert.equal(terminalResolvedColors(boldRed).fg, '#FFA198');
  const boldRgb = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '1;38;2;1;2;3');
  assert.equal(terminalResolvedColors(boldRgb).fg, '#010203');

  // Inverse swaps the resolved foreground and background, including defaults.
  const inverse = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '7');
  assert.deepEqual(terminalResolvedColors(inverse), {
    fg: TERMINAL_DEFAULT_BACKGROUND,
    bg: TERMINAL_DEFAULT_FOREGROUND,
  });
  const inverseColored = applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '31;44;7');
  assert.deepEqual(terminalResolvedColors(inverseColored), { fg: '#58A6FF', bg: '#FF7B72' });

  // Dim blends the foreground toward the background: visibly darker than red,
  // but not equal to either extreme.
  const normal = terminalResolvedColors(applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '31'));
  const dim = terminalResolvedColors(applyTerminalSgr(TERMINAL_DEFAULT_STYLE, '2;31'));
  assert.notEqual(dim.fg, normal.fg);
  assert.notEqual(dim.fg, dim.bg);
  assert.equal(dim.bg, normal.bg);
});

test('styledLines splits coloured text into maximal same-style spans and keeps lines() intact', () => {
  const s = createTerminalScreen(30, 3);
  s.feed('\x1b[31mred\x1b[0m plain \x1b[1;32mbold\x1b[0m');
  assert.deepEqual(s.lines()[0], 'red plain bold');
  const line = s.styledLines()[0];
  assert.equal(line.text, 'red plain bold');
  assert.deepEqual(line.spans.map((span) => [span.text, span.style.fg, span.style.bold]), [
    ['red', 1, false],
    [' plain ', -1, false],
    ['bold', 2, true],
  ]);
  assert.deepEqual(s.styledLines()[1], { text: '', spans: [] });
  assert.deepEqual(s.allLines(), s.allStyledLines().map((row) => row.text));
});

test('styledLines preserves attributes: underline, inverse, italic, strikethrough and wide glyphs', () => {
  const s = createTerminalScreen(20, 2);
  s.feed('\x1b[3;4;7;9;35m中A\x1b[0m!');
  const line = s.styledLines()[0];
  assert.equal(line.text, '中A!');
  assert.equal(line.spans.length, 2);
  assert.equal(line.spans[0].text, '中A');
  assert.equal(line.spans[0].style.fg, 5);
  assert.equal(line.spans[0].style.italic, true);
  assert.equal(line.spans[0].style.underline, true);
  assert.equal(line.spans[0].style.inverse, true);
  assert.equal(line.spans[0].style.strikethrough, true);
  assert.equal(line.spans[1].text, '!');
  assert.equal(line.spans[1].style.fg, TERMINAL_COLOR_DEFAULT);
  assert.equal(s.cursor.col, 4);
});

test('scrollback keeps original colours; new output uses the current SGR state', () => {
  const s = createTerminalScreen(20, 2);
  s.feed('\x1b[31mfirst\x1b[0m\r\n');
  s.feed('\x1b[32;44msecond\x1b[0m\r\n');
  s.feed('third');
  assert.deepEqual(s.scrollbackLines(), ['first']);
  assert.equal(s.scrollbackCount(), 1);
  assert.deepEqual(s.lines().slice(0, 2), ['second', 'third']);

  const all = s.allStyledLines();
  assert.deepEqual(all.map((row) => row.text), s.allLines());
  assert.deepEqual(all[0].spans.map((span) => [span.text, span.style.fg]), [['first', 1]]);
  assert.deepEqual(all[1].spans.map((span) => [span.text, span.style.fg, span.style.bg]), [['second', 2, 4]]);
  assert.deepEqual(all[2].spans.map((span) => [span.text, span.style.fg]), [['third', -1]]);

  // Erasing the scrollback removes its styled projection as well.
  s.feed('\x1b[3J');
  assert.equal(s.scrollbackCount(), 0);
  assert.equal(s.allStyledLines().length, 2);
  assert.equal(s.allStyledLines()[0].text, 'second');
});

test('erase, overwrite, insert/delete and resize keep style cells aligned with characters', () => {
  // Overwrite one character of a coloured word with default style.
  const overwrite = createTerminalScreen(20, 2);
  overwrite.feed('\x1b[31mred\x1b[0m\x1b[1;2HX');
  assert.equal(overwrite.lines()[0], 'rXd');
  assert.deepEqual(overwrite.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [
    ['r', 1], ['X', -1], ['d', 1],
  ]);

  // Erase to end of line resets both text and style.
  overwrite.feed('\x1b[1;1H\x1b[K');
  assert.equal(overwrite.lines()[0], '');
  assert.deepEqual(overwrite.styledLines()[0].spans, []);

  // DCH/ICH move styles together with their characters and insert default blanks.
  const edited = createTerminalScreen(20, 2);
  edited.feed('A\x1b[31mBC\x1b[0mD');
  edited.feed('\x1b[1;2H\x1b[1P');
  assert.equal(edited.lines()[0], 'ACD');
  assert.deepEqual(edited.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [
    ['A', -1], ['C', 1], ['D', -1],
  ]);
  edited.feed('\x1b[1@');
  assert.equal(edited.lines()[0], 'A CD');
  assert.deepEqual(edited.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [
    ['A ', -1], ['C', 1], ['D', -1],
  ]);

  // Column shrink/expand trims or pads style cells like characters.
  const resized = createTerminalScreen(20, 2);
  resized.feed('\x1b[32mabcdef\x1b[0m');
  resized.resize(4, 2);
  assert.equal(resized.lines()[0], 'abcd');
  assert.deepEqual(resized.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [['abcd', 2]]);
  resized.resize(8, 2);
  assert.equal(resized.lines()[0], 'abcd');
  assert.deepEqual(resized.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [['abcd', 2]]);
});

test('attributes survive cursor save/restore and alternate-screen switching', () => {
  const s = createTerminalScreen(20, 3);
  s.feed('\x1b[31mred\x1b7\x1b[0m\x1b8X');
  // DECSC/DECRC save and restore the SGR state: X continues in red.
  assert.equal(s.lines()[0], 'redX');
  assert.deepEqual(s.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [['redX', 1]]);

  // Entering the alternate screen keeps the normal buffer's styled cells intact.
  s.feed('\x1b[?1049h\x1b[32mALT\x1b[0m');
  assert.deepEqual(s.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [['ALT', 2]]);
  s.feed('\x1b[?1049l');
  assert.equal(s.lines()[0], 'redX');
  assert.deepEqual(s.styledLines()[0].spans.map((span) => [span.text, span.style.fg]), [['redX', 1]]);
});
