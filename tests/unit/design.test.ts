import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DARK_PALETTE,
  LIGHT_PALETTE,
  MOTION,
  RADIUS,
  SHELL,
  SPACE,
  TOUCH,
  TYPE_BODY,
  TYPE_BODY_SM,
  TYPE_CODE,
  TYPE_H1,
  TYPE_HERO,
  TYPE_TITLE,
  contrastRatio,
  motionMs,
  nextThemeMode,
  paletteFor,
  parseThemeMode,
  shouldAnimate,
  themeModeLabel,
} from '../../app/entry/src/main/ets/core/design/theme.ts';
import {
  SHELL_BREAKPOINTS,
  canOpenDrawer,
  hasFixedSidebar,
  resolveShellLayout,
} from '../../app/entry/src/main/ets/core/design/shell-layout.ts';

test('theme mode parsing is fail-safe and cycles system → light → dark', () => {
  assert.equal(parseThemeMode(undefined), 'system');
  assert.equal(parseThemeMode(null), 'system');
  assert.equal(parseThemeMode(''), 'system');
  assert.equal(parseThemeMode('sepia'), 'system');
  assert.equal(parseThemeMode('light'), 'light');
  assert.equal(parseThemeMode('dark'), 'dark');
  assert.equal(nextThemeMode('system'), 'light');
  assert.equal(nextThemeMode('light'), 'dark');
  assert.equal(nextThemeMode('dark'), 'system');
  assert.equal(nextThemeMode('bogus'), 'light');
  assert.equal(themeModeLabel('system'), '跟随系统');
  assert.equal(themeModeLabel('light'), '浅色');
  assert.equal(themeModeLabel('dark'), '深色');
  assert.equal(themeModeLabel('bogus'), '跟随系统');
});

test('P1 design tokens match the documented layout scale', () => {
  assert.equal(SPACE.x1, 4);
  assert.equal(SPACE.x4, 16);
  assert.equal(SPACE.x5, 20);
  assert.equal(SPACE.x6, 24);
  assert.equal(SPACE.x8, 48);
  assert.equal(RADIUS.m, 16);
  assert.equal(RADIUS.l, 20);
  assert.equal(RADIUS.xl, 32);
  assert.equal(TOUCH.min, 44);
  assert.ok(TOUCH.primary >= 48);
  assert.ok(TOUCH.buttonPrimary >= 48);
  assert.ok(TOUCH.iconButton >= 48);
  assert.ok(TOUCH.row >= 48);
  assert.equal(TOUCH.topBar, 56);
  assert.equal(SHELL.topBarHeight, 56);
  assert.equal(SHELL.pageGutter, 20);
  assert.equal(SHELL.sidebarWidth, 280);
  assert.equal(SHELL.rightRailWidth, 340);
  assert.equal(SHELL.minContentWidth, 360);
  assert.equal(SHELL.composerRadius, 24);
  assert.equal(SHELL.panelRadius, 20);
  assert.equal(SHELL.cardRadius, 16);
  // Body copy stays at 16–17fp; code stays inside 13–15fp.
  assert.ok(TYPE_BODY.size >= 16 && TYPE_BODY.size <= 17);
  assert.ok(TYPE_BODY.lineHeight >= 22);
  assert.ok(TYPE_CODE.size >= 13 && TYPE_CODE.size <= 15);
  assert.ok(TYPE_BODY_SM.size >= 14);
  assert.ok(TYPE_TITLE.size >= 16);
  assert.ok(TYPE_HERO.size >= 30);
  assert.ok(TYPE_H1.size >= 24);
  assert.equal(TYPE_HERO.weight, 700);
  assert.equal(TYPE_H1.weight, 700);
});

test('reduced motion zeroes durations and disables animation', () => {
  assert.equal(MOTION.fastMs, 180);
  assert.equal(MOTION.mediumMs, 280);
  assert.equal(motionMs(MOTION.mediumMs, false), 280);
  assert.equal(motionMs(MOTION.mediumMs, true), 0);
  assert.equal(motionMs(-5, false), 0);
  assert.equal(shouldAnimate(false), true);
  assert.equal(shouldAnimate(true), false);
});

test('light and dark semantic colours meet WCAG AA (>= 4.5:1) for text roles', () => {
  const light = LIGHT_PALETTE;
  const dark = DARK_PALETTE;
  const checks: Array<[string, string, string]> = [
    ['light primary/bg', light.textPrimary, light.bg],
    ['light secondary/bg', light.textSecondary, light.bg],
    ['light tertiary/bg', light.textTertiary, light.bg],
    ['light brandText/bg', light.brandText, light.bg],
    ['light onBrand/brand', light.onBrand, light.brand],
    ['light error/bg', light.error, light.bg],
    ['light warning/bg', light.warning, light.bg],
    ['light onBrandTint/brandTint', light.onBrandTint, light.brandTint],
    ['dark primary/bg', dark.textPrimary, dark.bg],
    ['dark secondary/bg', dark.textSecondary, dark.bg],
    ['dark tertiary/bg', dark.textTertiary, dark.bg],
    ['dark brandText/bg', dark.brandText, dark.bg],
    ['dark onBrand/brand', dark.onBrand, dark.brand],
    ['dark error/bg', dark.error, dark.bg],
    ['dark warning/bg', dark.warning, dark.bg],
    ['dark onBrandTint/brandTint', dark.onBrandTint, dark.brandTint],
  ];
  for (const [name, fg, bg] of checks) {
    const ratio: number = contrastRatio(fg, bg);
    assert.ok(ratio >= 4.5, `${name} contrast ${ratio.toFixed(2)} must be >= 4.5`);
  }
  // Extreme contrast sanity checks; the palette is intentionally not pure black/white.
  assert.ok(contrastRatio('#000000', '#FFFFFF') > 20);
  assert.equal(contrastRatio('#777777', '#777777'), 1);
  assert.equal(paletteFor('dark').bg, dark.bg);
  assert.equal(paletteFor('light').bg, light.bg);
  assert.equal(paletteFor('system').bg, light.bg);
});

test('adaptive shell breakpoints: <600 single/drawer, 600–839 overlay, 840–1199 sidebar, >=1200 three-pane', () => {
  assert.deepEqual(SHELL_BREAKPOINTS, { overlay: 600, sidebar: 840, threePane: 1200 });

  const phone = resolveShellLayout(440);
  assert.equal(phone.mode, 'single');
  assert.equal(phone.sidebar, 'drawer');
  assert.equal(phone.showRightRail, false);
  assert.equal(phone.contentWidth, 440);
  assert.equal(phone.gutter, 16);
  assert.ok(phone.sidebarWidth >= 240 && phone.sidebarWidth <= 320);
  assert.equal(hasFixedSidebar(phone), false);
  assert.equal(canOpenDrawer(phone), true);

  const small = resolveShellLayout(360);
  assert.equal(small.mode, 'single');
  assert.equal(small.gutter, 16);
  assert.ok(small.sidebarWidth <= 320);
  assert.equal(canOpenDrawer(small), true);

  const belowOverlay = resolveShellLayout(599);
  assert.equal(belowOverlay.mode, 'single');
  assert.equal(belowOverlay.sidebar, 'drawer');

  const atOverlay = resolveShellLayout(600);
  assert.equal(atOverlay.mode, 'overlay');
  assert.equal(atOverlay.sidebar, 'overlay');
  assert.equal(atOverlay.gutter, 20);
  assert.equal(atOverlay.contentWidth, 600);
  assert.equal(hasFixedSidebar(atOverlay), false);

  const aboveOverlay = resolveShellLayout(839);
  assert.equal(aboveOverlay.mode, 'overlay');
  assert.equal(aboveOverlay.sidebar, 'overlay');

  const overlay720 = resolveShellLayout(720);
  assert.equal(overlay720.mode, 'overlay');
  assert.equal(overlay720.sidebar, 'overlay');
  assert.equal(overlay720.sidebarWidth, 280);
  assert.equal(overlay720.contentWidth, 720);

  const atSidebar = resolveShellLayout(840);
  assert.equal(atSidebar.mode, 'sidebar');
  assert.equal(atSidebar.sidebar, 'fixed');
  assert.equal(atSidebar.sidebarWidth, 280);
  assert.equal(atSidebar.contentWidth, 560);
  assert.equal(atSidebar.showRightRail, false);
  assert.equal(hasFixedSidebar(atSidebar), true);
  assert.equal(canOpenDrawer(atSidebar), false);

  const beforeWide = resolveShellLayout(1199);
  assert.equal(beforeWide.mode, 'sidebar');
  assert.equal(beforeWide.sidebar, 'fixed');
  assert.equal(beforeWide.showRightRail, false);
  assert.equal(beforeWide.contentWidth, 919);

  const sidebar1024 = resolveShellLayout(1024);
  assert.equal(sidebar1024.mode, 'sidebar');
  assert.equal(sidebar1024.sidebar, 'fixed');
  assert.equal(sidebar1024.showRightRail, false);
  assert.equal(sidebar1024.contentWidth, 744);

  const atWide = resolveShellLayout(1200);
  assert.equal(atWide.mode, 'three-pane');
  assert.equal(atWide.sidebar, 'fixed');
  assert.equal(atWide.showRightRail, true);
  assert.equal(atWide.sidebarWidth, 280);
  assert.equal(atWide.rightRailWidth, 340);
  assert.equal(atWide.contentWidth, 580);
  assert.ok(atWide.contentWidth >= SHELL.minContentWidth);
  assert.ok(atWide.composerRadius >= 24);
  assert.equal(atWide.panelRadius, 20);

  const wide1280 = resolveShellLayout(1280);
  assert.equal(wide1280.mode, 'three-pane');
  assert.equal(wide1280.showRightRail, true);
  assert.equal(wide1280.contentWidth, 660);

  const wide = resolveShellLayout(1600);
  assert.equal(wide.mode, 'three-pane');
  assert.equal(wide.showRightRail, true);
  assert.equal(wide.contentWidth, 980);
  assert.ok(wide.contentWidth >= SHELL.minContentWidth);

  for (const bad of [0, -1, Number.NaN]) {
    const fallback = resolveShellLayout(bad);
    assert.equal(fallback.mode, 'single');
    assert.equal(fallback.sidebar, 'drawer');
    assert.equal(fallback.contentWidth, 0);
  }
});
