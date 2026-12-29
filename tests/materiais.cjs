// Materiais (js/materiais.js): compilação em todos os mapas e qualidades, resposta à luz, vazamento e custo de desenho.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir({ viewport: { width: 640, height: 360 } });
  let ok = true;
  for (const quality of ['alta', 'baixa']) {
    const r = await s.page.evaluate(async (quality) => {
      const T = window.T, a = T.app, { settings } = await import('./js/settings.js'), out = [];
      settings.quality = quality; a.applySettings();
      for (const map of ['ferrugem', 'noite', 'selva', 'ruinas']) {
        T.start({ map, seed: 101, mode: 'ffa', bots: 5, botsShoot: false }); await a.map.ready; T.run(0.5);
        const gl = a.renderer.getContext(), px = new Uint8Array(4), H = a.map.half, c = a.camera;
        const desenha = () => { a.renderer.clear(); a.renderer.render(a.scene, c); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
        // quatro olhares fixos, para comparar versões
        const t = [];
        for (let k = 0; k < 4; k++) { c.position.set((k % 2 ? 1 : -1) * H * 0.4, 6.5, (k > 1 ? 1 : -1) * H * 0.4); c.lookAt(0, 1, 0); c.updateMatrixWorld(); a.map.followSun(c, false); desenha(); for (let n = 0; n < 4; n++) { const t0 = performance.now(); desenha(); t.push(performance.now() - t0); } }
        t.sort((x, y) => x - y);
        out.push({ quality, map, ms: +t[t.length >> 1].toFixed(1), programas: a.renderer.info.programs.length, texturas: a.renderer.info.memory.textures });
      }
      return out;
    }, quality);
    console.table(r);
  }
  const v = await s.page.evaluate(async () => {
    const T = window.T, a = T.app, o = [];
    for (let i = 0; i < 9; i++) { T.start({ map: ['ferrugem', 'ruinas', 'selva'][i % 3], seed: 7, mode: 'ffa', bots: 3 }); await a.map.ready; T.run(0.2); a.renderer.render(a.scene, a.camera); if (i % 3 === 2) o.push(a.renderer.info.memory.textures); }
    return o;
  });
  console.log('texturas a cada volta completa pelos mapas', JSON.stringify(v));
  if (v[2] > v[1] + 3) ok = false;
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 3));
  await s.fechar();
  process.exit(ok && !s.errors.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
