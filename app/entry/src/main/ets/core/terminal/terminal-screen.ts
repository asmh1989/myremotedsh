/**
 * Pure TypeScript terminal screen emulator for the native HarmonyOS client.
 *
 * The Host streams an xterm serializer snapshot (`snapshot.screen`) and then
 * ordered `output.data` increments on the terminal attach stream (DSH 0.4.0-rc.4
 * `dsh-api-terminal-controller`). This module is a dependency-free VT-style
 * screen model built for that feed:
 *
 *   - keeps a `cols x rows` character grid for the normal and alternate
 *     buffers, plus a bounded scrollback history for the normal buffer;
 *   - understands CR/LF/BS/TAB, autowrap, CSI cursor movement and positioning
 *     (A/B/C/D/E/F/G/H/f/d/e/a/`), erase (J/K/X), insert/delete (P/@/L/M),
 *     scroll regions (r, S/T, ESC D/M/E), SGR attributes and colours (kept
 *     per cell and exposed as styled spans; see the SGR style model at the
 *     end of this file),
 *     DEC private modes (?7, ?25, ?1004, ?2004, ?47/?1047/?1049), OSC/DCS/APC
 *     string sequences (ignored) and charset designation (skipped);
 *   - keeps parser state across `feed` calls, so escape sequences and UTF-16
 *     surrogate pairs split between two Host output frames are handled;
 *   - treats East Asian wide characters as two cells and combining marks as
 *     zero-width; malformed input is ignored instead of throwing.
 *
 * It has no Node.js, DOM or ArkUI dependency, uses only erasable TypeScript
 * syntax (no `any`, no enums, no index signatures) and runs directly under
 * Node 24 (`node --test`) and ArkTS.
 *
 * Public API in brief (see the declarations below for details):
 *
 *   const screen = createTerminalScreen(cols, rows);
 *   screen.feed(frame.screen);          // opening xterm serialize snapshot
 *   screen.feed(frame.data);            // every later output increment
 *   const rows = screen.lines();        // visible rows, trailing blanks trimmed
 *   const all = screen.allLines();      // scrollback + visible rows
 *   const styled = screen.allStyledLines(); // same rows, split into styled spans
 *   const cursor = screen.cursor;       // { col, row, visible }, both 0-based
 *   screen.resize(cols, rows);
 *   screen.reset();
 */

/** Default column count used when a caller omits `cols`. */
export const TERMINAL_DEFAULT_COLS: number = 80;
/** Default row count used when a caller omits `rows`. */
export const TERMINAL_DEFAULT_ROWS: number = 24;
/** Default retained scrollback lines for the normal screen buffer. */
export const TERMINAL_DEFAULT_SCROLLBACK: number = 1000;

const TERMINAL_TAB_WIDTH: number = 8;
const TERMINAL_MAX_CSI_LENGTH: number = 4096;
const TERMINAL_MAX_PARAM_VALUE: number = 1000000;

/** Cursor position reported to the UI. `col` and `row` are both 0-based. */
export interface TerminalCursor {
  /** 0-based column within the active screen grid (last column at most). */
  readonly col: number;
  /** 0-based row within the active screen grid (last row at most). */
  readonly row: number;
  /** False after `CSI ? 25 l`, true by default. */
  readonly visible: boolean;
}

/** Screen size in cells; both values are at least 1. */
export interface TerminalSize {
  readonly cols: number;
  readonly rows: number;
}

/** Optional knobs for `createTerminalScreen`. */
export interface TerminalScreenOptions {
  /** Normal-buffer history lines kept beyond the visible grid. Default 1000. */
  readonly scrollback?: number;
}

/** One run of adjacent terminal cells that share the same SGR style. */
export interface TerminalStyleSpan {
  readonly text: string;
  readonly style: TerminalStyle;
}

/** One terminal row: plain text plus its styled spans (empty rows have none). */
export interface TerminalStyleLine {
  readonly text: string;
  readonly spans: TerminalStyleSpan[];
}

// Parser states. Numeric constants keep the module free of enums/classes for
// the scanner and are only ever compared inside this file.
const PARSE_GROUND: number = 0;
const PARSE_ESCAPE: number = 1;
const PARSE_CSI: number = 2;
const PARSE_OSC: number = 3;
const PARSE_OSC_ESC: number = 4;
const PARSE_STRING: number = 5;
const PARSE_STRING_ESC: number = 6;
const PARSE_CHARSET: number = 7;

function clampNumber(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function normalizeDimension(value: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  const floored: number = Math.floor(value);
  return floored < 1 ? 1 : floored;
}

function normalizeScrollback(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return TERMINAL_DEFAULT_SCROLLBACK;
  }
  const floored: number = Math.floor(value);
  return floored < 0 ? 0 : floored;
}

/**
 * Fullwidth / East Asian wide code points. Kept as explicit numeric ranges so
 * the same code runs on every JS engine without Unicode property escapes.
 */
function isWideCodePoint(codePoint: number): boolean {
  if (codePoint < 0x1100) {
    return false;
  }
  if (codePoint <= 0x115f) {
    return true;
  }
  if (codePoint === 0x2329 || codePoint === 0x232a) {
    return true;
  }
  if (codePoint >= 0x2e80 && codePoint <= 0x303e) {
    return true;
  }
  if (codePoint >= 0x3041 && codePoint <= 0xa4cf) {
    return true;
  }
  if (codePoint >= 0xac00 && codePoint <= 0xd7a3) {
    return true;
  }
  if (codePoint >= 0xf900 && codePoint <= 0xfaff) {
    return true;
  }
  if (codePoint >= 0xfe10 && codePoint <= 0xfe19) {
    return true;
  }
  if (codePoint >= 0xfe30 && codePoint <= 0xfe6f) {
    return true;
  }
  if (codePoint >= 0xff00 && codePoint <= 0xff60) {
    return true;
  }
  if (codePoint >= 0xffe0 && codePoint <= 0xffe6) {
    return true;
  }
  if (codePoint >= 0x1f300 && codePoint <= 0x1faff) {
    return true;
  }
  if (codePoint >= 0x20000 && codePoint <= 0x3fffd) {
    return true;
  }
  return false;
}

/**
 * Zero-width code points: combining marks, variation selectors, joiners and
 * bidi controls. They are appended to the preceding cell without advancing the
 * cursor.
 */
function isZeroWidthCodePoint(codePoint: number): boolean {
  if (codePoint < 0x0300) {
    return false;
  }
  if (codePoint <= 0x036f) {
    return true;
  }
  if (codePoint >= 0x0483 && codePoint <= 0x0489) {
    return true;
  }
  if (codePoint >= 0x0591 && codePoint <= 0x05bd) {
    return true;
  }
  if (codePoint === 0x05bf || codePoint === 0x05c1 || codePoint === 0x05c2
    || codePoint === 0x05c4 || codePoint === 0x05c5 || codePoint === 0x05c7) {
    return true;
  }
  if (codePoint >= 0x0610 && codePoint <= 0x061a) {
    return true;
  }
  if (codePoint >= 0x064b && codePoint <= 0x065f) {
    return true;
  }
  if (codePoint === 0x0670 || codePoint === 0x0711) {
    return true;
  }
  if (codePoint >= 0x06d6 && codePoint <= 0x06ed) {
    return true;
  }
  if (codePoint >= 0x0730 && codePoint <= 0x074a) {
    return true;
  }
  if (codePoint >= 0x07a6 && codePoint <= 0x07b0) {
    return true;
  }
  if (codePoint >= 0x07eb && codePoint <= 0x07f3) {
    return true;
  }
  if (codePoint >= 0x0816 && codePoint <= 0x082d) {
    return true;
  }
  if (codePoint >= 0x0859 && codePoint <= 0x085b) {
    return true;
  }
  if (codePoint >= 0x08d3 && codePoint <= 0x0903) {
    return true;
  }
  if (codePoint >= 0x093a && codePoint <= 0x094f) {
    return true;
  }
  if (codePoint >= 0x0951 && codePoint <= 0x0957) {
    return true;
  }
  if (codePoint >= 0x0962 && codePoint <= 0x0963) {
    return true;
  }
  if (codePoint >= 0x0981 && codePoint <= 0x0983) {
    return true;
  }
  if (codePoint === 0x09bc || codePoint === 0x09be || codePoint === 0x09bf
    || codePoint === 0x09c0 || codePoint === 0x09c1 || codePoint === 0x09c2
    || codePoint === 0x09c3 || codePoint === 0x09c4 || codePoint === 0x09cd
    || codePoint === 0x09d7 || codePoint === 0x09e2 || codePoint === 0x09e3
    || codePoint === 0x09fe) {
    return true;
  }
  if (codePoint >= 0x0a01 && codePoint <= 0x0a03) {
    return true;
  }
  if (codePoint >= 0x0a3c && codePoint <= 0x0a51) {
    return true;
  }
  if (codePoint === 0x0a70 || codePoint === 0x0a71 || codePoint === 0x0a75) {
    return true;
  }
  if (codePoint >= 0x0a81 && codePoint <= 0x0a83) {
    return true;
  }
  if (codePoint >= 0x0abc && codePoint <= 0x0acd) {
    return true;
  }
  if (codePoint === 0x0ae2 || codePoint === 0x0ae3) {
    return true;
  }
  if (codePoint >= 0x0b01 && codePoint <= 0x0b03) {
    return true;
  }
  if (codePoint >= 0x0b3c && codePoint <= 0x0b57) {
    return true;
  }
  if (codePoint === 0x0b62 || codePoint === 0x0b63 || codePoint === 0x0b82) {
    return true;
  }
  if (codePoint >= 0x0bbe && codePoint <= 0x0bcd) {
    return true;
  }
  if (codePoint === 0x0bd7) {
    return true;
  }
  if (codePoint >= 0x0c00 && codePoint <= 0x0c04) {
    return true;
  }
  if (codePoint >= 0x0c3e && codePoint <= 0x0c56) {
    return true;
  }
  if (codePoint === 0x0c62 || codePoint === 0x0c63) {
    return true;
  }
  if (codePoint >= 0x0c81 && codePoint <= 0x0c83) {
    return true;
  }
  if (codePoint >= 0x0cbc && codePoint <= 0x0ccd) {
    return true;
  }
  if (codePoint === 0x0ce2 || codePoint === 0x0ce3 || codePoint === 0x0d00
    || codePoint === 0x0d01) {
    return true;
  }
  if (codePoint >= 0x0d3b && codePoint <= 0x0d4d) {
    return true;
  }
  if (codePoint === 0x0d57 || codePoint === 0x0d62 || codePoint === 0x0d63) {
    return true;
  }
  if (codePoint >= 0x0d82 && codePoint <= 0x0d83) {
    return true;
  }
  if (codePoint === 0x0dca || (codePoint >= 0x0dcf && codePoint <= 0x0ddf)
    || codePoint === 0x0df2 || codePoint === 0x0df3) {
    return true;
  }
  if (codePoint === 0x0e31 || (codePoint >= 0x0e34 && codePoint <= 0x0e3a)
    || (codePoint >= 0x0e47 && codePoint <= 0x0e4e)) {
    return true;
  }
  if (codePoint === 0x0eb1 || (codePoint >= 0x0eb4 && codePoint <= 0x0ebc)
    || (codePoint >= 0x0ec8 && codePoint <= 0x0ecd)) {
    return true;
  }
  if (codePoint === 0x0f18 || codePoint === 0x0f19 || codePoint === 0x0f35
    || codePoint === 0x0f37 || codePoint === 0x0f39) {
    return true;
  }
  if (codePoint >= 0x0f71 && codePoint <= 0x0f84) {
    return true;
  }
  if (codePoint === 0x0f86 || codePoint === 0x0f87 || codePoint === 0x0f8d
    || (codePoint >= 0x0f8e && codePoint <= 0x0fbc) || codePoint === 0x0fc6) {
    return true;
  }
  if (codePoint >= 0x102d && codePoint <= 0x1030) {
    return true;
  }
  if (codePoint >= 0x1032 && codePoint <= 0x1037) {
    return true;
  }
  if (codePoint >= 0x1039 && codePoint <= 0x103a || codePoint === 0x103d
    || codePoint === 0x103e || codePoint === 0x1058 || codePoint === 0x1059
    || codePoint === 0x105e || codePoint === 0x105f || codePoint === 0x1060
    || codePoint === 0x1071 || codePoint === 0x1072 || codePoint === 0x1073
    || codePoint === 0x1074 || codePoint === 0x1082 || codePoint === 0x1085
    || codePoint === 0x1086 || codePoint === 0x108d || codePoint === 0x109d) {
    return true;
  }
  if (codePoint >= 0x135d && codePoint <= 0x135f) {
    return true;
  }
  if (codePoint >= 0x1712 && codePoint <= 0x1714) {
    return true;
  }
  if (codePoint >= 0x1732 && codePoint <= 0x1734) {
    return true;
  }
  if (codePoint === 0x1752 || codePoint === 0x1753 || codePoint === 0x1772
    || codePoint === 0x1773) {
    return true;
  }
  if (codePoint >= 0x17b4 && codePoint <= 0x17d3) {
    return true;
  }
  if (codePoint === 0x17dd || (codePoint >= 0x180b && codePoint <= 0x180d)
    || codePoint === 0x1885 || codePoint === 0x1886 || codePoint === 0x18a9) {
    return true;
  }
  if (codePoint >= 0x1920 && codePoint <= 0x192b) {
    return true;
  }
  if (codePoint >= 0x1930 && codePoint <= 0x193b) {
    return true;
  }
  if (codePoint >= 0x1a17 && codePoint <= 0x1a1b) {
    return true;
  }
  if (codePoint >= 0x1a55 && codePoint <= 0x1a7f) {
    return true;
  }
  if (codePoint >= 0x1ab0 && codePoint <= 0x1aff) {
    return true;
  }
  if (codePoint >= 0x1b00 && codePoint <= 0x1b04) {
    return true;
  }
  if (codePoint >= 0x1b34 && codePoint <= 0x1b44) {
    return true;
  }
  if (codePoint >= 0x1b6b && codePoint <= 0x1b73) {
    return true;
  }
  if (codePoint >= 0x1b80 && codePoint <= 0x1b82) {
    return true;
  }
  if (codePoint >= 0x1ba1 && codePoint <= 0x1bad) {
    return true;
  }
  if (codePoint >= 0x1be6 && codePoint <= 0x1bf3) {
    return true;
  }
  if (codePoint >= 0x1c24 && codePoint <= 0x1c37) {
    return true;
  }
  if (codePoint >= 0x1cd0 && codePoint <= 0x1cd2) {
    return true;
  }
  if (codePoint >= 0x1cd4 && codePoint <= 0x1ce8) {
    return true;
  }
  if (codePoint === 0x1ced || codePoint === 0x1cf4 || codePoint === 0x1cf7
    || codePoint === 0x1cf8 || codePoint === 0x1cf9) {
    return true;
  }
  if (codePoint >= 0x1dc0 && codePoint <= 0x1dff) {
    return true;
  }
  if (codePoint === 0x200b || codePoint === 0x200c || codePoint === 0x200d
    || codePoint === 0x200e || codePoint === 0x200f
    || (codePoint >= 0x202a && codePoint <= 0x202e)
    || (codePoint >= 0x2060 && codePoint <= 0x2064)
    || (codePoint >= 0x2066 && codePoint <= 0x206f)) {
    return true;
  }
  if (codePoint >= 0x20d0 && codePoint <= 0x20ff) {
    return true;
  }
  if (codePoint >= 0x2cef && codePoint <= 0x2cf1) {
    return true;
  }
  if (codePoint === 0x2d7f || (codePoint >= 0x2de0 && codePoint <= 0x2dff)
    || (codePoint >= 0x302a && codePoint <= 0x302f)
    || (codePoint >= 0x3099 && codePoint <= 0x309a)
    || (codePoint >= 0xa66f && codePoint <= 0xa672)
    || (codePoint >= 0xa674 && codePoint <= 0xa67d)
    || codePoint === 0xa69e || codePoint === 0xa69f || codePoint === 0xa6f0
    || codePoint === 0xa6f1 || codePoint === 0xa802 || codePoint === 0xa806
    || codePoint === 0xa80b || codePoint === 0xa825 || codePoint === 0xa826
    || codePoint === 0xa8c4 || (codePoint >= 0xa8e0 && codePoint <= 0xa8f1)
    || (codePoint >= 0xa926 && codePoint <= 0xa92d)
    || (codePoint >= 0xa947 && codePoint <= 0xa953)
    || (codePoint >= 0xa980 && codePoint <= 0xa983)
    || (codePoint >= 0xa9b3 && codePoint <= 0xa9c0)
    || codePoint === 0xa9e5 || (codePoint >= 0xaa29 && codePoint <= 0xaa36)
    || codePoint === 0xaa43 || codePoint === 0xaa4c || codePoint === 0xaa4d
    || (codePoint >= 0xaa7b && codePoint <= 0xaa7d)
    || codePoint === 0xaab0 || codePoint === 0xaab2 || codePoint === 0xaab3
    || codePoint === 0xaab4 || codePoint === 0xaab7 || codePoint === 0xaab8
    || codePoint === 0xaabe || codePoint === 0xaabf || codePoint === 0xaac1
    || (codePoint >= 0xaaeb && codePoint <= 0xaaef)
    || codePoint === 0xaaf5 || codePoint === 0xaaf6
    || (codePoint >= 0xabe3 && codePoint <= 0xabea)
    || codePoint === 0xabec || codePoint === 0xabed) {
    return true;
  }
  if (codePoint === 0xfb1e || (codePoint >= 0xfe00 && codePoint <= 0xfe0f)
    || (codePoint >= 0xfe20 && codePoint <= 0xfe2f) || codePoint === 0xfeff) {
    return true;
  }
  if (codePoint >= 0x10000 && codePoint <= 0x10ffff) {
    // Supplementary variation selectors and combining marks used by emoji.
    if (codePoint >= 0xe0100 && codePoint <= 0xe01ef) {
      return true;
    }
    if (codePoint >= 0x1d165 && codePoint <= 0x1d169) {
      return true;
    }
    if (codePoint >= 0x1d16d && codePoint <= 0x1d172) {
      return true;
    }
    if (codePoint >= 0x1d17b && codePoint <= 0x1d182) {
      return true;
    }
    if (codePoint >= 0x1d185 && codePoint <= 0x1d18b) {
      return true;
    }
    if (codePoint >= 0x1d1aa && codePoint <= 0x1d1ad) {
      return true;
    }
  }
  return false;
}

/**
 * Display width of plain text in terminal cells. Wide characters (CJK,
 * fullwidth forms, emoji) count 2 and combining marks count 0. Control
 * characters and escape sequences are not interpreted; callers pass visible
 * text such as `screen.lines()` rows.
 */
export function terminalTextWidth(text: string): number {
  if (typeof text !== 'string' || text.length === 0) {
    return 0;
  }
  let width: number = 0;
  let index: number = 0;
  while (index < text.length) {
    const unit: number = text.charCodeAt(index);
    let codePoint: number = unit;
    if (unit >= 0xd800 && unit <= 0xdbff && index + 1 < text.length) {
      const low: number = text.charCodeAt(index + 1);
      if (low >= 0xdc00 && low <= 0xdfff) {
        codePoint = (unit - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
        index += 2;
      } else {
        index += 1;
      }
    } else {
      index += 1;
    }
    if (codePoint < 0x20 || codePoint === 0x7f) {
      continue;
    }
    if (isZeroWidthCodePoint(codePoint)) {
      continue;
    }
    width += isWideCodePoint(codePoint) ? 2 : 1;
  }
  return width;
}

/** Parse a CSI parameter string ("4;20", "?25", "38:2::1:2:3") into numbers. */
function parseCsiParams(body: string): number[] {
  const out: number[] = [];
  if (body.length === 0) {
    return out;
  }
  const parts: string[] = body.split(';');
  for (let index = 0; index < parts.length; index++) {
    const part: string = parts[index];
    const colon: number = part.indexOf(':');
    const head: string = colon >= 0 ? part.substring(0, colon) : part;
    if (head.length === 0) {
      out.push(-1);
      continue;
    }
    let value: number = 0;
    let valid: boolean = true;
    for (let digit = 0; digit < head.length; digit++) {
      const code: number = head.charCodeAt(digit);
      if (code < 0x30 || code > 0x39) {
        valid = false;
        break;
      }
      value = value * 10 + (code - 0x30);
      if (value > TERMINAL_MAX_PARAM_VALUE) {
        value = TERMINAL_MAX_PARAM_VALUE;
      }
    }
    out.push(valid ? value : -1);
  }
  return out;
}

function csiParam(params: number[], index: number, fallback: number): number {
  if (index < 0 || index >= params.length) {
    return fallback;
  }
  const value: number = params[index];
  return value < 0 ? fallback : value;
}

function csiCount(params: number[], index: number, fallback: number): number {
  const value: number = csiParam(params, index, fallback);
  return value < 1 ? fallback : value;
}

/**
 * A pure VT-style terminal screen model. Own one instance per attached
 * terminal tab; feed the opening snapshot first, then every output increment.
 */
export class TerminalScreen {
  /** Current screen width in cells (at least 1). Read-only for callers. */
  cols: number = TERMINAL_DEFAULT_COLS;
  /** Current screen height in cells (at least 1). Read-only for callers. */
  rows: number = TERMINAL_DEFAULT_ROWS;
  /**
   * Latest cursor snapshot, refreshed after every `feed`, `resize` and
   * `reset`. `col` and `row` are 0-based within the active screen grid.
   */
  cursor: TerminalCursor = { col: 0, row: 0, visible: true };
  /**
   * Monotonic local revision counter, incremented after every `feed`,
   * `resize` and `reset` so the UI can cheaply skip unchanged renders.
   */
  revision: number = 0;

  /** Character and width matrices for the normal buffer. */
  private normalChars: string[][] = [];
  private normalWidths: number[][] = [];
  /** SGR style per cell for the normal buffer (parallel to the character grid). */
  private normalStyles: TerminalStyle[][] = [];
  /** Character and width matrices for the alternate buffer (?1049/?1047/?47). */
  private altChars: string[][] = [];
  private altWidths: number[][] = [];
  /** SGR style per cell for the alternate buffer. */
  private altStyles: TerminalStyle[][] = [];
  private alternate: boolean = false;

  private cursorRow: number = 0;
  private cursorCol: number = 0;
  private cursorVisible: boolean = true;
  /** xterm-style deferred wrap: the next printable character wraps first. */
  private wrapPending: boolean = false;
  private autowrap: boolean = true;
  private originMode: boolean = false;
  private bracketedPaste: boolean = false;
  private applicationCursorKeys: boolean = false;
  private focusReporting: boolean = false;

  /** DECSTBM scroll region, both 0-based and inclusive. */
  private scrollTop: number = 0;
  private scrollBottom: number = 0;

  /** Saved cursor for DECSC/DECRC, CSI s/u and the alternate screen. */
  private savedRow: number = 0;
  private savedCol: number = 0;
  private savedWrapPending: boolean = false;
  private savedStyle: TerminalStyle = TERMINAL_DEFAULT_STYLE;

  /** SGR state applied to subsequent printable characters. */
  private currentStyle: TerminalStyle = TERMINAL_DEFAULT_STYLE;

  /** Completed normal-buffer lines that scrolled above the visible grid. */
  private scrollback: string[] = [];
  /** Styled projection of `scrollback`, index-aligned with it. */
  private scrollbackStyled: TerminalStyleLine[] = [];
  private readonly scrollbackLimit: number = TERMINAL_DEFAULT_SCROLLBACK;

  /** Tab stops by column; true marks a stop. Rebuilt on resize/reset. */
  private tabStops: boolean[] = [];

  /** Incremental escape-sequence parser state. */
  private parseState: number = PARSE_GROUND;
  private csiBuffer: string = '';
  private csiOverflow: boolean = false;
  private pendingSurrogate: string = '';
  private lastPrinted: string = '';
  private lastPrintedWidth: number = 1;

  constructor(
    cols: number = TERMINAL_DEFAULT_COLS,
    rows: number = TERMINAL_DEFAULT_ROWS,
    options?: TerminalScreenOptions,
  ) {
    this.cols = normalizeDimension(cols, TERMINAL_DEFAULT_COLS);
    this.rows = normalizeDimension(rows, TERMINAL_DEFAULT_ROWS);
    this.scrollbackLimit = normalizeScrollback(
      options !== undefined && options !== null ? options.scrollback : undefined,
    );
    this.revision = 0;
    this.cursor = { col: 0, row: 0, visible: true };
    this.normalChars = [];
    this.normalWidths = [];
    this.normalStyles = [];
    this.altChars = [];
    this.altWidths = [];
    this.altStyles = [];
    this.initializeBuffers();
    this.resetState();
  }

  // ---------------------------------------------------------------------------
  // Public operations
  // ---------------------------------------------------------------------------

  /**
   * Consume one chunk of terminal output: an xterm serialize snapshot, a
   * single `output.data` increment, or any concatenation of them. Partial
   * escape sequences and split UTF-16 surrogate pairs are retained until the
   * next chunk. Empty or non-string input is ignored.
   */
  feed(data: string): void {
    if (typeof data !== 'string' || data.length === 0) {
      return;
    }
    let input: string = data;
    if (this.pendingSurrogate.length > 0) {
      input = this.pendingSurrogate + input;
      this.pendingSurrogate = '';
    }
    let index: number = 0;
    while (index < input.length) {
      const unit: number = input.charCodeAt(index);
      if (this.parseState !== PARSE_GROUND) {
        this.consumeStateUnit(unit, input.charAt(index));
        index += 1;
        continue;
      }
      if (unit === 0x1b) {
        this.parseState = PARSE_ESCAPE;
        index += 1;
        continue;
      }
      if (unit < 0x20) {
        this.handleControl(unit);
        index += 1;
        continue;
      }
      if (unit === 0x7f || (unit >= 0x80 && unit <= 0x9f)) {
        index += 1;
        continue;
      }
      let codePoint: number = unit;
      let text: string = input.charAt(index);
      let step: number = 1;
      if (unit >= 0xd800 && unit <= 0xdbff) {
        if (index + 1 >= input.length) {
          // Hold a trailing high surrogate for the next feed call.
          this.pendingSurrogate = text;
          index += 1;
          continue;
        }
        const low: number = input.charCodeAt(index + 1);
        if (low >= 0xdc00 && low <= 0xdfff) {
          codePoint = (unit - 0xd800) * 0x400 + (low - 0xdc00) + 0x10000;
          text = input.substring(index, index + 2);
          step = 2;
        }
      }
      if (isZeroWidthCodePoint(codePoint)) {
        this.appendCombining(text);
      } else {
        this.writePrintable(text, isWideCodePoint(codePoint) ? 2 : 1);
      }
      index += step;
    }
    this.syncCursor();
    this.revision += 1;
  }

  /** Alias for `feed`, kept for callers that think in stream terms. */
  write(data: string): void {
    this.feed(data);
  }

  /**
   * Visible screen rows, top to bottom: exactly `rows` strings, with trailing
   * blank cells trimmed. Wide characters count as one string entry and three
   * cells are represented faithfully (a CJK character occupies two columns).
   */
  lines(): string[] {
    return this.visibleRowTexts(false);
  }

  /**
   * Visible screen rows padded to `cols` terminal cells, for monospace layout
   * that wants every row to have equal display width. A wide character adds
   * one string entry but two columns.
   */
  paddedLines(): string[] {
    return this.visibleRowTexts(true);
  }

  /**
   * All retained rows for a scrollable transcript: normally the trimmed
   * scrollback history followed by the visible rows. The alternate screen
   * never contributes to scrollback, but its visible rows are returned.
   */
  allLines(): string[] {
    const out: string[] = [];
    for (let index = 0; index < this.scrollback.length; index++) {
      out.push(this.scrollback[index]);
    }
    const visible: string[] = this.lines();
    for (let index = 0; index < visible.length; index++) {
      out.push(visible[index]);
    }
    return out;
  }

  /**
   * Visible rows split into runs of cells with the same SGR style. `text` of
   * every row equals the corresponding `lines()` entry, so existing plain-text
   * callers and tests keep working while a UI can paint spans individually.
   */
  styledLines(): TerminalStyleLine[] {
    const out: TerminalStyleLine[] = [];
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    for (let row = 0; row < this.rows; row++) {
      out.push(this.rowStyleLine(chars[row], widths[row], styles[row]));
    }
    return out;
  }

  /**
   * Styled equivalent of `allLines()`: retained normal-buffer scrollback rows
   * (with their original colours) followed by the visible rows.
   */
  allStyledLines(): TerminalStyleLine[] {
    const out: TerminalStyleLine[] = [];
    for (let index = 0; index < this.scrollbackStyled.length; index++) {
      out.push(this.scrollbackStyled[index]);
    }
    const visible: TerminalStyleLine[] = this.styledLines();
    for (let index = 0; index < visible.length; index++) {
      out.push(visible[index]);
    }
    return out;
  }

  /** Fresh copy of the normal-buffer scrollback rows, oldest first. */
  scrollbackLines(): string[] {
    const out: string[] = [];
    for (let index = 0; index < this.scrollback.length; index++) {
      out.push(this.scrollback[index]);
    }
    return out;
  }

  /** Number of retained scrollback rows. */
  scrollbackCount(): number {
    return this.scrollback.length;
  }

  /**
   * Plain-text rendering of the visible screen: `lines().join('\n')`. This is
   * the terminal screenshot as text, not the full scrollback transcript; use
   * `transcriptText()` or `allLines()` to include history.
   */
  snapshotText(): string {
    return this.lines().join('\n');
  }

  /** Plain-text rendering of `allLines()` (scrollback + visible rows). */
  transcriptText(): string {
    return this.allLines().join('\n');
  }

  /** Fresh cursor snapshot; same values as the `cursor` field. */
  getCursor(): TerminalCursor {
    return { col: this.cursorCol, row: this.cursorRow, visible: this.cursorVisible };
  }

  /** Alias for `getCursor()`. */
  cursorInfo(): TerminalCursor {
    return this.getCursor();
  }

  /** Whether the alternate screen buffer is currently displayed. */
  isAlternateScreen(): boolean {
    return this.alternate;
  }

  /** Whether DECAWM autowrap mode is enabled (true by default). */
  isAutoWrap(): boolean {
    return this.autowrap;
  }

  /** Whether the cursor is shown (CSI ?25h/l). */
  isCursorVisible(): boolean {
    return this.cursorVisible;
  }

  /** Whether bracketed paste mode was requested (CSI ?2004h/l). */
  isBracketedPaste(): boolean {
    return this.bracketedPaste;
  }

  /**
   * Resize the screen grid. The terminal Host accepts cols >= 2 and rows >= 1;
   * this model clamps both to at least 1 so it can also back previews.
   *
   * - Narrowing truncates rows and clears any wide character cut at the right
   *   edge; widening pads rows with blanks (no reflow of previously wrapped
   *   logical lines).
   * - Shorter heights scroll rows off the top into scrollback while needed to
   *   keep the cursor visible; extra rows at the bottom are otherwise dropped.
   *   Growing appends blank rows at the bottom.
   * - The scroll region and tab stops reset to full-screen defaults.
   */
  resize(cols: number, rows: number): void {
    const nextCols: number = normalizeDimension(cols, this.cols);
    const nextRows: number = normalizeDimension(rows, this.rows);
    if (nextCols === this.cols && nextRows === this.rows) {
      return;
    }
    const oldCols: number = this.cols;
    const oldRows: number = this.rows;
    // Adopt the new width/height before touching the buffers: row blanks,
    // trimming and wide-character repair all read `this.cols`/`this.rows`.
    this.cols = nextCols;
    this.rows = nextRows;
    if (nextCols !== oldCols) {
      this.resizeBufferColumns(this.normalChars, this.normalWidths, this.normalStyles, oldCols, nextCols);
      this.resizeBufferColumns(this.altChars, this.altWidths, this.altStyles, oldCols, nextCols);
    }
    if (nextRows !== oldRows) {
      this.resizeBufferRows(this.normalChars, this.normalWidths, this.normalStyles, oldRows, nextRows,
        !this.alternate);
      this.resizeBufferRows(this.altChars, this.altWidths, this.altStyles, oldRows, nextRows,
        this.alternate);
    }
    this.cursorCol = clampNumber(this.cursorCol, 0, this.cols - 1);
    this.cursorRow = clampNumber(this.cursorRow, 0, this.rows - 1);
    this.savedCol = clampNumber(this.savedCol, 0, this.cols - 1);
    this.savedRow = clampNumber(this.savedRow, 0, this.rows - 1);
    this.wrapPending = false;
    this.scrollTop = 0;
    this.scrollBottom = this.rows - 1;
    this.resetTabStops();
    this.syncCursor();
    this.revision += 1;
  }

  /**
   * Full terminal reset (RIS / ESC c): clears both buffers and scrollback,
   * homes the cursor, restores default modes and drops any partial sequence.
   * The current `cols`/`rows` grid size is kept.
   */
  reset(): void {
    this.initializeBuffers();
    this.resetState();
    this.syncCursor();
    this.revision += 1;
  }

  // ---------------------------------------------------------------------------
  // Initialization and public-field synchronization
  // ---------------------------------------------------------------------------

  private initializeBuffers(): void {
    this.normalChars = [];
    this.normalWidths = [];
    this.normalStyles = [];
    this.altChars = [];
    this.altWidths = [];
    this.altStyles = [];
    for (let row = 0; row < this.rows; row++) {
      this.normalChars.push(this.blankChars());
      this.normalWidths.push(this.blankWidths());
      this.normalStyles.push(this.blankStyles());
      this.altChars.push(this.blankChars());
      this.altWidths.push(this.blankWidths());
      this.altStyles.push(this.blankStyles());
    }
  }

  private resetState(): void {
    this.alternate = false;
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.cursorVisible = true;
    this.wrapPending = false;
    this.autowrap = true;
    this.originMode = false;
    this.bracketedPaste = false;
    this.applicationCursorKeys = false;
    this.focusReporting = false;
    this.scrollTop = 0;
    this.scrollBottom = this.rows - 1;
    this.savedRow = 0;
    this.savedCol = 0;
    this.savedWrapPending = false;
    this.savedStyle = TERMINAL_DEFAULT_STYLE;
    this.currentStyle = TERMINAL_DEFAULT_STYLE;
    this.scrollback = [];
    this.scrollbackStyled = [];
    this.parseState = PARSE_GROUND;
    this.csiBuffer = '';
    this.csiOverflow = false;
    this.pendingSurrogate = '';
    this.lastPrinted = '';
    this.lastPrintedWidth = 1;
    this.resetTabStops();
  }

  private syncCursor(): void {
    this.cursor = { col: this.cursorCol, row: this.cursorRow, visible: this.cursorVisible };
  }

  private blankChars(): string[] {
    const row: string[] = [];
    for (let col = 0; col < this.cols; col++) {
      row.push(' ');
    }
    return row;
  }

  private blankWidths(): number[] {
    const row: number[] = [];
    for (let col = 0; col < this.cols; col++) {
      row.push(1);
    }
    return row;
  }

  private blankStyles(): TerminalStyle[] {
    const row: TerminalStyle[] = [];
    for (let col = 0; col < this.cols; col++) {
      row.push(TERMINAL_DEFAULT_STYLE);
    }
    return row;
  }

  private resetTabStops(): void {
    this.tabStops = [];
    for (let col = 0; col < this.cols; col++) {
      this.tabStops.push(col > 0 && col % TERMINAL_TAB_WIDTH === 0);
    }
  }

  private activeChars(): string[][] {
    return this.alternate ? this.altChars : this.normalChars;
  }

  private activeWidths(): number[][] {
    return this.alternate ? this.altWidths : this.normalWidths;
  }

  private activeStyles(): TerminalStyle[][] {
    return this.alternate ? this.altStyles : this.normalStyles;
  }

  private saveCursor(): void {
    this.savedRow = this.cursorRow;
    this.savedCol = this.cursorCol;
    this.savedWrapPending = this.wrapPending;
    this.savedStyle = this.currentStyle;
  }

  private restoreCursor(): void {
    this.cursorRow = clampNumber(this.savedRow, 0, this.rows - 1);
    this.cursorCol = clampNumber(this.savedCol, 0, this.cols - 1);
    this.wrapPending = this.savedWrapPending && this.cursorCol === this.cols - 1;
    this.currentStyle = this.savedStyle;
  }

  // ---------------------------------------------------------------------------
  // Input scanner: controls, escape sequences and their execution
  // ---------------------------------------------------------------------------

  private handleControl(unit: number): void {
    if (unit === 0x0d) {
      // CR: column 0, keep the row.
      this.cursorCol = 0;
      this.wrapPending = false;
      return;
    }
    if (unit === 0x0a || unit === 0x0b || unit === 0x0c) {
      // LF / VT / FF: index down, keep the column.
      this.wrapPending = false;
      this.lineFeed();
      return;
    }
    if (unit === 0x08) {
      // BS: move left one cell (clearing a pending wrap first).
      this.wrapPending = false;
      if (this.cursorCol > 0) {
        this.cursorCol -= 1;
      }
      return;
    }
    if (unit === 0x09) {
      // HT: next tab stop, clamped to the right margin.
      this.wrapPending = false;
      this.cursorCol = this.nextTabStop();
      return;
    }
    // NUL, BEL, SO/SI charset shifts and the remaining C0 controls are ignored.
  }

  private nextTabStop(): number {
    for (let col = this.cursorCol + 1; col < this.cols; col++) {
      if (this.tabStops[col]) {
        return col;
      }
    }
    return this.cols - 1;
  }

  private previousTabStop(): number {
    for (let col = this.cursorCol - 1; col >= 0; col--) {
      if (this.tabStops[col]) {
        return col;
      }
    }
    return 0;
  }

  private consumeStateUnit(unit: number, ch: string): void {
    if (this.parseState === PARSE_ESCAPE) {
      this.handleEscape(ch);
      return;
    }
    if (this.parseState === PARSE_CSI) {
      if (unit >= 0x40 && unit <= 0x7e) {
        const final: string = ch;
        const buffered: string = this.csiBuffer;
        const overflow: boolean = this.csiOverflow;
        this.parseState = PARSE_GROUND;
        this.csiBuffer = '';
        this.csiOverflow = false;
        if (!overflow) {
          this.handleCsi(final, buffered);
        }
      } else if (this.csiBuffer.length < TERMINAL_MAX_CSI_LENGTH) {
        this.csiBuffer += ch;
      } else {
        this.csiOverflow = true;
      }
      return;
    }
    if (this.parseState === PARSE_OSC) {
      if (unit === 0x07 || unit === 0x9c) {
        this.parseState = PARSE_GROUND;
      } else if (unit === 0x1b) {
        this.parseState = PARSE_OSC_ESC;
      }
      return;
    }
    if (this.parseState === PARSE_OSC_ESC) {
      if (ch === '\\') {
        this.parseState = PARSE_GROUND;
      } else if (unit === 0x1b) {
        this.parseState = PARSE_OSC_ESC;
      } else {
        this.parseState = PARSE_OSC;
      }
      return;
    }
    if (this.parseState === PARSE_STRING) {
      if (unit === 0x07 || unit === 0x9c) {
        this.parseState = PARSE_GROUND;
      } else if (unit === 0x1b) {
        this.parseState = PARSE_STRING_ESC;
      }
      return;
    }
    if (this.parseState === PARSE_STRING_ESC) {
      if (ch === '\\') {
        this.parseState = PARSE_GROUND;
      } else if (unit === 0x1b) {
        this.parseState = PARSE_STRING_ESC;
      } else {
        this.parseState = PARSE_STRING;
      }
      return;
    }
    if (this.parseState === PARSE_CHARSET) {
      // One designator/suffix character after ESC ( ) * + - . / # % SP.
      this.parseState = PARSE_GROUND;
      return;
    }
    this.parseState = PARSE_GROUND;
  }

  private handleEscape(ch: string): void {
    switch (ch) {
      case '[':
        this.parseState = PARSE_CSI;
        this.csiBuffer = '';
        this.csiOverflow = false;
        return;
      case ']':
        this.parseState = PARSE_OSC;
        return;
      case 'P':
      case '_':
      case '^':
      case 'X':
        // DCS / APC / PM / SOS: ignore the payload until ST or BEL.
        this.parseState = PARSE_STRING;
        return;
      case '(':
      case ')':
      case '*':
      case '+':
      case '-':
      case '.':
      case '/':
      case '#':
      case '%':
      case ' ':
        this.parseState = PARSE_CHARSET;
        return;
      case '7':
        this.saveCursor();
        break;
      case '8':
        this.restoreCursor();
        break;
      case 'D':
        this.wrapPending = false;
        this.lineFeed();
        break;
      case 'E':
        this.wrapPending = false;
        this.cursorCol = 0;
        this.lineFeed();
        break;
      case 'M':
        this.wrapPending = false;
        this.reverseIndex();
        break;
      case 'H':
        if (this.cursorCol < this.cols) {
          this.tabStops[this.cursorCol] = true;
        }
        break;
      case 'c':
        this.reset();
        return;
      default:
        // Keypad modes, ST and unknown two-byte escapes are ignored.
        break;
    }
    this.parseState = PARSE_GROUND;
  }

  private handleCsi(final: string, raw: string): void {
    let prefix: string = '';
    let body: string = '';
    for (let index = 0; index < raw.length; index++) {
      const code: number = raw.charCodeAt(index);
      if (code >= 0x20 && code <= 0x2f) {
        // Intermediate bytes (' ', '!', '"', '$', ...) are ignored.
        continue;
      }
      if (code >= 0x30 && code <= 0x3f) {
        const ch: string = raw.charAt(index);
        if (prefix.length === 0 && body.length === 0
          && (ch === '?' || ch === '>' || ch === '<' || ch === '=')) {
          prefix = ch;
          continue;
        }
        body += ch;
      }
    }
    const params: number[] = parseCsiParams(body);
    if (prefix === '?') {
      if (final === 'h' || final === 'l') {
        this.handleDecPrivateMode(final === 'h', params);
      }
      return;
    }
    if (prefix !== '') {
      // '>' DA2 / XTVERSION, '<' / '=' private extensions: ignore safely.
      return;
    }
    this.handleStandardCsi(final, params, body);
  }

  private handleStandardCsi(final: string, params: number[], raw: string): void {
    switch (final) {
      case 'A': {
        const count: number = csiCount(params, 0, 1);
        const inside: boolean = this.cursorRow >= this.scrollTop && this.cursorRow <= this.scrollBottom;
        const minimum: number = inside ? this.scrollTop : 0;
        this.cursorRow = clampNumber(this.cursorRow - count, minimum, this.rows - 1);
        this.wrapPending = false;
        break;
      }
      case 'B':
      case 'e': {
        const count: number = csiCount(params, 0, 1);
        const inside: boolean = this.cursorRow >= this.scrollTop && this.cursorRow <= this.scrollBottom;
        const maximum: number = inside ? this.scrollBottom : this.rows - 1;
        this.cursorRow = clampNumber(this.cursorRow + count, 0, maximum);
        this.wrapPending = false;
        break;
      }
      case 'C':
      case 'a': {
        const count: number = csiCount(params, 0, 1);
        this.cursorCol = clampNumber(this.cursorCol + count, 0, this.cols - 1);
        this.wrapPending = false;
        break;
      }
      case 'D': {
        const count: number = csiCount(params, 0, 1);
        this.cursorCol = clampNumber(this.cursorCol - count, 0, this.cols - 1);
        this.wrapPending = false;
        break;
      }
      case 'E': {
        const count: number = csiCount(params, 0, 1);
        const inside: boolean = this.cursorRow >= this.scrollTop && this.cursorRow <= this.scrollBottom;
        const maximum: number = inside ? this.scrollBottom : this.rows - 1;
        this.cursorRow = clampNumber(this.cursorRow + count, 0, maximum);
        this.cursorCol = 0;
        this.wrapPending = false;
        break;
      }
      case 'F': {
        const count: number = csiCount(params, 0, 1);
        const inside: boolean = this.cursorRow >= this.scrollTop && this.cursorRow <= this.scrollBottom;
        const minimum: number = inside ? this.scrollTop : 0;
        this.cursorRow = clampNumber(this.cursorRow - count, minimum, this.rows - 1);
        this.cursorCol = 0;
        this.wrapPending = false;
        break;
      }
      case 'G':
      case '`': {
        const target: number = csiCount(params, 0, 1);
        this.cursorCol = clampNumber(target - 1, 0, this.cols - 1);
        this.wrapPending = false;
        break;
      }
      case 'H':
      case 'f': {
        const rowStart: number = csiCount(params, 0, 1);
        const colStart: number = csiCount(params, 1, 1);
        let targetRow: number = rowStart - 1;
        let targetCol: number = colStart - 1;
        if (this.originMode) {
          targetRow = clampNumber(this.scrollTop + targetRow, this.scrollTop, this.scrollBottom);
        } else {
          targetRow = clampNumber(targetRow, 0, this.rows - 1);
        }
        targetCol = clampNumber(targetCol, 0, this.cols - 1);
        this.cursorRow = targetRow;
        this.cursorCol = targetCol;
        this.wrapPending = false;
        break;
      }
      case 'd': {
        const rowStart: number = csiCount(params, 0, 1);
        let targetRow: number = rowStart - 1;
        if (this.originMode) {
          targetRow = clampNumber(this.scrollTop + targetRow, this.scrollTop, this.scrollBottom);
        } else {
          targetRow = clampNumber(targetRow, 0, this.rows - 1);
        }
        this.cursorRow = targetRow;
        this.wrapPending = false;
        break;
      }
      case 'I': {
        const count: number = csiCount(params, 0, 1);
        for (let step = 0; step < count; step++) {
          this.cursorCol = this.nextTabStop();
        }
        this.wrapPending = false;
        break;
      }
      case 'Z': {
        const count: number = csiCount(params, 0, 1);
        for (let step = 0; step < count; step++) {
          this.cursorCol = this.previousTabStop();
        }
        this.wrapPending = false;
        break;
      }
      case 'J':
        this.eraseDisplay(csiParam(params, 0, 0));
        break;
      case 'K':
        this.eraseLine(csiParam(params, 0, 0));
        break;
      case 'X': {
        const count: number = csiCount(params, 0, 1);
        this.eraseCells(this.cursorRow, this.cursorCol, count);
        this.wrapPending = false;
        break;
      }
      case 'P': {
        const count: number = csiCount(params, 0, 1);
        this.deleteChars(count);
        this.wrapPending = false;
        break;
      }
      case '@': {
        const count: number = csiCount(params, 0, 1);
        this.insertChars(count);
        this.wrapPending = false;
        break;
      }
      case 'L': {
        const count: number = csiCount(params, 0, 1);
        if (this.cursorRow >= this.scrollTop && this.cursorRow <= this.scrollBottom) {
          this.insertLines(count);
        }
        this.wrapPending = false;
        break;
      }
      case 'M': {
        const count: number = csiCount(params, 0, 1);
        if (this.cursorRow >= this.scrollTop && this.cursorRow <= this.scrollBottom) {
          this.deleteLines(count);
        }
        this.wrapPending = false;
        break;
      }
      case 'S': {
        const count: number = csiCount(params, 0, 1);
        this.scrollUpRegion(count);
        break;
      }
      case 'T': {
        const count: number = csiCount(params, 0, 1);
        this.scrollDownRegion(count);
        break;
      }
      case 'r': {
        const top: number = csiParam(params, 0, 1);
        const bottom: number = csiParam(params, 1, this.rows);
        const resolvedTop: number = top < 1 ? 1 : top;
        const resolvedBottom: number = bottom < 1 ? this.rows : bottom;
        if (resolvedTop < resolvedBottom && resolvedBottom <= this.rows) {
          this.scrollTop = resolvedTop - 1;
          this.scrollBottom = resolvedBottom - 1;
        }
        this.cursorRow = this.originMode ? this.scrollTop : 0;
        this.cursorCol = 0;
        this.wrapPending = false;
        break;
      }
      case 's':
        this.saveCursor();
        break;
      case 'u':
        this.restoreCursor();
        break;
      case 'g': {
        const mode: number = csiParam(params, 0, 0);
        if (mode === 0) {
          if (this.cursorCol < this.cols) {
            this.tabStops[this.cursorCol] = false;
          }
        } else if (mode === 3) {
          this.tabStops = [];
          for (let col = 0; col < this.cols; col++) {
            this.tabStops.push(false);
          }
        }
        break;
      }
      case 'h':
        this.handleAnsiMode(true, params);
        break;
      case 'l':
        this.handleAnsiMode(false, params);
        break;
      case 'm':
        // SGR attributes are kept per cell; `raw` (not the flattened params)
        // is needed so colon sub-parameters such as 38:2::R:G:B survive.
        this.currentStyle = applyTerminalSgr(this.currentStyle, raw);
        break;
      case 'b': {
        // REP: repeat the last printable character.
        const count: number = csiCount(params, 0, 1);
        if (this.lastPrinted.length > 0) {
          for (let step = 0; step < count; step++) {
            this.writePrintable(this.lastPrinted, this.lastPrintedWidth);
          }
        }
        break;
      }
      default:
        // DSR/DA/window ops/DECSCUSR and other queries are ignored: this
        // screen is output-only and never writes terminal-protocol replies.
        break;
    }
  }

  private handleAnsiMode(enable: boolean, params: number[]): void {
    for (let index = 0; index < params.length; index++) {
      const mode: number = params[index];
      if (mode === 4) {
        // IRM insert mode is not modelled; treated as a no-op.
      } else if (mode === 20) {
        // LNM newline mode: LF still indexes only; CR is explicit in output.
      }
    }
    if (!enable) {
      return;
    }
  }

  private handleDecPrivateMode(enable: boolean, params: number[]): void {
    for (let index = 0; index < params.length; index++) {
      const mode: number = params[index];
      if (mode === 7) {
        this.autowrap = enable;
        if (!enable) {
          this.wrapPending = false;
        }
      } else if (mode === 25) {
        this.cursorVisible = enable;
      } else if (mode === 1) {
        this.applicationCursorKeys = enable;
      } else if (mode === 6) {
        this.originMode = enable;
        this.cursorRow = enable ? this.scrollTop : 0;
        this.cursorCol = 0;
        this.wrapPending = false;
      } else if (mode === 1004) {
        this.focusReporting = enable;
      } else if (mode === 2004) {
        this.bracketedPaste = enable;
      } else if (mode === 1049) {
        if (enable) {
          this.enterAltScreen(true);
        } else {
          this.exitAltScreen();
        }
      } else if (mode === 1047) {
        if (enable) {
          this.enterAltScreen(true);
        } else {
          this.exitAltScreen();
        }
      } else if (mode === 47) {
        if (enable) {
          this.enterAltScreen(false);
        } else {
          this.exitAltScreen();
        }
      }
      // Mouse tracking (?9/?1000/?1002/?1003/?1005/?1006/?1015), blinking
      // cursor (?12), synchronized output (?2026) and other modes are ignored.
    }
  }

  private enterAltScreen(clear: boolean): void {
    if (this.alternate) {
      if (clear) {
        this.clearBuffer(this.altChars, this.altWidths, this.altStyles);
        this.cursorRow = 0;
        this.cursorCol = 0;
        this.wrapPending = false;
      }
      return;
    }
    this.saveCursor();
    this.alternate = true;
    if (clear) {
      this.clearBuffer(this.altChars, this.altWidths, this.altStyles);
    }
    this.cursorRow = 0;
    this.cursorCol = 0;
    this.wrapPending = false;
    this.scrollTop = 0;
    this.scrollBottom = this.rows - 1;
  }

  private exitAltScreen(): void {
    if (!this.alternate) {
      return;
    }
    this.alternate = false;
    this.restoreCursor();
    this.scrollTop = 0;
    this.scrollBottom = this.rows - 1;
  }

  // ---------------------------------------------------------------------------
  // Character output and wrapping
  // ---------------------------------------------------------------------------

  private appendCombining(text: string): void {
    if (this.cursorRow < 0 || this.cursorRow >= this.rows) {
      return;
    }
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    let col: number = this.wrapPending ? this.cols - 1 : this.cursorCol - 1;
    if (col < 0) {
      return;
    }
    if (widths[this.cursorRow][col] === 0 && col > 0) {
      col -= 1;
    }
    if (col < 0 || widths[this.cursorRow][col] === 0) {
      return;
    }
    chars[this.cursorRow][col] += text;
  }

  private writePrintable(text: string, width: number): void {
    if (this.cols < 1 || this.rows < 1) {
      return;
    }
    if (this.wrapPending) {
      this.wrapPending = false;
      if (this.autowrap) {
        this.cursorCol = 0;
        this.lineFeed();
      } else {
        this.cursorCol = this.cols - 1;
      }
    }
    if (width >= 2 && this.cursorCol >= this.cols - 1) {
      // A wide glyph cannot straddle the right margin: wrap before writing
      // when autowrap is on; otherwise leave the last cell blank.
      if (this.autowrap && this.cols >= 2) {
        this.cursorCol = 0;
        this.lineFeed();
      } else {
        const chars: string[][] = this.activeChars();
        const widths: number[][] = this.activeWidths();
        const styles: TerminalStyle[][] = this.activeStyles();
        this.clearCell(chars, widths, styles, this.cursorRow, this.cursorCol);
        return;
      }
    }
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    const row: number = this.cursorRow;
    let col: number = this.cursorCol;
    if (width >= 2) {
      this.clearCell(chars, widths, styles, row, col);
      if (col + 1 < this.cols) {
        this.clearCell(chars, widths, styles, row, col + 1);
      }
      chars[row][col] = text;
      widths[row][col] = 2;
      styles[row][col] = this.currentStyle;
      if (col + 1 < this.cols) {
        chars[row][col + 1] = '';
        widths[row][col + 1] = 0;
        styles[row][col + 1] = this.currentStyle;
      }
    } else {
      this.clearCell(chars, widths, styles, row, col);
      chars[row][col] = text;
      widths[row][col] = 1;
      styles[row][col] = this.currentStyle;
    }
    this.lastPrinted = text;
    this.lastPrintedWidth = width;
    const next: number = col + width;
    if (next >= this.cols) {
      if (this.autowrap) {
        this.cursorCol = this.cols - 1;
        this.wrapPending = true;
      } else {
        this.cursorCol = this.cols - 1;
        this.wrapPending = false;
      }
    } else {
      this.cursorCol = next;
      this.wrapPending = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Scrolling, erasing and buffer maintenance
  // ---------------------------------------------------------------------------

  private lineFeed(): void {
    if (this.cursorRow === this.scrollBottom) {
      this.scrollUpRegion(1);
    } else if (this.cursorRow < this.rows - 1) {
      this.cursorRow += 1;
    }
  }

  private reverseIndex(): void {
    if (this.cursorRow === this.scrollTop) {
      this.scrollDownRegion(1);
    } else if (this.cursorRow > 0) {
      this.cursorRow -= 1;
    }
  }

  private scrollUpRegion(count: number): void {
    const top: number = this.scrollTop;
    const bottom: number = this.scrollBottom;
    if (bottom < top || bottom >= this.rows || top < 0) {
      return;
    }
    const regionHeight: number = bottom - top + 1;
    const times: number = clampNumber(count, 1, regionHeight);
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    for (let step = 0; step < times; step++) {
      if (top === 0 && !this.alternate) {
        this.pushScrollbackRow(chars[0], widths[0], styles[0]);
      }
      for (let row = top; row < bottom; row++) {
        chars[row] = chars[row + 1];
        widths[row] = widths[row + 1];
        styles[row] = styles[row + 1];
      }
      chars[bottom] = this.blankChars();
      widths[bottom] = this.blankWidths();
      styles[bottom] = this.blankStyles();
    }
  }

  private scrollDownRegion(count: number): void {
    const top: number = this.scrollTop;
    const bottom: number = this.scrollBottom;
    if (bottom < top || bottom >= this.rows || top < 0) {
      return;
    }
    const regionHeight: number = bottom - top + 1;
    const times: number = clampNumber(count, 1, regionHeight);
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    for (let step = 0; step < times; step++) {
      for (let row = bottom; row > top; row--) {
        chars[row] = chars[row - 1];
        widths[row] = widths[row - 1];
        styles[row] = styles[row - 1];
      }
      chars[top] = this.blankChars();
      widths[top] = this.blankWidths();
      styles[top] = this.blankStyles();
    }
  }

  private pushScrollbackRow(rowChars: string[], rowWidths: number[], rowStyles: TerminalStyle[]): void {
    if (this.scrollbackLimit <= 0) {
      return;
    }
    this.scrollback.push(this.rowText(rowChars, rowWidths, false));
    this.scrollbackStyled.push(this.rowStyleLine(rowChars, rowWidths, rowStyles));
    while (this.scrollback.length > this.scrollbackLimit) {
      this.scrollback.shift();
      this.scrollbackStyled.shift();
    }
  }

  private clearBuffer(chars: string[][], widths: number[][], styles: TerminalStyle[][]): void {
    for (let row = 0; row < chars.length; row++) {
      const charsRow: string[] = chars[row];
      const widthsRow: number[] = widths[row];
      const stylesRow: TerminalStyle[] = styles[row];
      for (let col = 0; col < charsRow.length; col++) {
        charsRow[col] = ' ';
        widthsRow[col] = 1;
        stylesRow[col] = TERMINAL_DEFAULT_STYLE;
      }
    }
  }

  /** Blank one cell while keeping wide-character continuations consistent. */
  private clearCell(
    chars: string[][],
    widths: number[][],
    styles: TerminalStyle[][],
    row: number,
    col: number,
  ): void {
    if (row < 0 || row >= chars.length || col < 0 || col >= chars[row].length) {
      return;
    }
    const cellWidth: number = widths[row][col];
    if (cellWidth === 2) {
      if (col + 1 < widths[row].length && widths[row][col + 1] === 0) {
        chars[row][col + 1] = ' ';
        widths[row][col + 1] = 1;
        styles[row][col + 1] = TERMINAL_DEFAULT_STYLE;
      }
    } else if (cellWidth === 0 && col > 0) {
      if (widths[row][col - 1] === 2) {
        chars[row][col - 1] = ' ';
        widths[row][col - 1] = 1;
        styles[row][col - 1] = TERMINAL_DEFAULT_STYLE;
      }
    }
    chars[row][col] = ' ';
    widths[row][col] = 1;
    styles[row][col] = TERMINAL_DEFAULT_STYLE;
  }

  private eraseRange(row: number, startCol: number, endCol: number): void {
    if (row < 0 || row >= this.rows) {
      return;
    }
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    const from: number = clampNumber(startCol, 0, this.cols);
    const to: number = clampNumber(endCol, 0, this.cols);
    for (let col = from; col < to; col++) {
      this.clearCell(chars, widths, styles, row, col);
    }
  }

  private eraseCells(row: number, startCol: number, count: number): void {
    this.eraseRange(row, startCol, startCol + count);
  }

  private eraseLine(mode: number): void {
    let from: number = 0;
    let to: number = this.cols;
    if (mode === 0) {
      from = this.cursorCol;
    } else if (mode === 1) {
      to = this.cursorCol + 1;
    } else if (mode === 2) {
      from = 0;
      to = this.cols;
    } else {
      return;
    }
    this.eraseRange(this.cursorRow, from, to);
    this.wrapPending = false;
  }

  private eraseDisplay(mode: number): void {
    if (mode === 3) {
      // Erase saved lines only; the visible grid and cursor are untouched.
      this.scrollback = [];
      this.scrollbackStyled = [];
      return;
    }
    if (mode === 0) {
      this.eraseRange(this.cursorRow, this.cursorCol, this.cols);
      for (let row = this.cursorRow + 1; row < this.rows; row++) {
        this.eraseRange(row, 0, this.cols);
      }
    } else if (mode === 1) {
      for (let row = 0; row < this.cursorRow; row++) {
        this.eraseRange(row, 0, this.cols);
      }
      this.eraseRange(this.cursorRow, 0, this.cursorCol + 1);
    } else if (mode === 2) {
      for (let row = 0; row < this.rows; row++) {
        this.eraseRange(row, 0, this.cols);
      }
    } else {
      return;
    }
    this.wrapPending = false;
  }

  private insertChars(count: number): void {
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    const row: number = this.cursorRow;
    const col: number = this.cursorCol;
    const shift: number = Math.min(count, this.cols - col);
    if (shift <= 0) {
      return;
    }
    for (let index = this.cols - 1; index >= col + shift; index--) {
      chars[row][index] = chars[row][index - shift];
      widths[row][index] = widths[row][index - shift];
      styles[row][index] = styles[row][index - shift];
    }
    for (let index = col; index < col + shift; index++) {
      chars[row][index] = ' ';
      widths[row][index] = 1;
      styles[row][index] = TERMINAL_DEFAULT_STYLE;
    }
    this.normalizeRow(chars, widths, styles, row);
  }

  private deleteChars(count: number): void {
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    const row: number = this.cursorRow;
    const col: number = this.cursorCol;
    const shift: number = Math.min(count, this.cols - col);
    if (shift <= 0) {
      return;
    }
    for (let index = col; index < this.cols - shift; index++) {
      chars[row][index] = chars[row][index + shift];
      widths[row][index] = widths[row][index + shift];
      styles[row][index] = styles[row][index + shift];
    }
    for (let index = this.cols - shift; index < this.cols; index++) {
      chars[row][index] = ' ';
      widths[row][index] = 1;
      styles[row][index] = TERMINAL_DEFAULT_STYLE;
    }
    this.normalizeRow(chars, widths, styles, row);
  }

  private insertLines(count: number): void {
    const top: number = this.scrollTop;
    const bottom: number = this.scrollBottom;
    const regionHeight: number = bottom - top + 1;
    const times: number = clampNumber(count, 1, regionHeight);
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    for (let step = 0; step < times; step++) {
      for (let row = bottom; row > this.cursorRow; row--) {
        chars[row] = chars[row - 1];
        widths[row] = widths[row - 1];
        styles[row] = styles[row - 1];
      }
      chars[this.cursorRow] = this.blankChars();
      widths[this.cursorRow] = this.blankWidths();
      styles[this.cursorRow] = this.blankStyles();
    }
  }

  private deleteLines(count: number): void {
    const bottom: number = this.scrollBottom;
    const regionHeight: number = bottom - this.scrollTop + 1;
    const times: number = clampNumber(count, 1, regionHeight);
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    const styles: TerminalStyle[][] = this.activeStyles();
    for (let step = 0; step < times; step++) {
      for (let row = this.cursorRow; row < bottom; row++) {
        chars[row] = chars[row + 1];
        widths[row] = widths[row + 1];
        styles[row] = styles[row + 1];
      }
      chars[bottom] = this.blankChars();
      widths[bottom] = this.blankWidths();
      styles[bottom] = this.blankStyles();
    }
  }

  /** Repair orphaned wide-character lead/continuation cells in one row. */
  private normalizeRow(
    chars: string[][],
    widths: number[][],
    styles: TerminalStyle[][],
    row: number,
  ): void {
    const charsRow: string[] = chars[row];
    const widthsRow: number[] = widths[row];
    const stylesRow: TerminalStyle[] = styles[row];
    const count: number = this.cols;
    for (let col = 0; col < count; col++) {
      const cellWidth: number = widthsRow[col];
      if (cellWidth === 2) {
        if (col + 1 >= count || widthsRow[col + 1] !== 0) {
          charsRow[col] = ' ';
          widthsRow[col] = 1;
          stylesRow[col] = TERMINAL_DEFAULT_STYLE;
        }
      } else if (cellWidth === 0) {
        if (col === 0 || widthsRow[col - 1] !== 2) {
          charsRow[col] = ' ';
          widthsRow[col] = 1;
          stylesRow[col] = TERMINAL_DEFAULT_STYLE;
        }
      } else if (cellWidth !== 1) {
        charsRow[col] = ' ';
        widthsRow[col] = 1;
        stylesRow[col] = TERMINAL_DEFAULT_STYLE;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Text projection and resize helpers
  // ---------------------------------------------------------------------------

  private rowEnd(rowChars: string[], rowWidths: number[], padded: boolean): number {
    let end: number = this.cols;
    if (!padded) {
      end = 0;
      for (let col = 0; col < this.cols; col++) {
        if (rowWidths[col] === 0) {
          continue;
        }
        if (!(rowWidths[col] === 1 && rowChars[col] === ' ')) {
          end = col + 1;
        }
      }
    }
    return end;
  }

  private rowText(rowChars: string[], rowWidths: number[], padded: boolean): string {
    const end: number = this.rowEnd(rowChars, rowWidths, padded);
    let out: string = '';
    for (let col = 0; col < end; col++) {
      if (rowWidths[col] === 0) {
        continue;
      }
      out += rowChars[col];
    }
    return out;
  }

  /**
   * Project one buffer row into plain text plus maximal same-style spans.
   * Trailing blank cells are trimmed exactly like `rowText(..., false)`, while
   * explicitly styled spaces inside the row are preserved in both text and
   * spans. Wide-character continuation cells (width 0) are skipped.
   */
  private rowStyleLine(
    rowChars: string[],
    rowWidths: number[],
    rowStyles: TerminalStyle[],
  ): TerminalStyleLine {
    const end: number = this.rowEnd(rowChars, rowWidths, false);
    const spans: TerminalStyleSpan[] = [];
    let text: string = '';
    let spanText: string = '';
    let spanStyle: TerminalStyle = TERMINAL_DEFAULT_STYLE;
    let hasSpan: boolean = false;
    for (let col = 0; col < end; col++) {
      if (rowWidths[col] === 0) {
        continue;
      }
      const cellText: string = rowChars[col];
      let cellStyle: TerminalStyle = TERMINAL_DEFAULT_STYLE;
      if (col < rowStyles.length && rowStyles[col] !== undefined) {
        cellStyle = rowStyles[col];
      }
      if (!hasSpan) {
        spanStyle = cellStyle;
        spanText = cellText;
        hasSpan = true;
      } else if (terminalStyleEquals(spanStyle, cellStyle)) {
        spanText += cellText;
      } else {
        spans.push({ text: spanText, style: spanStyle });
        spanStyle = cellStyle;
        spanText = cellText;
      }
      text += cellText;
    }
    if (hasSpan && spanText.length > 0) {
      spans.push({ text: spanText, style: spanStyle });
    }
    return { text: text, spans: spans };
  }

  private visibleRowTexts(padded: boolean): string[] {
    const out: string[] = [];
    const chars: string[][] = this.activeChars();
    const widths: number[][] = this.activeWidths();
    for (let row = 0; row < this.rows; row++) {
      out.push(this.rowText(chars[row], widths[row], padded));
    }
    return out;
  }

  private resizeBufferColumns(
    chars: string[][],
    widths: number[][],
    styles: TerminalStyle[][],
    oldCols: number,
    newCols: number,
  ): void {
    for (let row = 0; row < chars.length; row++) {
      const charsRow: string[] = chars[row];
      const widthsRow: number[] = widths[row];
      const stylesRow: TerminalStyle[] = styles[row];
      if (newCols < oldCols) {
        while (charsRow.length > newCols) {
          charsRow.pop();
          widthsRow.pop();
          stylesRow.pop();
        }
      } else {
        for (let col = oldCols; col < newCols; col++) {
          charsRow.push(' ');
          widthsRow.push(1);
          stylesRow.push(TERMINAL_DEFAULT_STYLE);
        }
      }
      this.normalizeRow(chars, widths, styles, row);
    }
  }

  private resizeBufferRows(
    chars: string[][],
    widths: number[][],
    styles: TerminalStyle[][],
    oldRows: number,
    newRows: number,
    active: boolean,
  ): void {
    if (newRows < oldRows) {
      if (active) {
        while (this.cursorRow >= newRows && chars.length > 1) {
          const removedChars: string[] = chars[0];
          const removedWidths: number[] = widths[0];
          const removedStyles: TerminalStyle[] = styles[0];
          chars.shift();
          widths.shift();
          styles.shift();
          if (!this.alternate) {
            this.pushScrollbackRow(removedChars, removedWidths, removedStyles);
          }
          this.cursorRow -= 1;
        }
      }
      while (chars.length > newRows) {
        chars.pop();
        widths.pop();
        styles.pop();
      }
    } else {
      for (let row = oldRows; row < newRows; row++) {
        chars.push(this.blankChars());
        widths.push(this.blankWidths());
        styles.push(this.blankStyles());
      }
    }
  }
}

/**
 * Create a terminal screen model. `cols`/`rows` are clamped to at least 1;
 * `options.scrollback` bounds the normal-buffer history (default 1000, 0
 * disables scrollback).
 */
export function createTerminalScreen(
  cols: number = TERMINAL_DEFAULT_COLS,
  rows: number = TERMINAL_DEFAULT_ROWS,
  options?: TerminalScreenOptions,
): TerminalScreen {
  return new TerminalScreen(cols, rows, options);
}

/** Cursor/scrollback size helper for callers that only need the current size. */
export function terminalScreenSize(screen: TerminalScreen): TerminalSize {
  return { cols: screen.cols, rows: screen.rows };
}

// ---------------------------------------------------------------------------
// SGR style model and colour resolution
// ---------------------------------------------------------------------------

/**
 * Pure terminal text styling: SGR attribute parsing and colour resolution.
 *
 * This module has no ArkUI or Node.js dependency and uses only erasable
 * TypeScript syntax so it runs under both Node 24 (`node --test`) and ArkTS.
 *
 * Colours are packed into one number so every cell can keep its style by
 * reference:
 *   - `TERMINAL_COLOR_DEFAULT` (-1): the terminal's default foreground or
 *     background;
 *   - 0..255: an ANSI / xterm 256-colour palette index (0..15 are the standard
 *     and bright ANSI colours);
 *   - `TERMINAL_COLOR_RGB_FLAG | 0xRRGGBB`: a 24-bit truecolour value.
 *
 * `applyTerminalSgr(current, raw)` consumes the body of a CSI ... m sequence
 * (everything between `CSI` and the final `m`) and returns the next immutable
 * style. It understands the classic attributes, basic/bright colours,
 * 256-colour and truecolour forms in both semicolon and colon notation, and
 * resets. Unknown parameters are ignored safely.
 */

/** Packed colour meaning "use the terminal default". */
export const TERMINAL_COLOR_DEFAULT: number = -1;
/** Bit marking a packed colour as 24-bit RGB rather than a palette index. */
export const TERMINAL_COLOR_RGB_FLAG: number = 0x1000000;
/** Internal sentinel: an extended colour parameter that could not be parsed. */
const TERMINAL_COLOR_INVALID: number = -2;

/** Default terminal surface and text colours (a dark, high-contrast theme). */
export const TERMINAL_DEFAULT_FOREGROUND: string = '#E6EDF3';
export const TERMINAL_DEFAULT_BACKGROUND: string = '#0D1117';

/** An immutable SGR attribute set carried by each terminal cell. */
export interface TerminalStyle {
  /** Packed foreground colour, or `TERMINAL_COLOR_DEFAULT`. */
  readonly fg: number;
  /** Packed background colour, or `TERMINAL_COLOR_DEFAULT`. */
  readonly bg: number;
  readonly bold: boolean;
  readonly dim: boolean;
  readonly italic: boolean;
  readonly underline: boolean;
  readonly inverse: boolean;
  readonly strikethrough: boolean;
}

/** Resolved CSS-style hex colours for painting one styled span. */
export interface TerminalResolvedColors {
  readonly fg: string;
  readonly bg: string;
}

/** Default style: default fg/bg, no attributes. */
export const TERMINAL_DEFAULT_STYLE: TerminalStyle = {
  fg: TERMINAL_COLOR_DEFAULT,
  bg: TERMINAL_COLOR_DEFAULT,
  bold: false,
  dim: false,
  italic: false,
  underline: false,
  inverse: false,
  strikethrough: false,
};

// Standard + bright ANSI colours, tuned for the dark terminal background.
// The order is the conventional xterm palette index order:
// black, red, green, yellow, blue, magenta, cyan, white, then their bright
// variants.
const TERMINAL_ANSI_COLORS: string[] = [
  '#484F58', '#FF7B72', '#3FB950', '#D29922', '#58A6FF', '#BC8CFF', '#39C5CF', '#B1BAC4',
  '#6E7681', '#FFA198', '#56D364', '#E3B341', '#79C0FF', '#D2A8FF', '#56D4DD', '#F0F6FC',
];

const TERMINAL_CUBE_LEVELS: number[] = [0, 95, 135, 175, 215, 255];

function clampByte(value: number): number {
  if (value < 0) {
    return 0;
  }
  if (value > 255) {
    return 255;
  }
  return Math.floor(value);
}

function byteHex(value: number): string {
  const text: string = clampByte(value).toString(16).toUpperCase();
  return text.length < 2 ? '0' + text : text;
}

function rgbHex(red: number, green: number, blue: number): string {
  return '#' + byteHex(red) + byteHex(green) + byteHex(blue);
}

function parseHexPair(hex: string, start: number): number {
  const high: number = parseInt(hex.charAt(start), 16);
  const low: number = parseInt(hex.charAt(start + 1), 16);
  if (Number.isNaN(high) || Number.isNaN(low)) {
    return 0;
  }
  return high * 16 + low;
}

/**
 * Resolve a packed terminal colour to `#RRGGBB`. `fallback` is returned for
 * the default colour, negative values and non-finite inputs.
 */
export function terminalColorHex(color: number, fallback: string): string {
  if (typeof color !== 'number' || !Number.isFinite(color) || color < 0) {
    return fallback;
  }
  if ((color & TERMINAL_COLOR_RGB_FLAG) !== 0) {
    const red: number = (color >> 16) & 0xFF;
    const green: number = (color >> 8) & 0xFF;
    const blue: number = color & 0xFF;
    return rgbHex(red, green, blue);
  }
  const index: number = Math.floor(color);
  if (index < 16) {
    return TERMINAL_ANSI_COLORS[index];
  }
  if (index < 232) {
    const cube: number = index - 16;
    const red: number = TERMINAL_CUBE_LEVELS[Math.floor(cube / 36)];
    const green: number = TERMINAL_CUBE_LEVELS[Math.floor((cube % 36) / 6)];
    const blue: number = TERMINAL_CUBE_LEVELS[cube % 6];
    return rgbHex(red, green, blue);
  }
  if (index < 256) {
    const gray: number = 8 + (index - 232) * 10;
    return rgbHex(gray, gray, gray);
  }
  return fallback;
}

function blendHex(foreground: string, background: string, weight: number): string {
  if (foreground.length !== 7 || background.length !== 7) {
    return foreground;
  }
  const fr: number = parseHexPair(foreground, 1);
  const fg: number = parseHexPair(foreground, 3);
  const fb: number = parseHexPair(foreground, 5);
  const br: number = parseHexPair(background, 1);
  const bg: number = parseHexPair(background, 3);
  const bb: number = parseHexPair(background, 5);
  return rgbHex(
    Math.round(br + (fr - br) * weight),
    Math.round(bg + (fg - bg) * weight),
    Math.round(bb + (fb - bb) * weight),
  );
}

/**
 * Turn a style into concrete foreground/background hex colours:
 *   - bold ANSI 0..7 foregrounds use their bright variant;
 *   - inverse swaps foreground and background;
 *   - dim blends the foreground 55% toward the background.
 */
export function terminalResolvedColors(style: TerminalStyle): TerminalResolvedColors {
  let foregroundCode: number = style.fg;
  if (style.bold && foregroundCode >= 0 && foregroundCode < 8) {
    foregroundCode += 8;
  }
  let foreground: string = terminalColorHex(foregroundCode, TERMINAL_DEFAULT_FOREGROUND);
  let background: string = terminalColorHex(style.bg, TERMINAL_DEFAULT_BACKGROUND);
  if (style.inverse) {
    const previousForeground: string = foreground;
    foreground = background;
    background = previousForeground;
  } else if (style.dim) {
    foreground = blendHex(foreground, background, 0.55);
  }
  return { fg: foreground, bg: background };
}

/** Structural equality for two immutable SGR style objects. */
export function terminalStyleEquals(left: TerminalStyle, right: TerminalStyle): boolean {
  if (left === right) {
    return true;
  }
  return left.fg === right.fg && left.bg === right.bg && left.bold === right.bold
    && left.dim === right.dim && left.italic === right.italic
    && left.underline === right.underline && left.inverse === right.inverse
    && left.strikethrough === right.strikethrough;
}

/**
 * Parse one SGR parameter group. Semicolons separate groups; colons inside a
 * group carry sub-parameters (for example `38:2::255:0:0`). Empty numeric
 * fields become -1 so they can be told apart from an explicit zero.
 */
function parseSgrGroup(part: string): number[] {
  const values: number[] = [];
  const pieces: string[] = part.split(':');
  for (let index = 0; index < pieces.length; index++) {
    const piece: string = pieces[index];
    if (piece.length === 0) {
      values.push(-1);
      continue;
    }
    let value: number = 0;
    let valid: boolean = true;
    for (let digit = 0; digit < piece.length; digit++) {
      const code: number = piece.charCodeAt(digit);
      if (code < 0x30 || code > 0x39) {
        valid = false;
        break;
      }
      if (value < 1000000) {
        value = value * 10 + (code - 0x30);
      }
    }
    values.push(valid ? value : -1);
  }
  return values;
}

function packRgb(red: number, green: number, blue: number): number {
  return TERMINAL_COLOR_RGB_FLAG | (clampByte(red) << 16) | (clampByte(green) << 8) | clampByte(blue);
}

function isByte(value: number): boolean {
  return value >= 0 && value <= 255;
}

/**
 * Decode an extended colour written with colons. Supports both `38:5:N`
 * and the two truecolour spellings `38:2:R:G:B` and `38:2::R:G:B`.
 * Returns `TERMINAL_COLOR_INVALID` when the group is not a usable colour.
 */
function colonExtendedColor(group: number[]): number {
  if (group.length < 3) {
    return TERMINAL_COLOR_INVALID;
  }
  const mode: number = group[1];
  if (mode === 5) {
    const index: number = group[2];
    return isByte(index) ? index : TERMINAL_COLOR_INVALID;
  }
  if (mode !== 2) {
    return TERMINAL_COLOR_INVALID;
  }
  let red: number = -1;
  let green: number = -1;
  let blue: number = -1;
  if (group.length >= 6) {
    // `38:2:<colour-space>:R:G:B` (an empty colour-space field is -1).
    red = group[3];
    green = group[4];
    blue = group[5];
  } else if (group.length >= 5) {
    red = group[2];
    green = group[3];
    blue = group[4];
  }
  if (!isByte(red) || !isByte(green) || !isByte(blue)) {
    return TERMINAL_COLOR_INVALID;
  }
  return packRgb(red, green, blue);
}

/**
 * Apply the body of a CSI ... m sequence to a style, returning the next style.
 * An empty body (or any empty parameter) performs SGR 0 reset.
 *
 * Supported: 0 reset, 1 bold, 2 dim, 3 italic, 4/21 underline, 7 inverse,
 * 9 strikethrough, 22-29 attribute resets, 30-37/39/90-97 foreground,
 * 40-47/49/100-107 background, and 38/48 extended colours in 256-colour and
 * truecolour forms. Blink, hidden, underline colour (58) and other unknown
 * codes are consumed without changing visible attributes.
 */
export function applyTerminalSgr(current: TerminalStyle, raw: string): TerminalStyle {
  let fg: number = current.fg;
  let bg: number = current.bg;
  let bold: boolean = current.bold;
  let dim: boolean = current.dim;
  let italic: boolean = current.italic;
  let underline: boolean = current.underline;
  let inverse: boolean = current.inverse;
  let strikethrough: boolean = current.strikethrough;

  let groups: number[][] = [];
  if (raw.length === 0) {
    groups.push([0]);
  } else {
    const parts: string[] = raw.split(';');
    for (let index = 0; index < parts.length; index++) {
      groups.push(parseSgrGroup(parts[index]));
    }
  }

  let index: number = 0;
  while (index < groups.length) {
    const group: number[] = groups[index];
    index += 1;
    const head: number = group.length > 0 ? group[0] : -1;
    const code: number = head < 0 ? 0 : head;

    // Colon sub-parameters: extended colours (`38:...`, `48:...`) are the only
    // ones that carry meaning here; attribute forms such as `4:3` fall through
    // and use their leading code.
    if (group.length > 1 && (code === 38 || code === 48 || code === 58)) {
      const color: number = colonExtendedColor(group);
      if (color >= 0) {
        if (code === 38) {
          fg = color;
        } else if (code === 48) {
          bg = color;
        }
      }
      continue;
    }

    if (code >= 30 && code <= 37) {
      fg = code - 30;
      continue;
    }
    if (code >= 40 && code <= 47) {
      bg = code - 40;
      continue;
    }
    if (code >= 90 && code <= 97) {
      fg = code - 90 + 8;
      continue;
    }
    if (code >= 100 && code <= 107) {
      bg = code - 100 + 8;
      continue;
    }

    switch (code) {
      case 0:
        fg = TERMINAL_COLOR_DEFAULT;
        bg = TERMINAL_COLOR_DEFAULT;
        bold = false;
        dim = false;
        italic = false;
        underline = false;
        inverse = false;
        strikethrough = false;
        break;
      case 1:
        bold = true;
        break;
      case 2:
        dim = true;
        break;
      case 3:
        italic = true;
        break;
      case 4:
      case 21:
        underline = true;
        break;
      case 7:
        inverse = true;
        break;
      case 9:
        strikethrough = true;
        break;
      case 22:
        bold = false;
        dim = false;
        break;
      case 23:
        italic = false;
        break;
      case 24:
        underline = false;
        break;
      case 27:
        inverse = false;
        break;
      case 29:
        strikethrough = false;
        break;
      case 39:
        fg = TERMINAL_COLOR_DEFAULT;
        break;
      case 49:
        bg = TERMINAL_COLOR_DEFAULT;
        break;
      case 38:
      case 48:
      case 58: {
        // Semicolon extended colour: 38;5;N or 38;2;R;G;B. Consume every
        // following group that belongs to this colour, even if it is invalid.
        const modeGroup: number[] | undefined = index < groups.length ? groups[index] : undefined;
        const mode: number = modeGroup !== undefined && modeGroup.length > 0 ? modeGroup[0] : -1;
        index += 1;
        if (mode === 5) {
          const value: number = index < groups.length ? groups[index][0] : -1;
          index += 1;
          if (isByte(value)) {
            if (code === 38) {
              fg = value;
            } else if (code === 48) {
              bg = value;
            }
          }
        } else if (mode === 2) {
          if (index + 2 < groups.length) {
            const red: number = groups[index][0];
            const green: number = groups[index + 1][0];
            const blue: number = groups[index + 2][0];
            index += 3;
            if (isByte(red) && isByte(green) && isByte(blue)) {
              const color: number = packRgb(red, green, blue);
              if (code === 38) {
                fg = color;
              } else if (code === 48) {
                bg = color;
              }
            }
          } else {
            index = groups.length;
          }
        }
        break;
      }
      default:
        // Blink (5/6), hidden (8), underline colour reset (59), framed/font
        // selection and other less common parameters: ignore safely.
        break;
    }
  }

  return {
    fg: fg,
    bg: bg,
    bold: bold,
    dim: dim,
    italic: italic,
    underline: underline,
    inverse: inverse,
    strikethrough: strikethrough,
  };
}
