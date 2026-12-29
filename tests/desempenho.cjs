// Otimizações (js/desempenho.js): nada pode mudar na tela. Compara a sombra guardada com a refeita por inteiro
// e a lista de peças visíveis com o desenho de todas, em vários lugares; confere armas de longe e memória.
const { abrir } = require('./lib.cjs');
(async () => {
  const { page, errors, fechar } = await abrir({ viewport: { width: 320, height: 180 } });
  let falhas = 0;
  const ok = (n, c, x = '') => { if (!c) falhas++; console.log(`${c ? 'ok    ' : 'FALHA '}  ${n} ${typeof x === 'string' ? x : JSON.stringify(x)}`); };
  const r = await page.evaluate(async () => {
    const a = T.app, R = a.renderer, gl = R.getContext(), c = a.camera, o = { mapas: {} };
    const foto = () => { const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4); R.shadowMap.autoUpdate = true; R.clear(); R.render(a.scene, c); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p); return p; };
    const difere = (p, q) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 12) n++; return +(n / (p.length / 4) * 100).toFixed(2); };
    for (const map of ['selva', 'ferrugem', 'ruinas']) {
      T.start({ map, mode: 'ffa', bots: 3, seed: 0, botsShoot: false }); await a.map.ready; await Promise.all(T.g.bots.map((b) => b.model.whenReady));
      const m = a.map, L = m.lotes, sol = m.sun, n = m.ffaSpawns.length; L.leve = 1e9; // sem a troca de versão, só a falta de peça faz diferença
      T.g.update = () => {};
      for (let k = 0; k < 3; k++) { a.last = performance.now() - 16; a.frame(performance.now()); } foto(); // a luz do mapa assenta
      const e = o.mapas[map] = { sombra: 0, pecas: 0, visto: 0, total: L.total };
      for (let i = 0; i < 6; i++) {
        const p = m.ffaSpawns[(i * 61 + 5) % n], y = i * 1.9;
        c.fov = 75; c.updateProjectionMatrix(); c.position.set(p.x, 1.65, p.z); c.rotation.set(0, y, 0, 'YXZ'); c.updateMatrixWorld();
        m.followSun(c, false); L.pos.x = 1e9; L.tick(c); e.visto = Math.max(e.visto, L.vistos);
        // referência: o cenário inteiro redesenhado no mapa de sombras (a melhor de três: detalhes animados oscilam entre duas fotos)
        const pa = sol.userData.parado; let v = 100;
        for (let k = 0; k < 3 && v > 0.05; k++) {
          const g = foto();
          sol.userData.parado = null; m.root.add(pa); pa.traverse((q) => q.layers.set(6));
          v = Math.min(v, difere(g, foto()));
          m.root.remove(pa); pa.traverse((q) => q.layers.set(0)); sol.userData.parado = pa;
        }
        e.sombra = Math.max(e.sombra, v);
        // câmera gira e anda menos que o limite de atualização: nada pode faltar nas bordas
        c.position.x += 0.4; c.rotation.y += 0.045; c.updateMatrixWorld(); const antes = L.refeitas; L.tick(c); const parcial = foto(), manteve = L.refeitas === antes;
        const P = c.projectionMatrix.clone(); c.projectionMatrix.elements[0] *= 0.02; c.projectionMatrix.elements[5] *= 0.02; L.pos.x = 1e9; L.tick(c); c.projectionMatrix.copy(P);
        e.pecas = Math.max(e.pecas, difere(parcial, foto())); e.manteve = (e.manteve ?? true) && manteve; e.todas = Math.max(e.todas || 0, L.vistos);
      }
      delete T.g.update;
    }
    // arma: malha única de longe, peças de volta na recarga
    const b = T.g.bots[0], M = b.model, w = M.leve; b.alive = true; b.pos.set(0, 0, 0); b.near = false;
    const est = () => [M.simples, w.pecas.every((q) => q.visible), w.malha.layers.isEnabled(0)];
    c.position.set(4, 1.6, 0); c.fov = 75; M.constructor.eye.copy(c.position); M.constructor.zoom = 1; M.update(0, b); const perto = est();
    M.constructor.eye.set(40, 1.6, 0); M.update(0, b); const longe = est();
    // aproximar-se pela primeira vez não pode criar programas novos: seria um engasgo no meio da partida
    const mats = [...w.pecas, w.malha].map((q) => q.material); o.preparo = mats.filter((q) => R.properties.get(q).programs === undefined).length;
    const rl = b.weapon.reloading; b.weapon.reloading = 1; M.update(0, b); const recarga = est(); b.weapon.reloading = rl;
    const cx = (q) => { q.geometry.computeBoundingBox(); return q.geometry.boundingBox; }, B = cx(w.malha);
    o.arma = { perto, longe, recarga, pecas: w.pecas.length, comprimento: +(B.max.z - B.min.z).toFixed(2), nan: !w.malha.geometry.attributes.position.array.every(Number.isFinite) };
    let sombras = 0; M.root.traverse((q) => { if (q.isMesh && q.castShadow) sombras++; }); o.sombrasPorCorpo = sombras;
    // texturas: trocar de mapa não acumula
    const mem = []; for (let i = 0; i < 6; i++) { T.start({ map: i % 2 ? 'selva' : 'ruinas', mode: 'ffa', bots: 0, seed: 0 }); await a.map.ready; await new Promise((z) => setTimeout(z, 150)); a.scene.traverse((q) => { if (q.isMesh || q.isPoints) q.frustumCulled = false; }); const u = T.g.update; T.g.update = () => {}; for (let k = 0; k < 2; k++) { a.last = performance.now() - 16; a.frame(performance.now()); } T.g.update = u; mem.push(R.info.memory.textures); } o.mem = mem;
    o.gl = gl.getError();
    return o;
  });
  for (const [k, e] of Object.entries(r.mapas)) {
    ok(`${k}: sombra guardada igual à refeita por inteiro`, e.sombra <= 0.15, `${e.sombra}% dos pontos`);
    ok(`${k}: nenhuma peça some entre uma atualização e outra`, e.pecas <= 0.1 && e.manteve, `${e.pecas}% dos pontos`);
    ok(`${k}: só entram na conta as peças à vista`, e.visto < e.total * 0.75 && e.todas > e.visto, `até ${e.visto} de ${e.total}`);
  }
  ok('arma: peças de perto, malha única de longe, peças na recarga', r.arma.perto.join() === 'false,true,false' && r.arma.longe.join() === 'true,false,true' && r.arma.recarga.join() === 'false,true,false', r.arma);
  ok('arma de perto e de longe: materiais prontos antes de aparecer', r.preparo === 0, `${r.preparo} por preparar`);
  ok('arma: malha única com medida de arma', !r.arma.nan && r.arma.comprimento > 0.1 && r.arma.comprimento < 2.5);
  ok('sombra do corpo em poucas malhas', r.sombrasPorCorpo <= 12, `${r.sombrasPorCorpo}`);
  ok('texturas não se acumulam ao trocar de mapa', r.mem[5] <= r.mem[3] && r.mem[4] <= r.mem[2], r.mem.join(' '));
  ok('sem erro na placa de vídeo', r.gl === 0, `${r.gl}`);
  ok('sem erros', !errors.length, errors.slice(0, 3));
  console.log(JSON.stringify({ falhas, erros: errors.length }));
  await fechar(); process.exit(falhas ? 1 : 0);
})().catch((e) => { console.log('FALHA', e.message.slice(0, 600)); process.exit(1); });
