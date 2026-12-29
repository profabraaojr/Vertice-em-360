// Partículas (js/effects.js, js/fumaca.js): cada superfície solta o que deve, a fumaça abre e some, limites e custo de desenho.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir({ viewport: { width: 640, height: 360 } });
  const falhas = [];
  const conf = (n, ok, x = '') => { console.log(ok ? 'ok   ' : 'FALHA', n, x); if (!ok) falhas.push(n); };
  const r = await s.page.evaluate(async () => {
    const T = window.T, a = T.app, o = {}, e = a.effects, S = e.smoke, V = a.camera.position.constructor;
    const { settings } = await import('./js/settings.js');
    const desenha = () => { const gl = a.renderer.getContext(), px = new Uint8Array(4); a.renderer.clear(); a.renderer.render(a.scene, a.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    settings.quality = 'alta'; a.applySettings();
    T.start({ map: 'ferrugem', seed: 101, mode: 'ffa', bots: 0 }); await a.map.ready; T.run(0.3);
    const P = a.map.plan.rows; let q0 = null; // clareira de 5 x 5 casas
    for (let y = 3; y < 48 && !q0; y++) for (let x = 3; x < 48 && !q0; x++) { let livre = true; for (let j = -2; j < 3; j++) for (let i = -2; i < 3; i++) if (P[y + j][x + i] !== '.') livre = false; if (livre) q0 = { x: x * 2 - a.map.half + 1, z: y * 2 - a.map.half + 1 }; }
    const p = { x: q0.x, z: q0.z + 4 }, at = new V(q0.x, 0.001, q0.z), up = new V(0, 1, 0), lado = new V(0, 0, 1);
    const vivos = (q) => q.life.reduce((n, v) => n + (v > 0), 0);
    a.camera.position.set(p.x, 1.6, p.z); // perto: de longe o jogo solta menos partículas de propósito
    o.sup = {};
    for (const m of ['chao', 'concrete', 'metal', 'wood', 'plastic']) { e.clear(); e.impact(m === 'chao' ? at : new V(p.x, 1.4, p.z - 4), m === 'chao' ? up : lado, m === 'chao' ? 'concrete' : m); o.sup[m] = [S.list.length, vivos(e.soft), vivos(e.glow)]; }
    // explosão: abre, sobe e some
    e.clear(); T.g.ordnance.blast(at.clone());
    const raio = () => S.list.reduce((m, q) => Math.max(m, Math.hypot(q.x - at.x, q.z - at.z)), 0), n0 = S.list.length;
    T.run(0.05); const r0 = raio(); T.run(1.5); const r1 = raio(), n1 = S.list.length; T.run(6.5);
    o.bum = { n0, r0, r1, n1, fim: S.list.length };
    // dentro de prédio: nada atravessa o teto
    const b = a.map.plan.buildings[0], W = (x) => x * 2 - a.map.half + 1; let c = null;
    for (let y = b.y0 + 1; y < b.y1 && !c; y++) for (let x = b.x0 + 1; x < b.x1 && !c; x++) if (a.map.walk[y][x] && T.g.world.raycast(W(x), 1, W(y), 0, 1, 0, 14)) c = [W(x), W(y)];
    const teto = T.g.world.raycast(c[0], 1, c[1], 0, 1, 0, 14).y;
    e.clear(); T.g.ordnance.blast(new V(c[0], 0.05, c[1])); let topo = 0; T.run(5, () => { for (const q of S.list) topo = Math.max(topo, q.y); }); o.teto = [teto, topo];
    // limite
    for (let i = 0; i < 400; i++) e.impact(at, up, 'concrete'); o.max = [S.list.length, S.free.length]; T.run(0.1);
    e.clear(); o.limpo = [S.list.length, S.free.length, S.mesh.visible];
    settings.quality = 'baixa'; a.applySettings(); T.run(0.1); for (let i = 0; i < 400; i++) e.impact(at, up, 'concrete'); o.maxBaixa = S.list.length;
    settings.quality = 'alta'; a.applySettings(); e.clear();
    // toda arma dispara sem erro, inclusive agachada
    const { WEAPONS } = await import('./js/weapon.js').then((m) => (m.WEAPONS ? m : import('./js/config.js')));
    let n = 0; for (const id of Object.keys(WEAPONS)) { const d = WEAPONS[id]; if (d.melee || !d.damage) continue; for (const h of [1.5, 0.9]) e.gunSmoke(new V(p.x, h, p.z), new V(0, 0, -1), d, h < 1); T.run(1 / 60); n++; } o.armas = n;
    // custo: a mesma vista, com e sem nuvens
    const cam = a.camera; cam.position.set(at.x, 1.6, at.z + 8); cam.lookAt(at.x, 1, at.z); cam.updateMatrixWorld();
    const mede = () => { const t = []; for (let i = 0; i < 9; i++) { const t0 = performance.now(); desenha(); t.push(performance.now() - t0); } return +t.sort((x, y) => x - y)[4].toFixed(1); };
    e.clear(); e.update(0.01); desenha(); const cs = a.renderer.info.render.calls, m0 = mede();
    for (let i = 0; i < 12; i++) e.impact(new V(at.x + (i % 4 - 1.5), 0.001, at.z - (i >> 2)), up, 'concrete');
    e.update(0.3); desenha(); o.tiros = { nuvens: S.list.length, semMs: m0, comMs: mede(), chamadas: a.renderer.info.render.calls - cs };
    T.g.ordnance.blast(at.clone()); e.update(0.05); e.update(0.6); o.explosaoMs = mede();
    const t0 = performance.now(); for (let i = 0; i < 300; i++) e.update(0.0001); o.simMs = +((performance.now() - t0) / 300).toFixed(3);
    return o;
  });
  console.log(JSON.stringify(r));
  const u = r.sup;
  conf('chão levanta mais poeira que metal', u.chao[0] > u.metal[0] * 3);
  conf('metal solta faíscas e não solta lascas', u.metal[2] > 8 && u.metal[1] === 0);
  conf('parede, madeira e plástico soltam lascas', u.concrete[1] > 3 && u.wood[1] > 3 && u.plastic[1] > 3);
  conf('fumaça da explosão se espalha', r.bum.r1 > 1.5 && r.bum.r1 > r.bum.r0 * 2 && r.bum.r1 < 9, `${r.bum.r0.toFixed(2)} → ${r.bum.r1.toFixed(2)} m`);
  conf('fumaça some por completo', r.bum.n1 > 5 && r.bum.fim === 0);
  conf('fumaça não passa do teto', r.teto[1] < r.teto[0], r.teto.map((x) => x.toFixed(2)).join(' > '));
  conf('limite de nuvens respeitado', r.max[0] <= 320 && r.max[0] + r.max[1] === 320 && r.maxBaixa <= 120);
  conf('limpar devolve tudo', r.limpo[0] === 0 && r.limpo[1] === 320 && !r.limpo[2]);
  conf('uma chamada de desenho para as nuvens', r.tiros.chamadas === 1);
  conf('sem erros no console', !s.errors.length, [...new Set(s.errors)].slice(0, 3).join(' || '));
  await s.fechar();
  process.exit(falhas.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
