// Percorre as telas em vários tamanhos; aponta texto cortado, elementos fora da tela e letra miúda.
// Capturas em $CAPTURAS (se definido).
const { abrir } = require('./lib.cjs');
const SIZES = {
  'pc-1920x1080': { viewport: { width: 1920, height: 1080 } },
  'pc-1366x768': { viewport: { width: 1366, height: 768 } },
  'celular-deitado': { device: 'Pixel 7 landscape', query: '?touch' },
  'celular-estreito': { device: 'iPhone SE landscape', query: '?touch' },
  'celular-em-pe': { device: 'Pixel 7', query: '?touch' },
};
const SCREENS = ['main', 'play', 'story', 'training', 'miras', 'coop', 'loadout', 'profile', 'ranking', 'settings', 'controls', 'install', 'ctl-editor', 'campaign', 'pause', 'hud', 'hud-story', 'end-ffa', 'end-story-fail'];
function scan() {
  const W = innerWidth, H = innerHeight, bad = [];
  const scrollable = (e) => { for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return p; } return null; };
  for (const e of document.querySelectorAll('body *')) {
    if (!e.checkVisibility || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const text = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    const isCtl = /^(BUTTON|INPUT|SELECT)$/.test(e.tagName);
    if (!text && !isCtl) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height) continue;
    const name = `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : ''} "${(text || e.value || '').slice(0, 30)}"`;
    if (text && parseFloat(s.fontSize) < 10) bad.push(`miúdo ${s.fontSize} ${name}`);
    if (text && e.scrollWidth > e.clientWidth + 2 && s.overflowX === 'hidden' && s.textOverflow !== 'ellipsis' && e.clientWidth > 4) bad.push(`cortado ${name}`);
    const box = scrollable(e);
    if (!box && (r.right > W + 2 || r.left < -2 || r.bottom > H + 2 || r.top < -2)) bad.push(`fora da tela ${name}`);
    if (box && (r.right > box.getBoundingClientRect().right + 2) && getComputedStyle(box).overflowX !== 'auto') bad.push(`cortado na lateral ${name}`);
    if (isCtl && /celular/.test(window.__size) && e.type !== 'range' && e.type !== 'checkbox' && e.type !== 'color' && (r.height < 32)) bad.push(`alvo baixo ${Math.round(r.height)}px ${name}`);
  }
  return [...new Set(bad)];
}
(async () => {
  const only = process.argv[2];
  for (const [size, opt] of Object.entries(SIZES)) {
    if (only && size !== only) continue;
    const s = await abrir(opt);
    await s.page.evaluate((n) => { window.__size = n; }, size);
    for (const scr of SCREENS) {
      try {
        await s.page.evaluate((scr) => {
          const T = window.T, a = T.app, m = a.menu;
          if (a.game.active || a.state !== 'menu') a.quitToMenu();
          if (scr === 'pause') { T.start({ bots: 3 }); T.run(0.3); a.pause(); }
          else if (scr === 'hud') { T.start({ bots: 7, mode: 'team' }); T.run(8); if (a.touchUI) a.touchUI.sync(a.game); }
          else if (scr === 'hud-story') { T.start({ mode: 'story', mission: 'm1', intro: false }); T.run(3); if (a.touchUI) a.touchUI.sync(a.game); }
          else if (scr === 'end-ffa') { T.start({ bots: 7, timeLimit: 0.05 }); T.run(20, () => !a.game.active); }
          else if (scr === 'end-story-fail') { T.start({ mode: 'story', mission: 'm2', map: 'noite', intro: false }); a.game.story.fail('O tempo acabou: o artefato detonou.'); T.run(12, () => !a.game.active); }
          else if (scr !== 'main') { m.reset('screen-main'); m.action(scr); }
          document.querySelector('#toast').classList.remove('show');
        }, scr);
        await s.page.waitForTimeout(450);
        const bad = await s.page.evaluate(scan);
        if (bad.length) console.log(`[${size}] ${scr}: ${bad.length} → ${bad.slice(0, 6).join(' ; ')}`);
        if (process.env.CAPTURAS) await s.page.screenshot({ path: `${process.env.CAPTURAS}/${size}_${scr}.png` });
      } catch (e) { console.log(`[${size}] ${scr}: ERRO ${e.message.split('\n')[0]}`); }
    }
    console.log(`[${size}] erros de execução: ${s.errors.length} ${[...new Set(s.errors)].slice(0, 3).join(' | ')}`);
    await s.fechar();
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
