/**
 * Builds the high-fidelity mockups (390 x 844 vp) and the review boards.
 * Run: node design/assets/tools/build-mockups.mjs   (then render-png.mjs)
 */
import { writeAsset, f, esc } from './lib.mjs';
import {
  C, FONT, LIGHT, DARK, W, H, icon, T, mesh, statusBar, homeIndicator, commonDefs,
  homeBar, titleBar, primaryButton, outlineButton, wrapScreen, plateDecoration, liveDot,
  medallionSvg, brandMarkSvg, twinArcs, emberDot, settingsButton,
} from './mockup-kit.mjs';

/* ================================================================== */
/* 01 · HOME (first run)                                              */
/* ================================================================== */

function hero(dark) {
  const c = C(dark);
  return `<g>
    ${liveDot(26.5, 122, 2.8, c.brand, { halo: false })}
    ${T(37, 126.8, '局域网连接', { size: 12.5, weight: 500, fill: c.brandText, ls: 1.6 })}
    ${T(20, 181, '连接到你的 DSH', { size: 30, weight: 700, fill: c.text, ls: 0.2 })}
    ${T(20, 215, '输入运行 DSH 的电脑地址，', { size: 14, weight: 400, fill: c.text2 })}
    ${T(20, 237, '在电脑端核对配对码并批准后连接。', { size: 14, weight: 400, fill: c.text2 })}
    ${medallionSvg({ cx: 318, cy: 168, size: 92, dark, idPrefix: 'heroMed' })}
  </g>`;
}

function connectCard(dark) {
  const c = C(dark);
  return `<g>
    <rect x="20" y="255" width="350" height="262" rx="16" fill="${c.card}" stroke="${c.hairlineOnCard}" stroke-width="1" filter="url(#cardShadow)"/>
    ${T(40, 283, '电脑地址', { size: 14, weight: 500, fill: c.text, ls: 0.2 })}
    ${T(334, 283, '如何查看', { size: 13, weight: 500, fill: c.brandText, anchor: 'end' })}
    ${icon('chevron-right', c.brandText, 337, 271.5, 15)}
    <!-- focus halo + input -->
    <rect x="36" y="292" width="318" height="64" rx="20" fill="none" stroke="${c.brand}" stroke-opacity="${dark ? 0.24 : 0.14}" stroke-width="4"/>
    <rect x="40" y="296" width="310" height="56" rx="16" fill="${c.subtle}" stroke="${c.brand}" stroke-width="1.5"/>
    ${icon('globe', c.text3, 53, 315, 19)}
    ${T(82, 330, 'http://', { size: 14.5, weight: 500, fill: c.text3 })}
    ${T(134, 330, '192.168.3.52:3080', { size: 16, weight: 500, fill: c.text, ls: 0.1 })}
    <rect x="294" y="317" width="2" height="23" rx="1" fill="${c.brand}"/>
    <circle cx="332" cy="324" r="11" fill="${dark ? 'rgba(255,255,255,0.08)' : 'rgba(22,33,44,0.06)'}"/>
    ${icon('close', c.text2, 325.6, 317.6, 12.8)}
    ${T(40, 377, '同一 Wi-Fi 下，输入电脑的局域网 IP 与端口', { size: 12, weight: 400, fill: c.text3 })}
    ${primaryButton(dark, 40, 397, 310, 52, '申请配对')}
    ${icon('shield', c.brandText, 41, 472, 17)}
    ${T(64, 479, '配对码由电脑端 DSH 生成；请你核对后，', { size: 12.5, weight: 400, fill: c.text2 })}
    ${T(64, 498, '在电脑上批准。', { size: 12.5, weight: 400, fill: c.text2 })}
  </g>`;
}

function guideCard(dark) {
  const c = C(dark);
  const steps = [
    '在电脑上打开 DSH 的「远程连接」',
    '让电脑与手机连接同一个 Wi-Fi',
    '输入电脑的局域网地址，申请配对',
  ];
  let s = `<g>
    <rect x="20" y="535" width="350" height="157" rx="16" fill="${c.card}" stroke="${c.hairlineOnCard}" stroke-width="1" filter="url(#cardShadow)"/>
    ${T(40, 566, '开始之前', { size: 13.5, weight: 700, fill: c.text, ls: 0.2 })}
    ${T(334, 566, '详细说明', { size: 12.5, weight: 500, fill: c.brandText, anchor: 'end' })}
    ${icon('chevron-right', c.brandText, 337, 554.5, 15)}`;
  steps.forEach((t, i) => {
    const cy = 596 + i * 34;
    s += `<circle cx="51" cy="${cy}" r="11" fill="url(#guideBadge)" stroke="${dark ? '#1C4642' : '#CDEBE5'}" stroke-width="1"/>
      ${T(51, cy + 4.3, String(i + 1), { size: 11.5, weight: 700, fill: c.onTint, anchor: 'middle' })}
      ${T(72, cy + 5, t, { size: 13.5, weight: 400, fill: c.text })}`;
  });
  s += `</g>`;
  return s;
}

function recentCard(dark) {
  const c = C(dark);
  return `<g>
    <rect x="20" y="535" width="350" height="117" rx="16" fill="${c.card}" stroke="${c.hairlineOnCard}" stroke-width="1" filter="url(#cardShadow)"/>
    ${T(40, 566, '最近连接', { size: 13.5, weight: 700, fill: c.text, ls: 0.2 })}
    ${T(350, 566, '管理', { size: 12.5, weight: 500, fill: c.brandText, anchor: 'end' })}
    <rect x="40" y="580" width="46" height="46" rx="14" fill="url(#guideBadge)" stroke="${dark ? '#1C4642' : '#CDEBE5'}" stroke-width="1"/>
    ${icon('desktop', c.brandText, 52, 592, 22)}
    ${T(98, 603, '192.168.3.52:3080', { size: 15, weight: 500, fill: c.text, ls: 0.1 })}
    ${T(98, 623, '上次连接 · 今天 14:32', { size: 12, weight: 400, fill: c.text3 })}
    <rect x="270" y="586" width="82" height="38" rx="19" fill="${c.brandTint}" stroke="${dark ? 'rgba(95,224,207,0.25)' : 'rgba(10,127,116,0.14)'}" stroke-width="1"/>
    ${T(311, 610.5, '重新连接', { size: 12.5, weight: 500, fill: c.onTint, anchor: 'middle', ls: 0.2 })}
    ${T(195, 682, '换一台电脑？在上方输入新的地址。', { size: 12.5, weight: 400, fill: c.text3, anchor: 'middle' })}
  </g>`;
}

function homeFooter(dark) {
  const c = C(dark);
  return `<g>
    ${T(195, 726, '仅在同一局域网内连接，不经过云端中转', { size: 12, weight: 400, fill: c.text3, anchor: 'middle', ls: 0.3 })}
    ${icon('lock', c.brandText, 155, 746, 13)}
    ${T(174, 757.5, '隐私与安全', { size: 12.5, weight: 500, fill: c.brandText, ls: 0.3 })}
  </g>`;
}

function homeScreen(dark, variant = 'guide') {
  const body = `${homeBar(dark)}${hero(dark)}${connectCard(dark)}${variant === 'recent' ? recentCard(dark) + homeFooter(dark) : guideCard(dark) + homeFooter(dark)}`;
  return wrapScreen(dark, body, variant === 'recent' ? 'DSH Remote · 首页（最近连接）' : 'DSH Remote · 首页（首次使用）');
}

/* ================================================================== */
/* 02 · WAITING FOR APPROVAL                                          */
/* ================================================================== */

function codePlate(dark, { codeA = 'K7M2', codeB = '9Q4X' } = {}) {
  const c = C(dark);
  const softShadow = '<filter id="plateShadow" x="-25%" y="-25%" width="150%" height="170%"><feDropShadow dx="0" dy="18" stdDeviation="20" flood-color="#05101C" flood-opacity="0.36"/></filter>';
  let s = `<defs>${softShadow}</defs>`;
  if (dark) {
    s += `<ellipse cx="195" cy="356" rx="186" ry="144" fill="#1C6B64" opacity="0.30" filter="url(#softBlur)"/>`;
  }
  s += `<g filter="url(#plateShadow)"><rect x="24" y="242" width="342" height="224" rx="32" fill="url(#codeFill)"/></g>`;
  s += plateDecoration(dark, 24, 242, 342, 224, 32);
  s += `<rect x="24.6" y="242.6" width="340.8" height="222.8" rx="31.5" fill="none" stroke="${dark ? 'rgba(190,235,255,0.16)' : 'rgba(190,225,255,0.14)'}" stroke-width="1.2"/>`;
  // top labels
  s += T(52, 278, '配对码', { size: 12.5, weight: 500, fill: c.onInkMuted, ls: 2 });
  s += `<rect x="273" y="257.5" width="82" height="28" rx="14" fill="rgba(255,196,107,0.12)" stroke="rgba(255,196,107,0.30)" stroke-width="1"/>`;
  s += liveDot(289, 271.5, 2.9, c.ember);
  s += T(299.5, 276, '等待批准', { size: 12, weight: 500, fill: '#FFD9A6', ls: 0.3 });
  // code: two equal groups, 4 characters each
  s += `<text x="123.5" y="355" text-anchor="middle" font-family="'Noto Sans SC','HarmonyOS Sans',sans-serif" font-size="44" font-weight="700" letter-spacing="5" fill="#F4FBFF">${esc(codeA)}</text>`;
  s += `<text x="271" y="355" text-anchor="middle" font-family="'Noto Sans SC','HarmonyOS Sans',sans-serif" font-size="44" font-weight="700" letter-spacing="5" fill="#F4FBFF">${esc(codeB)}</text>`;
  s += T(195, 399.5, '请与电脑端显示的配对码逐位核对', { size: 12.5, weight: 400, fill: c.onInkMuted, anchor: 'middle', ls: 0.5 });
  s += `<line x1="52" y1="417" x2="338" y2="417" stroke="rgba(190,225,255,0.12)" stroke-width="1"/>`;
  // countdown + source IP
  s += icon('clock', c.onInkMuted, 52, 431, 14.5);
  s += T(73, 442.5, '有效期还剩', { size: 12.5, weight: 400, fill: c.onInkMuted });
  s += T(145, 442.5, '04:32', { size: 13.5, weight: 700, fill: c.onInk, ls: 0.6 });
  s += T(338, 442.5, '来源 IP  192.168.3.36', { size: 11.5, weight: 400, fill: c.onInkMuted, anchor: 'end', ls: 0.2 });
  // progress: 272s / 300s ≈ 90.7%
  s += `<rect x="52" y="452" width="286" height="3" rx="1.5" fill="rgba(255,255,255,0.12)"/>`;
  s += `<rect x="52" y="452" width="259.5" height="3" rx="1.5" fill="url(#barFill)"/>`;
  return s;
}

function waitingInner(dark) {
  const c = C(dark);
  return `<g>
    ${titleBar(dark, '等待批准', { right: 'help' })}
    ${liveDot(145.5, 118, 2.8, c.brand)}
    ${T(155, 122.5, '配对申请已发送', { size: 12.5, weight: 500, fill: c.brandText, ls: 0.6 })}
    ${T(195, 167, '等待你在电脑上批准', { size: 24, weight: 700, fill: c.text, anchor: 'middle', ls: 0.4 })}
    ${T(195, 203, '打开电脑端 DSH 的「远程连接」页，', { size: 14, weight: 400, fill: c.text2, anchor: 'middle' })}
    ${T(195, 225, '核对配对码后点击「批准」。', { size: 14, weight: 400, fill: c.text2, anchor: 'middle' })}
    ${codePlate(dark)}
    ${T(184, 512, '在电脑上找不到这条申请？', { size: 13, weight: 500, fill: c.brandText, anchor: 'middle' })}
    ${icon('chevron-right', c.brandText, 267, 500.5, 15)}
    ${T(195, 562, '批准后会自动进入 DSH，无需在此页面操作。', { size: 12.5, weight: 400, fill: c.text3, anchor: 'middle', ls: 0.2 })}
    ${outlineButton(dark, 24, 682, 342, 48, '取消申请')}
    ${icon('refresh', c.brandText, 136, 744, 16)}
    ${T(158, 757, '重新申请配对码', { size: 14, weight: 500, fill: c.brandText, ls: 0.2 })}
  </g>`;
}

function waitingScreen(dark) {
  return wrapScreen(dark, waitingInner(dark), 'DSH Remote · 等待配对');
}

/* ================================================================== */
/* 03 · APPROVED → ENTERING                                           */
/* ================================================================== */

function approvedScreen(dark) {
  const c = C(dark);
  const cx = 195;
  const cy = 312;
  const defs = `<defs>
    <radialGradient id="appHalo" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${dark ? '#45DDCC' : '#35C8B8'}" stop-opacity="${dark ? 0.30 : 0.18}"/>
      <stop offset="0.6" stop-color="${dark ? '#2BA99E' : '#35C8B8'}" stop-opacity="${dark ? 0.10 : 0.07}"/>
      <stop offset="1" stop-color="${dark ? '#2BA99E' : '#35C8B8'}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="appEmber" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#FFC46B" stop-opacity="0.50"/>
      <stop offset="0.55" stop-color="#FFA63F" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#FFA63F" stop-opacity="0"/>
    </radialGradient>
  </defs>`;
  const arcs = twinArcs({
    cx, cy, r: 64, strokeW: 11, gap: 17, rotate: -28,
    a1: dark ? '#E4FFFB' : '#0A8A7E',
    a2: dark ? '#5FE0CF' : '#2FC9B7',
    b1: dark ? '#8FF3E6' : '#138E82',
    b2: dark ? '#2BB6A8' : '#63DFD0',
    idPrefix: 'appr',
  });
  const inner = `<g>
    ${defs}
    <ellipse cx="${cx}" cy="${cy}" rx="170" ry="170" fill="url(#appHalo)"/>
    <circle cx="${cx}" cy="${cy}" r="102" fill="none" stroke="${dark ? 'rgba(127,240,223,0.22)' : 'rgba(10,127,116,0.18)'}" stroke-width="1.2" stroke-dasharray="1 8" stroke-linecap="round"/>
    <circle cx="${cx}" cy="${cy}" r="86" fill="none" stroke="${dark ? 'rgba(127,240,223,0.10)' : 'rgba(10,127,116,0.08)'}" stroke-width="1"/>
    ${arcs}
    <circle cx="${cx}" cy="${cy}" r="50" fill="url(#appEmber)"/>
    ${emberDot(cx, cy, 28, 'apprE')}
    <path d="M183.6 314l8.2 8.2 15.8-16.8" fill="none" stroke="#3A2408" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
    <!-- eyebrow -->
    ${icon('check-circle', c.brandText, 155, 90, 16)}
    ${T(176, 102.5, '配对完成', { size: 12.5, weight: 500, fill: c.brandText, ls: 1.8 })}
    ${T(195, 486, '已获批准', { size: 24, weight: 700, fill: c.text, anchor: 'middle', ls: 1.2 })}
    ${T(173, 523, '正在进入 DSH', { size: 15, weight: 400, fill: c.text2, anchor: 'middle', ls: 0.2 })}
    <circle cx="230" cy="518" r="2.3" fill="${c.brand}" opacity="0.95"/>
    <circle cx="240" cy="518" r="2.3" fill="${c.brand}" opacity="0.55"/>
    <circle cx="250" cy="518" r="2.3" fill="${c.brand}" opacity="0.25"/>
    <!-- host chip -->
    <rect x="110" y="552" width="170" height="36" rx="18" fill="${c.glassButton}" stroke="${c.medallionBorder}" stroke-width="1"/>
    ${liveDot(128, 570, 3.2, c.brand)}
    ${T(140, 574.5, '192.168.3.52:3080', { size: 13, weight: 500, fill: c.text, ls: 0.1 })}
    <rect x="129" y="634" width="132" height="3" rx="1.5" fill="${dark ? 'rgba(127,240,223,0.16)' : 'rgba(10,127,116,0.14)'}"/>
    <rect x="131" y="634" width="46" height="3" rx="1.5" fill="url(#barFill)"/>
    ${T(195, 771, '首次载入可能需要一点时间，请保持页面开启。', { size: 12.5, weight: 400, fill: c.text3, anchor: 'middle', ls: 0.2 })}
  </g>`;
  return wrapScreen(dark, inner, 'DSH Remote · 已获批准');
}

/* ================================================================== */
/* 04 · SESSION SHELL (ArkWeb placeholder)                            */
/* ================================================================== */

function sessionScreen(dark = false) {
  const c = C(dark);
  const inner = `<g>
    ${titleBar(dark, '192.168.3.52:3080', { right: 'more', titleSize: 14.5 })}
    <line x1="0" y1="100" x2="390" y2="100" stroke="${c.divider}" stroke-width="1"/>
    <rect x="20" y="124" width="350" height="560" rx="20" fill="${c.card}" stroke="${c.border}" stroke-width="1.2" stroke-dasharray="5 6"/>
    ${icon('desktop', c.text3, 177, 312, 36)}
    ${T(195, 388, '官方 DSH Web', { size: 18, weight: 700, fill: c.text, anchor: 'middle', ls: 0.3 })}
    ${T(195, 415, 'ArkWeb 原样加载', { size: 14, weight: 500, fill: c.text2, anchor: 'middle', ls: 0.3 })}
    <rect x="133" y="438" width="124" height="28" rx="14" fill="${c.subtle}" stroke="${c.border}" stroke-width="1"/>
    ${T(195, 456.5, '占位示意 · 非官方界面', { size: 11, weight: 500, fill: c.text3, anchor: 'middle', ls: 0.2 })}
    ${T(195, 722, '此区域为壳层占位示意，实际内容由电脑端', { size: 12, weight: 400, fill: c.text3, anchor: 'middle' })}
    ${T(195, 741, 'DSH Web 原样提供，应用不修改其界面与流程。', { size: 12, weight: 400, fill: c.text3, anchor: 'middle' })}
  </g>`;
  return wrapScreen(dark, inner, 'DSH Remote · 会话容器壳层示意');
}

/* ================================================================== */
/* 05 · SETTINGS                                                      */
/* ================================================================== */

function rowDivider(y, dark) {
  return `<line x1="44" y1="${y}" x2="348" y2="${y}" stroke="${C(dark).divider}" stroke-width="1"/>`;
}

function toggleOn(dark, x, y) {
  const c = C(dark);
  return `<g>
    <rect x="${x}" y="${y}" width="48" height="28" rx="14" fill="${c.brand}"/>
    <circle cx="${x + 34}" cy="${y + 14}" r="10.5" fill="#FFFFFF"/>
  </g>`;
}

function settingsScreen(dark = false) {
  const c = C(dark);
  const card = (y, h) => `<rect x="20" y="${y}" width="350" height="${h}" rx="16" fill="${c.card}" stroke="${c.hairlineOnCard}" stroke-width="1" filter="url(#cardShadow)"/>`;
  const chevron = (x, y) => icon('chevron-right', c.text3, x, y, 16);
  let b = titleBar(dark, '设置');
  b += T(32, 120, '通用', { size: 12.5, weight: 500, fill: c.text3, ls: 0.8 });
  b += card(132, 184);
  b += T(44, 173, '外观', { size: 15, weight: 500, fill: c.text });
  b += T(328, 173, '跟随系统', { size: 13.5, weight: 400, fill: c.text3, anchor: 'end' });
  b += chevron(334, 161);
  b += rowDivider(196, dark);
  b += T(44, 233, '自动重连', { size: 15, weight: 500, fill: c.text });
  b += toggleOn(dark, 302, 207);
  b += rowDivider(260, dark);
  b += T(44, 297, '清除最近连接', { size: 15, weight: 500, fill: c.text });
  b += icon('trash', c.text3, 330, 283, 18);
  b += T(32, 350, '隐私与安全', { size: 12.5, weight: 500, fill: c.text3, ls: 0.8 });
  b += card(362, 128);
  b += T(44, 403, '配对与数据说明', { size: 15, weight: 500, fill: c.text });
  b += chevron(334, 391);
  b += rowDivider(426, dark);
  b += T(44, 459, '退出本机登录', { size: 15, weight: 500, fill: c.error });
  b += icon('logout', c.error, 330, 445, 18);
  b += T(32, 520, '关于', { size: 12.5, weight: 500, fill: c.text3, ls: 0.8 });
  b += card(532, 72);
  b += T(44, 573, '关于 DSH Remote', { size: 15, weight: 500, fill: c.text });
  b += T(328, 573, '1.0.0', { size: 13.5, weight: 400, fill: c.text3, anchor: 'end' });
  b += chevron(334, 561);
  b += T(32, 652, '外观仅影响 DSH Remote 的界面与网页容器深浅色；', { size: 12, weight: 400, fill: c.text3 });
  b += T(32, 671, 'DSH 页面内的主题以电脑端官方设置为准。', { size: 12, weight: 400, fill: c.text3 });
  b += T(195, 792, 'DSH Remote 1.0.0 · 独立第三方客户端', { size: 12, weight: 400, fill: c.text3, anchor: 'middle', ls: 0.2 });
  return wrapScreen(dark, b, 'DSH Remote · 设置');
}

/* ================================================================== */
/* 06 · EXPIRED (waiting edge state)                                  */
/* ================================================================== */

function expiredScreen(dark = false) {
  const c = C(dark);
  let b = titleBar(dark, '配对未完成', { right: 'help' });
  b += `<circle cx="195" cy="188" r="46" fill="${c.warningBg}" stroke="${c.warningBorder}" stroke-width="1"/>`;
  b += icon('clock', c.warning, 179, 172, 32);
  b += T(195, 282, '申请已失效', { size: 24, weight: 700, fill: c.text, anchor: 'middle', ls: 0.6 });
  b += T(195, 316, '配对码可能已过期，或电脑端 DSH 已重启。', { size: 14, weight: 400, fill: c.text2, anchor: 'middle' });
  b += T(195, 338, '请重新申请，电脑端会生成新的配对码。', { size: 14, weight: 400, fill: c.text2, anchor: 'middle' });
  b += `<rect x="24" y="374" width="342" height="112" rx="16" fill="${c.card}" stroke="${c.hairlineOnCard}" stroke-width="1" filter="url(#cardShadow)"/>`;
  b += T(46, 408, '本次申请', { size: 12.5, weight: 500, fill: c.text3, ls: 0.8 });
  b += T(46, 438, '192.168.3.52:3080', { size: 15, weight: 500, fill: c.text });
  b += T(46, 462, '配对码已失效，无法再用于批准', { size: 12, weight: 400, fill: c.text3 });
  b += `<rect x="274" y="394" width="72" height="28" rx="14" fill="${c.warningBg}" stroke="${c.warningBorder}" stroke-width="1"/>`;
  b += T(310, 412.5, '已失效', { size: 12, weight: 500, fill: c.warning, anchor: 'middle', ls: 0.4 });
  b += primaryButton(dark, 24, 676, 342, 52, '重新申请');
  b += outlineButton(dark, 24, 742, 342, 48, '返回首页');
  b += T(195, 640, '重新申请后，请再次在电脑端核对新的配对码。', { size: 12.5, weight: 400, fill: c.text3, anchor: 'middle' });
  return wrapScreen(dark, b, 'DSH Remote · 配对已失效');
}

/* ================================================================== */
/* Write screens + mesh backgrounds                                   */
/* ================================================================== */

const screenFiles = {
  'mockups/home-light.svg': homeScreen(false, 'guide'),
  'mockups/home-dark.svg': homeScreen(true, 'guide'),
  'mockups/home-recent-light.svg': homeScreen(false, 'recent'),
  'mockups/waiting-light.svg': waitingScreen(false),
  'mockups/waiting-dark.svg': waitingScreen(true),
  'mockups/approved-light.svg': approvedScreen(false),
  'mockups/approved-dark.svg': approvedScreen(true),
  'mockups/session-light.svg': sessionScreen(false),
  'mockups/settings-light.svg': settingsScreen(false),
  'mockups/settings-dark.svg': settingsScreen(true),
  'mockups/expired-light.svg': expiredScreen(false),
};

for (const [rel, svg] of Object.entries(screenFiles)) writeAsset(rel, svg);

// Mesh backgrounds (390 x 844 design grid; export at 3x for phones).
for (const dark of [false, true]) {
  const mode = dark ? 'dark' : 'light';
  const bg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
${mesh(dark)}
</svg>
`;
  writeAsset(`backgrounds/bg-mesh-${mode}.svg`, bg);
}

console.log('mockup screens + mesh backgrounds written:', Object.keys(screenFiles).length);
