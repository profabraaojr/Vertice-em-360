// Iluminação: em pontos sorteados de cada mapa, quanto um adversário a 9 m se destaca do fundo e quão escuro ele fica.
// uso: node tests/visibilidade.cjs [mapas separados por vírgula] [pontos] [mínimo aceito]
const { abrir } = require('./lib.cjs');
const mapas = (process.argv[2] || 'ferrugem,noite,selva,ruinas').split(','), pontos = Number(process.argv[3] || 24), minimo = Number(process.argv[4] || 0);
(async () => {
  const s = await abrir({ viewport: { width: 320, height: 240 } });
  let ok = true;
  for (const map of mapas) {
    const r = await s.page.evaluate(async ([map, pontos]) => {
      const cor = await import('/js/cor.js');
      const T = window.T, a = T.app; let k = 9; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
      T.start({ map, seed: 101, mode: 'ffa', bots: 1, botsShoot: false }); await a.map.ready;
      const g = T.g, m = a.map, rows = m.plan.rows, W = (x) => x * 2 - m.half + 1, b = g.bots[0], cam = a.camera, R = a.renderer, gl = R.getContext();
      b.update = () => {}; g.player.spawnProtect = 0;
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, img = () => { R.shadowMap.autoUpdate = true; R.clear(); R.render(a.scene, cam); const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
      const lum = (p, i) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2], out = [];
      for (let t = 0; out.length < pontos && t < 4000; t++) {
        const x = 1 + Math.floor(rnd() * 50), y = 1 + Math.floor(rnd() * 50), an = rnd() * 6.283, X = W(x), Z = W(y), ex = X + Math.sin(an) * 9, ez = Z + Math.cos(an) * 9;
        const cx = Math.floor((ex + m.half) / 2), cy = Math.floor((ez + m.half) / 2);
        const dentro = rows[y] && rows[y][x] === ',';
        if (!m.walk[y][x] || !m.walk[cy] || !m.walk[cy][cx] || 'vxXTKbo'.includes(rows[y][x])) continue;
        if (out.length % 2 === 0 && !dentro && t < 2500 && map !== 'selva') continue; // metade dos pontos dentro de prédio
        if (![0.5, 1.1, 1.6].every((q) => g.world.clear(ex, 1.6, ez, X, q, Z))) continue;
        b.spawnAt(X, Z, rnd() * 6.283); b.model.root.visible = true; T.run(0.04);
        cam.fov = 16; cam.aspect = w / h; cam.updateProjectionMatrix(); cam.position.set(ex, 1.6, ez); cam.lookAt(X, 0.95, Z); cam.updateMatrixWorld(); m.followSun(cam, false);
        R.toneMappingExposure = m.exposure;
        const par = () => { b.model.root.visible = true; const x = img(); b.model.root.visible = false; const y = img(); b.model.root.visible = true; return [x, y]; };
        // o mesmo ponto sem e com a correção de cor do mapa
        cor.setGrade(''); const [com0, sem0] = par(); cor.setGrade(m.def.theme); const [com, sem] = par();
        const bg = a.scene.background, fog = a.scene.fog, vis = a.scene.children.map((o) => o.visible);
        a.scene.background = new bg.constructor(0xff00ff); a.scene.fog = null; m.root.visible = false; g.player.model && (g.player.model.root.visible = false);
        const mk = img(); a.scene.background = bg; a.scene.fog = fog; a.scene.children.forEach((o, i) => { o.visible = vis[i]; });
        const M = [mk[0], mk[1], mk[2]];
        let n = 0, d = 0, d0 = 0, lc = 0, lf = 0;
        for (let i = 0; i < mk.length; i += 4) {
          if (Math.abs(mk[i] - M[0]) + Math.abs(mk[i + 1] - M[1]) + Math.abs(mk[i + 2] - M[2]) < 12) continue;
          d0 += (com0[i] - sem0[i]) ** 2 + (com0[i + 1] - sem0[i + 1]) ** 2 + (com0[i + 2] - sem0[i + 2]) ** 2;
          n++; lc += lum(com, i); lf += lum(sem, i); d += (com[i] - sem[i]) ** 2 + (com[i + 1] - sem[i + 1]) ** 2 + (com[i + 2] - sem[i + 2]) ** 2;
        }
        if (n < 300) continue;
        out.push({ x, y, an: +an.toFixed(3), dentro, contraste: +Math.sqrt(d / n / 3).toFixed(1), semCor: +Math.sqrt(d0 / n / 3).toFixed(1), corpo: +(lc / n).toFixed(1), fundo: +(lf / n).toFixed(1) });
      }
      return out;
    }, [map, pontos]);
    const q = (f, p) => { const v = r.map(f).sort((x, y) => x - y); return v[Math.min(v.length - 1, Math.floor(v.length * p))]; };
    const pior = q((o) => o.contraste, 0.1), corpoPior = q((o) => o.corpo, 0.1);
    console.log(map.padEnd(9), JSON.stringify({ pontos: r.length, contraste: { pior10: pior, mediana: q((o) => o.contraste, 0.5) }, corSobreOriginal: { pior10: +q((o) => o.contraste / o.semCor, 0.1).toFixed(2), mediana: +q((o) => o.contraste / o.semCor, 0.5).toFixed(2) }, luzNoCorpo: { pior10: corpoPior, mediana: q((o) => o.corpo, 0.5) }, luzNoFundo: { pior10: q((o) => o.fundo, 0.1), mediana: q((o) => o.fundo, 0.5) }, malVistos: r.filter((o) => o.contraste < 15).length }));
    console.log('  piores', JSON.stringify(r.slice().sort((x, y) => x.contraste - y.contraste).slice(0, 3)));
    if (q((o) => o.contraste / o.semCor, 0.5) < 0.97) { ok = false; console.log('FALHA a correção de cor esconde o adversário'); }
    if (minimo && pior < minimo) { ok = false; console.log('FALHA contraste abaixo de', minimo); }
  }
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 2));
  await s.fechar();
  process.exit(ok && !s.errors.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
