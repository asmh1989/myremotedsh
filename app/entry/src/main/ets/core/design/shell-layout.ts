/**
 * P1-02 adaptive shell breakpoints. Pure logic so the boundary behaviour can
 * be unit-tested without resizing the emulator.
 *
 *   < 600 vp   single column, sidebar in a drawer
 *   600–839    overlay two-column (sidebar can overlay the content)
 *   840–1199   fixed left sidebar, content only
 *   >= 1200    three panes (left 280 / main >= 360 / right 340)
 *
 * From 1200vp up both rails always fit (1200 - 280 - 340 = 580 >= 360).
 * Below 1200vp the right rail is not shown; there is no dynamic drop of the
 * right rail inside the three-pane branch.
 */
import { SHELL, TOUCH } from './theme.ts';

export type ShellMode = 'single' | 'overlay' | 'sidebar' | 'three-pane';
export type SidebarMode = 'drawer' | 'overlay' | 'fixed';

export const SHELL_BREAKPOINTS = {
  overlay: 600,
  sidebar: 840,
  threePane: 1200,
};

export interface ShellLayout {
  readonly mode: ShellMode;
  readonly sidebar: SidebarMode;
  readonly showRightRail: boolean;
  readonly sidebarWidth: number;
  readonly rightRailWidth: number;
  readonly contentWidth: number;
  readonly gutter: number;
  readonly topBarHeight: number;
  readonly composerRadius: number;
  readonly panelRadius: number;
  readonly cardRadius: number;
}

export function resolveShellLayout(widthVp: number): ShellLayout {
  const w: number = Number.isFinite(widthVp) && widthVp > 0 ? widthVp : 0;
  const compactGutter: number = w < SHELL_BREAKPOINTS.overlay
    ? SHELL.pageGutterCompact
    : SHELL.pageGutter;

  if (w >= SHELL_BREAKPOINTS.threePane) {
    return {
      mode: 'three-pane',
      sidebar: 'fixed',
      showRightRail: true,
      sidebarWidth: SHELL.sidebarWidth,
      rightRailWidth: SHELL.rightRailWidth,
      contentWidth: w - SHELL.sidebarWidth - SHELL.rightRailWidth,
      gutter: compactGutter,
      topBarHeight: SHELL.topBarHeight,
      composerRadius: SHELL.composerRadius,
      panelRadius: SHELL.panelRadius,
      cardRadius: SHELL.cardRadius,
    };
  }

  if (w >= SHELL_BREAKPOINTS.sidebar) {
    const sidebarWidth: number = SHELL.sidebarWidth;
    return {
      mode: 'sidebar',
      sidebar: 'fixed',
      showRightRail: false,
      sidebarWidth,
      rightRailWidth: 0,
      contentWidth: w - sidebarWidth,
      gutter: compactGutter,
      topBarHeight: SHELL.topBarHeight,
      composerRadius: SHELL.composerRadius,
      panelRadius: SHELL.panelRadius,
      cardRadius: SHELL.cardRadius,
    };
  }

  if (w >= SHELL_BREAKPOINTS.overlay) {
    return {
      mode: 'overlay',
      sidebar: 'overlay',
      showRightRail: false,
      sidebarWidth: Math.min(SHELL.sidebarWidth, Math.max(240, w - 60)),
      rightRailWidth: 0,
      contentWidth: w,
      gutter: compactGutter,
      topBarHeight: SHELL.topBarHeight,
      composerRadius: SHELL.composerRadius,
      panelRadius: SHELL.panelRadius,
      cardRadius: SHELL.cardRadius,
    };
  }

  return {
    mode: 'single',
    sidebar: 'drawer',
    showRightRail: false,
    sidebarWidth: w > 0
      ? Math.min(Math.max(260, Math.round(w * 0.82)), Math.min(320, w - 40))
      : SHELL.sidebarWidth,
    rightRailWidth: 0,
    contentWidth: w,
    gutter: compactGutter,
    topBarHeight: SHELL.topBarHeight,
    composerRadius: SHELL.composerRadius,
    panelRadius: SHELL.panelRadius,
    cardRadius: SHELL.cardRadius,
  };
}

/** True when the sidebar is permanently visible (no drawer toggle needed). */
export function hasFixedSidebar(layout: ShellLayout): boolean {
  return layout.sidebar === 'fixed';
}

/**
 * A drawer can be open only in non-fixed modes and only when there is room to
 * show at least the minimum touch target.
 */
export function canOpenDrawer(layout: ShellLayout): boolean {
  return layout.sidebar !== 'fixed' && layout.sidebarWidth >= 240 && layout.contentWidth >= TOUCH.primary;
}
