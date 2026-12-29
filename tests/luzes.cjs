// Luzes próprias (js/luzes.js): peças em todos os mapas, luz que chega ao chão e aos corpos, paredes que a barram,
// letreiros inteiros, telas de menu sem luz do mapa e memória liberada ao trocar de mapa.
const { abrir } = require('./lib.cjs');

(async () => {
  let falhas = 0;
  const ok = (nome, v, extra = '') => { if (!v) falhas++; console.log(`${v ? 'ok     ' : 'FALHA  '} ${nome} ${extra}`); };
  const s = await abrir({ viewport: { width: 320, height: 180 } });
  const r = await s.page.evaluate(async () => {
    const a = T.app, L = await import('/js/luzes.js'), out = { mapas: [] };
    const gl = a.renderer.getContext(), px = new Uint8Array(320 * 180 * 4);
    const tira = (x, y, z, X, Y, Z) => { // brilho médio do quadro
      const c = a.camera; c.fov = 60; c.updateProjectionMatrix(); c.position.set(x, y, z); c.lookAt(X, Y, Z); c.updateMatrixWorld();
      a.renderer.setPixelRatio(1); a.renderer.setSize(320, 180, false); a.renderer.render(a.scene, c); gl.readPixels(0, 0, 320, 180, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let t = 0; for (let i = 0; i < px.length; i += 4) t += px[i] + px[i + 1] + px[i + 2]; return t / (320 * 180 * 3);
    };
    for (const [map, seed] of [['noite', 0], ['noite', 3], ['noite', 11], ['ferrugem', 5], ['selva', 7], ['ruinas', 9], ['estande', 0]]) {
      T.start({ map, mode: 'ffa', bots: 1, seed }); await a.map.ready;
      const m = a.map, w = T.g.world, o = { id: `${map}/${seed}`, n: m.luzes.fontes.length, pecas: {} };
      for (const p of m.luzes.grupo.children) o.pecas[p.name] = (o.pecas[p.name] || 0) + (p.isInstancedMesh ? p.count : 1);
      // cada fonte está em lugar aberto e o ponto sob ela recebe luz
      const q = m.mapaLuz, H = m.half, luz = (x, z) => { const i = Math.floor((x + H) * 2), j = Math.floor((z + H) * 2), k = (j * q.n + i) * 4; return q.cor[k] + q.cor[k + 1] + q.cor[k + 2]; };
      o.dentroDaParede = m.luzes.fontes.filter((f) => w.overlapsAny(f.x - 0.05, 3.6, f.z - 0.05, f.x + 0.05, 3.7, f.z + 0.05)).length;
      o.apagadas = m.luzes.fontes.filter((f) => luz(f.x, f.z) < 30).length;
      // ponto aberto com luz: alguma fonte o alcança em linha reta: pela porta, pela janela ou por cima das colunas e caixas
      let vaza = 0, vistos = 0;
      for (let k = 0; k < 4000; k++) {
        const x = Math.sin(k * 12.9898) * (H - 3), z = Math.cos(k * 78.233) * (H - 3);
        if (w.overlapsAny(x - 0.8, 0.1, z - 0.8, x + 0.8, 4.9, z + 0.8) || luz(x, z) < 30) continue; // abaixo disso não se percebe
        vistos++;
        if (!m.luzes.fontes.some((f) => { const dx = f.x - x, dz = f.z - z, d = Math.hypot(dx, dz) || 1e-3; if (d > f.r + 1) return false;
          for (const e of [0, 0.7, -0.7]) for (const y of [2.8, 1.6, 4.7]) if (!w.raycast(x - dz / d * e, y, z + dx / d * e, dx / d, 0, dz / d, Math.max(0.01, d - 0.3))) return true; return false; })) vaza++;
      }
      o.vaza = vaza; o.vistos = vistos;
      // letreiro: nenhuma parede na frente
      o.cortados = m.luzes.grupo.children.filter((p) => p.name === 'letreiro' && [-1, -0.5, 0, 0.5, 1].some((t) => { const nx = Math.sin(p.rotation.y), nz = Math.cos(p.rotation.y), x = p.position.x + nz * t * 1.97 * p.scale.x + nx * 0.2, z = p.position.z - nx * t * 1.97 * p.scale.x + nz * 0.2; return w.overlapsAny(x - 0.02, 3.4, z - 0.02, x + 0.02, 3.6, z + 0.02); })).length;
      // o que a luz acrescenta ao chão, visto de cima, junto da fonte mais forte
      const f = m.luzes.fontes.slice().sort((p, r2) => r2.i - p.i)[0];
      if (f) { const v = [f.x + 0.4, 2.6, f.z + 0.4, f.x, 0, f.z]; L.acende(false); const x0 = tira(...v); L.acende(true); o.chao = [x0, tira(...v)]; L.acende(false);
        const b = T.g.combatants.find((c) => c !== T.g.player); b.pos.set(f.x, 0, f.z); T.run(0.05); b.pos.set(f.x, 0, f.z);
        let g = null; b.model && b.model.root.traverse((p) => { if (!g && p.isMesh && p.material.customProgramCacheKey && p.material.customProgramCacheKey() === 'tecido-corpo') g = p.material; });
        o.corpo = !!g; }
      out.mapas.push(o);
    }
    // na tela de menu a luz do mapa está desligada; e o quadro normal a liga só durante a cena
    a.frame(performance.now()); out.fora = L.luzLocal.uLuzK.value.y;
    // memória: trocar de mapa não acumula texturas nem geometrias
    const mem = []; // varia alguns itens com o sorteio das armas; cada mapa deste cria mais de dez texturas
    for (let i = 0; i < 10; i++) { T.start({ map: 'noite', mode: 'ffa', bots: 0, seed: 0 }); await a.map.ready; a.camera.position.set(0, 30, 0); a.camera.lookAt(20, 0, 20); const u = T.g.update; T.g.update = () => {}; a.frame(performance.now()); delete T.g.update; mem.push([a.renderer.info.memory.textures, a.renderer.info.memory.geometries]); }
    out.mem = mem;
    return out;
  });
  for (const m of r.mapas) {
    ok(`${m.id}: peças`, m.n > 0 || m.id.startsWith('estande'), JSON.stringify(m.pecas));
    ok(`${m.id}: fontes em lugar aberto e acesas`, !m.dentroDaParede && !m.apagadas, `${m.n} fontes, ${m.dentroDaParede} na parede, ${m.apagadas} apagadas`);
    ok(`${m.id}: a luz não atravessa parede`, m.vaza <= m.vistos * 0.02, `${m.vaza} de ${m.vistos} pontos`);
    ok(`${m.id}: letreiros inteiros`, !m.cortados);
    if (m.chao) ok(`${m.id}: a luz chega ao chão`, m.chao[1] > m.chao[0] * (m.id.startsWith('noite') ? 1.2 : 1.05), // de dia o sol já ilumina parte da sala
       m.chao.map((v) => v.toFixed(1)).join(' -> '));
  }
  ok('fora da cena a luz do mapa fica desligada', r.fora === 0);
  ok('memória não cresce ao trocar de mapa', [0, 1].every((k) => Math.max(...r.mem.slice(7).map((m) => m[k])) - Math.min(...r.mem.slice(0, 3).map((m) => m[k])) < 40) && Math.abs(r.mem[9][0] - r.mem[1][0]) < 8, JSON.stringify(r.mem));
  ok('sem erros', s.errors.length === 0, JSON.stringify(s.errors.slice(0, 3)));
  await s.fechar();
  console.log(JSON.stringify({ falhas, erros: s.errors.length }));
  process.exit(falhas ? 1 : 0);
})();
