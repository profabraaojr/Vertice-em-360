// Tecido (js/tecido.js): bandeiras das bases e lenços do uniforme: vento, peso, comprimento, corpo, salto de posição, morte e custo.
const { abrir } = require('./lib.cjs');

(async () => {
  let falhas = 0;
  const ok = (nome, v, extra = '') => { if (!v) falhas++; console.log(`${v ? 'ok     ' : 'FALHA  '} ${nome} ${extra}`); };
  const s = await abrir({ viewport: { width: 320, height: 180 } });
  const r = await s.page.evaluate(async () => {
    const { Pano, Bandeira, ar } = await import('/js/tecido.js'), { makeCharacter } = await import('/js/models.js');
    const a = T.app, o = { mapas: [], vento: [] };
    const estica = (c) => { let m = 0; for (let k = 0; k < c.la.length; k++) { if (c.lk[k] < 1) continue; const i = c.la[k] * 3, j = c.lb[k] * 3; m = Math.max(m, Math.hypot(c.p[i] - c.p[j], c.p[i + 1] - c.p[j + 1], c.p[i + 2] - c.p[j + 2]) / c.ld[k] - 1); } return m; };
    // bandeiras: lugar em todos os mapas, com plantas geradas
    for (const [map, seed] of [['ferrugem', 0], ['noite', 3], ['selva', 7], ['selva', 21], ['ruinas', 9], ['ruinas', 0], ['estande', 0]]) {
      T.start({ map, mode: 'team', bots: 1, seed }); await a.map.ready;
      const w = T.g.world, F = a.map.bandeiras;
      o.mapas.push([`${map}/${seed}`, F.map((f) => f.letra).join(''), F.filter((f) => w.overlapsAny(f.x - 0.06, 0.1, f.z - 0.06, f.x + 0.06, 8.4, f.z + 0.06) || w.overlapsAny(f.x - 2.8, 6.3, f.z - 2.8, f.x + 2.8, 8.4, f.z + 2.8)).length,
        T.g.socks.filter((k) => k instanceof Bandeira).length, F.every((f) => (f.x > 0) === (T.g.map.teamSpawns[f.letra][0].x > 0) && (f.z > 0) === (T.g.map.teamSpawns[f.letra][0].z > 0))]);
    }
    // bandeira conforme o vento
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 1, seed: 0 }); await a.map.ready;
    const g = T.g, W = g.wind; W.dynamic = false;
    for (const [dir, speed] of [[0.9, 0], [0.9, 2], [0.9, 6], [-2, 6]]) {
      W.base = { dir, speed }; const b = g.socks.find((k) => k instanceof Bandeira), c = b.pano;
      let sx = 0, sy = 0, sz = 0, n = 0, mov = 0, ant = null, est = 0;
      for (let k = 0; k < 600; k++) { W.update(1 / 60); b.update(1 / 60, W); if (k < 240) continue; for (let j = 0; j < c.ny; j++) { let l = 0; for (let i = 1; i < c.nx; i++) { const q = (j * c.nx + i) * 3; l += Math.hypot(c.p[q] - c.p[q - 3], c.p[q + 1] - c.p[q - 2], c.p[q + 2] - c.p[q - 1]); } est = Math.max(est, l / c.larg - 1); } const i = (5 * c.nx + c.nx - 1) * 3; sx += c.p[i]; sy += c.p[i + 1]; sz += c.p[i + 2]; n++; if (ant) mov += Math.hypot(c.p[i] - ant[0], c.p[i + 1] - ant[1], c.p[i + 2] - ant[2]); ant = [c.p[i], c.p[i + 1], c.p[i + 2]]; }
      const x = sx / n - b.root.position.x, z = sz / n - b.root.position.z, h = Math.hypot(x, z);
      o.vento.push({ speed, longe: h, cai: 7.4 - sy / n, rumo: (x * Math.sin(dir) - z * Math.cos(dir)) / (h || 1), mov: mov / n * 60, est });
    }
    { const b = g.socks.find((k) => k instanceof Bandeira); W.base.speed = 30; for (let k = 0; k < 100; k++) { W.update(0.2); b.update([0.25, 0.001, 0, 1][k % 4], W); } o.extremo = [Array.from(b.pano.p).every(Number.isFinite), estica(b.pano)]; }
    // uniforme
    const b = g.bots[0]; await b.model.whenReady; b.update = () => {};
    let P; for (let x = -26; x <= 26 && !P; x++) for (let z = -26; z <= 26; z++) if (!g.world.overlapsAny(x - 3, 0.05, z - 3, x + 3, 4, z + 3) && !g.world.raycast(x, 1, z, 0, 1, 0, 9)) { P = [x, z]; break; }
    const S = b.model.solto, C = S.itens[0].c;
    b.near = true; ar.x = ar.z = 0;
    const roda = (n, v, dt = 1 / 60) => { let est = 0, dentro = 0; for (let k = 0; k < n; k++) { b.alive = true; b.pos.x += v[0] * dt; b.pos.z += v[1] * dt; b.vel.set(v[0], 0, v[1]); b.onGround = true; b.model.update(dt, b); if (k > 20) { est = Math.max(est, estica(C)); for (let i = C.nx; i < C.n; i++) for (const q of S.corpos) { const A = [q[3] - q[0], q[4] - q[1], q[5] - q[2]], D = [C.p[i * 3] - q[0], C.p[i * 3 + 1] - q[1], C.p[i * 3 + 2] - q[2]], bb = A[0] ** 2 + A[1] ** 2 + A[2] ** 2, t = Math.max(0, Math.min(1, (A[0] * D[0] + A[1] * D[1] + A[2] * D[2]) / bb)); dentro = Math.max(dentro, q[6] - Math.hypot(D[0] - A[0] * t, D[1] - A[1] * t, D[2] - A[2] * t)); } } } return [est, dentro]; };
    const ponta = () => { let y = 0, z = 0; for (let i = 0; i < C.nx; i++) { const e = (C.n - 1 - i) * 3; y += C.p[e + 1] / C.nx; z += C.p[e + 2] / C.nx; } return [C.p[1] - y, z - C.p[2]]; };
    b.spawnAt(P[0], P[1], 0); b.yaw = 0; b.lowReady = false; b.state = 'fight';
    o.parado = roda(120, [0, 0]); o.pParado = ponta();
    b.pos.set(P[0], 0, P[1] + 2); o.corre = roda(80, [0, -5.4]); o.pCorre = ponta();
    b.pos.set(P[0], 0, P[1]); roda(100, [0, 0]); ar.x = 5; o.lado = 0; roda(120, [0, 0]); for (const { c } of S.itens.slice(1)) o.lado += c.p[(c.n - 1) * 3] - c.p[0]; ar.x = 0;
    b.pos.set(P[0] + 12, 0, P[1] + 3); b.model.update(1 / 60, b); o.salto = estica(C);
    o.lento = roda(30, [0, -3], 1 / 15);
    // morte: assenta no chão e para de custar
    b.alive = false; for (let k = 0; k < 260; k++) b.model.update(1 / 60, b);
    o.chao = Math.min(...S.itens.flatMap(({ c }) => Array.from({ length: c.n }, (_, i) => c.p[i * 3 + 1])));
    const antes = C.p.slice(); b.model.update(1 / 60, b); o.congela = antes.every((v, i) => v === C.p[i]);
    b.near = false; b.alive = true; b.pos.set(P[0], 0, P[1]); const E = b.model.constructor.eye; E.set(P[0] + 60, 1, P[1]); b.model.update(1 / 60, b); o.some = S.malha.visible; E.set(P[0], 1, P[1] + 3); b.model.update(1 / 60, b); o.volta = [S.malha.visible, estica(C)];
    const civ = makeCharacter(0xffffff, null, { kind: 'civil' }), cri = makeCharacter(0xffffff, null, { kind: 'crim' }); await civ.whenReady; await cri.whenReady; o.tipos = [!!civ.solto, !!cri.solto];
    // custo: 10 corpos por perto e as 2 bandeiras
    b.near = true; const t0 = performance.now(); for (let k = 0; k < 2000; k++) S.step(1 / 60, b, 0); const t1 = performance.now(); const F = g.socks.find((k) => k instanceof Bandeira); for (let k = 0; k < 400; k++) F.update(1 / 60, W); o.ms = [(t1 - t0) / 2000 * 10, (performance.now() - t1) / 400 * 2];
    // memória
    const mem = []; for (let i = 0; i < 6; i++) { T.start({ map: 'ferrugem', mode: 'ffa', bots: 3, seed: 0 }); await a.map.ready; await Promise.all(T.g.bots.map((q) => q.model.whenReady)); const u = T.g.update; T.run(0.1); T.g.update = () => {}; a.frame(performance.now()); delete T.g.update; mem.push(a.renderer.info.memory.geometries); } o.mem = mem;
    return o;
  });
  for (const [id, letras, preso, n, lado] of r.mapas) ok(`${id}: bandeiras`, id.startsWith('estande') ? n === 0 : letras === 'AB' && !preso && n === 2 && lado, `${letras || 'sem base'}, ${preso} tocando em algo`);
  const [v0, v2, v6, vm] = r.vento, f = (v) => v.toFixed(2);
  ok('sem vento a bandeira cai', v0.cai > 1.2 && v0.longe < 1.4, `ponta a ${f(v0.longe)} m, ${f(v0.cai)} m abaixo`);
  ok('com vento ela se estende', v6.longe > 2 && v2.longe > v0.longe && v2.longe < v6.longe && v6.cai < 0.9, r.vento.map((v) => `${v.speed} m/s: ${f(v.longe)}/${f(v.cai)}`).join(' · '));
  ok('aponta para onde o vento sopra', v6.rumo > 0.95 && vm.rumo > 0.95, `${f(v6.rumo)} ${f(vm.rumo)}`);
  ok('tremula mais com vento forte', v6.mov > v2.mov && v6.mov > 0.3, `${f(v2.mov)} -> ${f(v6.mov)} m/s`);
  ok('a bandeira mantém o comprimento', r.vento.every((v) => v.est < 0.08), r.vento.map((v) => f(v.est)).join(' '));
  ok('vendaval e quadros irregulares', r.extremo[0] && r.extremo[1] < 0.4, f(r.extremo[1]));
  ok('lenço parado pende', r.pParado[0] > 0.3 && Math.abs(r.pParado[1]) < 0.2, r.pParado.map(f).join(' '));
  ok('lenço fica para trás na corrida', r.pCorre[1] > r.pParado[1] + 0.05, r.pCorre.map(f).join(' '));
  ok('lenço não estica nem entra no corpo', r.parado[0] < 0.12 && r.corre[0] < 0.2 && r.parado[1] < 0.02 && r.corre[1] < 0.04, `${r.parado.map(f)} · ${r.corre.map(f)} · a 15 quadros/s ${r.lento.map(f)}`);
  ok('vento lateral leva as pontas', r.lado > 0.1, f(r.lado));
  ok('salto de posição não rasga', r.salto < 0.15, f(r.salto));
  ok('na morte assenta no chão e congela', r.chao > -0.001 && r.congela, f(r.chao));
  ok('some de longe e volta inteiro', !r.some && r.volta[0] && r.volta[1] < 0.15, f(r.volta[1]));
  ok('civis sem lenço, criminosos com', !r.tipos[0] && r.tipos[1]);
  ok('custo por quadro', r.ms[0] < 3 && r.ms[1] < 1.5, `10 corpos ${f(r.ms[0])} ms, 2 bandeiras ${f(r.ms[1])} ms`);
  ok('memória não cresce', Math.max(...r.mem.slice(3)) <= Math.max(...r.mem.slice(0, 3)) + 12, r.mem.join(' '));
  ok('sem erros', !s.errors.length, JSON.stringify(s.errors.slice(0, 3)));
  await s.fechar();
  console.log(JSON.stringify({ falhas, erros: s.errors.length }));
  process.exit(falhas ? 1 : 0);
})();
