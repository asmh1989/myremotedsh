/**
 * Builds the HTML review boards that present the mockups side by side.
 * They reference the PNG mockups relatively; render with render-png.mjs.
 */
import { writeAsset } from './lib.mjs';

const BRAND_LIGHT = '../brand/brand-mark-light.png';
const BRAND_DARK = '../brand/brand-mark-dark.png';

function page({ dark, secondary }) {
  const t = dark
    ? { bg: '#0A1118', text: '#F2F5F8', text2: '#B0BCC8', text3: '#8E9AA8', accent: '#7BEBDD', line: 'rgba(255,255,255,0.10)', card: 'rgba(255,255,255,0.04)' }
    : { bg: '#E8EDF2', text: '#16212C', text2: '#55616F', text3: '#5F6B79', accent: '#08766C', line: 'rgba(22,33,44,0.10)', card: 'rgba(255,255,255,0.55)' };
  const theme = dark ? 'dark' : 'light';
  const screens = secondary
    ? [
        { img: 'home-recent-light', n: '04', title: '首页 · 最近连接', desc: '成功配对后，“开始之前”替换为最近连接。<br>重新连接复用本机登录态；失效时重新申请配对。' },
        { img: 'session-light', n: '05', title: 'DSH 会话 · 壳层示意', desc: 'ArkWeb 原样加载官方 DSH Web，不改 DOM、不注入脚本。<br>中心虚线区域为占位，不代表官方界面。' },
        { img: 'settings-light', n: '06', title: '设置', desc: '分组列表：外观、自动重连、清除最近连接、<br>隐私与安全、关于、退出本机登录。' },
        { img: 'expired-light', n: '07', title: '等待配对 · 已失效', desc: '状态统一写“已失效”，不武断归因；<br>重新申请会生成新的配对码。' },
      ]
    : [
        { img: `home-${theme}`, n: '01', title: '首页 · 首次使用', desc: '输入电脑的局域网地址 → 申请配对。<br>首启显示三步指引，成功后替换为“最近连接”。' },
        { img: `waiting-${theme}`, n: '02', title: '等待配对', desc: '配对码来自官方 pairing/request 响应，8 位 4+4 展示。<br>只在电脑端「远程连接」页核对并批准；无二维码、无批准/拒绝。' },
        { img: `approved-${theme}`, n: '03', title: '获批 → 进入 DSH', desc: '同频环合环，灯火点亮。<br>约 700–900 ms 后自动进入；此期间忽略返回。' },
      ];
  const w = secondary ? 1384 : 1330;
  const h = secondary ? 1000 : 1220;
  const swipeW = secondary ? 300 : 390;
  const swipeH = secondary ? 649 : 844;
  const top = secondary ? 166 : 190;
  const gap = secondary ? 24 : 24;
  const pad = 56;
  const items = screens.map((s) => `
      <div style="width:${swipeW}px;flex:0 0 ${swipeW}px">
        <img src="../mockups/${s.img}.png" alt="${s.title}" style="width:${swipeW}px;height:${swipeH}px;border-radius:${secondary ? 22 : 28}px;display:block;box-shadow:0 26px 64px rgba(3,10,18,${dark ? 0.62 : 0.20}), 0 2px 8px rgba(3,10,18,${dark ? 0.4 : 0.08}), 0 0 0 1px ${t.line}">
        <div style="margin-top:${secondary ? 14 : 16}px;display:flex;align-items:baseline;gap:10px">
          <span style="font:700 11.5px/1 'Noto Sans SC',sans-serif;color:${t.accent};letter-spacing:1.4px">${s.n}</span>
          <span style="font:700 ${secondary ? 14 : 16}px/1.3 'Noto Sans SC',sans-serif;color:${t.text}">${s.title}</span>
        </div>
        <div style="margin-top:${secondary ? 6 : 7}px;font:400 ${secondary ? 11.5 : 12.5}px/1.65 'Noto Sans SC',sans-serif;color:${t.text2}">${s.desc}</div>
      </div>`).join('');
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>DSH Remote · 同频 / In Tune</title>
<style>
  html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:${t.bg};}
  *{box-sizing:border-box;-webkit-font-smoothing:antialiased;}
</style></head>
<body>
  <div style="position:absolute;inset:0;background:
    radial-gradient(820px 540px at 92% -6%, ${dark ? 'rgba(27,212,190,0.16)' : 'rgba(110,223,210,0.30)'}, transparent 70%),
    radial-gradient(700px 560px at -4% 62%, ${dark ? 'rgba(53,93,255,0.12)' : 'rgba(150,184,255,0.20)'}, transparent 72%),
    radial-gradient(620px 420px at 62% 108%, ${dark ? 'rgba(255,179,92,0.05)' : 'rgba(255,215,160,0.12)'}, transparent 72%);"></div>
  <div style="position:absolute;inset:0;background-image:radial-gradient(${dark ? 'rgba(255,255,255,0.05)' : 'rgba(22,33,44,0.055)'} 1px, transparent 1px);background-size:24px 24px;opacity:.35"></div>

  <header style="position:absolute;left:${pad}px;right:${pad}px;top:34px;display:flex;align-items:center;justify-content:space-between">
    <div style="display:flex;align-items:center;gap:10px">
      <img src="${dark ? BRAND_DARK : BRAND_LIGHT}" width="34" height="34" alt="">
      <span style="font:700 18px/1 'Noto Sans SC',sans-serif;color:${t.text};letter-spacing:.2px">DSH Remote</span>
      <span style="font:500 11.5px/1 'Noto Sans SC',sans-serif;color:${t.text3};letter-spacing:2px;margin-left:6px">视觉设计稿</span>
    </div>
    <div style="font:500 11.5px/1 'Noto Sans SC',sans-serif;color:${t.text3};letter-spacing:1.5px">HARMONYOS 7 · API 26 · 390 × 844 vp</div>
  </header>

  <div style="position:absolute;left:${pad}px;top:${secondary ? 78 : 84}px">
    <div style="font:700 11.5px/1 'Noto Sans SC',sans-serif;color:${t.accent};letter-spacing:2.4px">${secondary ? '其余关键界面 · 状态与壳层' : '设计概念 · 同频 / IN TUNE'}</div>
    <div style="margin-top:9px;font:700 ${secondary ? 30 : 36}px/1.2 'Noto Sans SC',sans-serif;color:${t.text};letter-spacing:-0.4px">${secondary ? '状态、壳层与设置，也保持同一种光。' : '两条弧，一次核对，一扇进入 DSH 的门。'}</div>
    ${secondary ? '' : `<div style="margin-top:8px;font:400 13px/1.5 'Noto Sans SC',sans-serif;color:${t.text2}">夜航蓝为底，信标青为光，灯火暖点为“正在等待／已获批准”的唯一暖色焦点。克制、原生、不做过度装饰。</div>`}
  </div>

  <div style="position:absolute;left:${pad}px;top:${top}px;display:flex;gap:${gap}px">
    ${items}
  </div>

  <footer style="position:absolute;left:${pad}px;right:${pad}px;bottom:22px;display:flex;justify-content:space-between;align-items:center;gap:24px">
    <span style="font:400 11px/1.5 'Noto Sans SC',sans-serif;color:${t.text3}">DSH Remote 是独立的第三方客户端，与 DeepSeek 官方无隶属关系。设计稿仅作视觉指导，最终以 ArkUI 实现为准。</span>
    <span style="font:500 10.5px/1 'Noto Sans SC',sans-serif;color:${t.text3};letter-spacing:2px;white-space:nowrap">${secondary ? 'LIGHT · 390 × 844 vp' : dark ? 'DARK THEME' : 'LIGHT THEME'}</span>
  </footer>
</body></html>`;
}

writeAsset('overview/key-screens-light.html', page({ dark: false, secondary: false }));
writeAsset('overview/key-screens-dark.html', page({ dark: true, secondary: false }));
writeAsset('overview/secondary-screens-light.html', page({ dark: false, secondary: true }));
console.log('overview html boards written');
