// Chuva (js/chuva.js): só no mapa noturno, seca sob telhado, risca a tela, molha o chão, reflete as luzes e libera a memória.
const { abrir } = require('./lib.cjs');

(async () => {
  let falhas = 0;
  const ok = (nome, v, extra = '') => { if (!v) falhas++; console.log(`${v ? 'ok     ' : 'FALHA  '} ${nome} ${extra}`); };
  const s = await abrir({ viewport: { width: 480, height: 270 } });
  const r = await s.page.evaluate(async () => {
    const THREE = await import('three'), a = T.app, R = a.renderer, gl = R.getContext(), cam = a.camera, o = { mapas: {}, teto: [] };
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const foto = (p, q) => { const g = T.g, u = g.update; g.update = () => {}; g.player.pos.set(0, -60, 0); a.viewmodel.scene.visible = false; cam.fov = 70; cam.updateProjectionMatrix(); cam.position.set(...p); cam.lookAt(...q); cam.updateMatrixWorld(); a.last = performance.now(); a.frame(performance.now()); const x = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, x); g.update = u; return x; };
    const difere = (x, y, k = 12) => { let n = 0; for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > k) n++; return n / (W * H); };
    for (const map of ['ferrugem', 'selva', 'ruinas', 'estande', 'noite']) { T.start({ map, mode: 'ffa', bots: 0, seed: 0 }); await a.map.ready; o.mapas[map] = !!a.map.chuva; }
    for (const seed of [0, 3, 11]) {
      T.start({ map: 'noite', mode: 'ffa', bots: 0, seed }); await a.map.ready;
      // o mapa de alturas concorda com o raio que sobe do chão
      const pecas = []; a.map.root.updateMatrixWorld(true); a.map.root.traverse((q) => { if (q.isMesh && q.parent.name === 'cenario' && !q.isInstancedMesh) pecas.push(q); });
      const rc = new THREE.Raycaster(), telhado = (x, z) => { rc.set(new THREE.Vector3(x + 0.3, 3, z + 0.2), new THREE.Vector3(0, 1, 0)); rc.far = 9; return rc.intersectObjects(pecas, false).length > 0; }; // o telhado que se vê, com ou sem colisor
      const m = a.map, C = m.chuva, im = C.altura.image; let n = 0, erra = 0, dentro = 0;
      for (let x = -m.half + 1; x < m.half; x += 2) for (let z = -m.half + 1; z < m.half; z += 2) {
        const teto = !!T.g.world.raycast(x, 1.4, z, 0, 1, 0, 14) || telhado(x, z), h = im.data[Math.floor((z + m.half) / 0.25) * im.width + Math.floor((x + m.half) / 0.25)] / 255 * 8;
        if (T.g.world.overlapsAny(x - 0.1, 1.3, z - 0.1, x + 0.1, 1.5, z + 0.1)) continue;
        n++; if (teto) dentro++; if (teto !== h > 1.6) erra++;
      }
      o.teto.push([seed, n, dentro, erra]);
    }
    T.start({ map: 'noite', mode: 'ffa', bots: 0, seed: 3 }); await a.map.ready; T.run(0.2);
    const m = a.map, C = m.chuva, [gotas, resp] = C.grupo.children, w = T.g.world;
    const P = m.interiorLights.filter((l) => l.distance === 20).map((l) => l.position); // postes
    let fora = null; for (let d = 6; d < 11 && !fora; d++) for (let k = 0; k < 24 && !fora; k++) for (const p of P) { const x = p.x + Math.cos(k * 0.262) * d, z = p.z + Math.sin(k * 0.262) * d; if (Math.abs(x) < 50 && Math.abs(z) < 50 && !w.overlapsAny(x - 0.4, 0.1, z - 0.4, x + 0.4, 2, z + 0.4) && !w.raycast(x, 1.6, z, 0, 1, 0, 14) && w.clear(x, 1.6, z, p.x, 1, p.z)) { fora = [[x, 1.6, z], [p.x, 0.4, p.z]]; break; } }
    const sala = m.luzes.fontes.concat(m.interiorLights.map((l) => l.position)).find((l) => w.raycast(l.x, 1.6, l.z, 0, 1, 0, 14) && !w.overlapsAny(l.x - 0.4, 0.1, l.z - 0.4, l.x + 0.4, 2, l.z + 0.4));
    // dois quadros antes: a sombra é refeita em quadros alternados
    const par = (lista, f) => { foto(...lista); foto(...lista); f(true); const x = foto(...lista); f(false); const y = foto(...lista); f(true); return difere(x, y); };
    const liga = (v) => { gotas.visible = v; };
    const tick = C.tick; C.tick = (dt, ...q) => tick.call(C, 0, ...q); // tempo parado: só muda o que se liga e desliga
    o.fora = par(fora, liga); o.chao = par([fora[0], [sala.x, 0, sala.z]], () => {});
    o.dentro = par([[sala.x, 1.6, sala.z], [sala.x + 0.01, 0, sala.z]], liga);
    o.resp = par([fora[0], [fora[0][0] + 1.5, 0, fora[0][2] + 1.5]], (v) => { resp.visible = v; });
    // reflexo: apaga o alvo e compara o chão
    foto(...fora); const com = foto(...fora);
    C.tick = (dt, ren, c, ar2, e) => { const y = c.position.y; c.position.y = -1; tick.call(C, 0, ren, c, ar2, e); c.position.y = y; };
    const sem = foto(...fora); let mais = 0, menos = 0, topo = 0;
    for (let i = 0; i < com.length; i += 4) { const d = com[i] + com[i + 1] + com[i + 2] - sem[i] - sem[i + 1] - sem[i + 2]; if (d > 6) { mais++; if (i / 4 / W > H * 0.75) topo++; } if (d < -6) menos++; }
    o.reflexo = [mais / (W * H), menos / (W * H), topo];
    C.tick = tick;
    // a chuva cai e o vento a inclina
    const D = C.u.uDesl.value, y0 = D.y, x0 = D.x; C.tick(0.5, R, cam, { x: 5, z: 0 }); o.cai = [D.y - y0, D.x - x0];
    o.alvo = [C.alvo.width, C.alvo.height, W, H];
    // óculos, miras e celular na qualidade baixa
    const S = (await import('/js/settings.js')).settings, q0 = S.quality;
    for (const q of ['baixa', 'media', 'alta']) { S.quality = q; a.applySettings(); T.start({ map: 'noite', mode: 'ffa', bots: 0, seed: 3 }); await a.map.ready; foto(...fora); const c = a.map.chuva; o[q] = [c.grupo.children[0].geometry.instanceCount, !!c.alvo, c.alvo ? c.alvo.width / gl.drawingBufferWidth : 0]; }
    S.quality = q0; a.applySettings();
    const mem = []; for (let i = 0; i < 6; i++) { T.start({ map: i % 2 ? 'noite' : 'ferrugem', mode: 'ffa', bots: 0, seed: 0 }); await a.map.ready; a.last = performance.now(); const u = T.g.update; T.g.update = () => {}; a.frame(performance.now()); T.g.update = u; mem.push([R.info.memory.geometries, R.info.memory.textures]); } o.mem = mem;
    return o;
  });
  const p = (v) => `${(v * 100).toFixed(1)}%`;
  ok('chove só no mapa noturno', r.mapas.noite && !r.mapas.ferrugem && !r.mapas.selva && !r.mapas.ruinas && !r.mapas.estande);
  for (const [seed, n, dentro, erra] of r.teto) ok(`planta ${seed}: não chove sob telhado`, dentro > 50 && erra <= n * 0.01, `${erra} divergências em ${n} pontos, ${dentro} cobertos`);
  ok('riscos na rua, nenhum dentro da sala', r.fora > 0.004 && r.dentro < 0.0005, `${p(r.fora)} · ${p(r.dentro)}`);
  ok('comparação estável com o tempo parado', r.chao < 0.001, p(r.chao));
  ok('respingos no chão', r.resp > 0.0005, p(r.resp));
  ok('o chão reflete as luzes, sem escurecer nada nem tocar o céu', r.reflexo[0] > 0.02 && r.reflexo[1] < 0.001 && r.reflexo[2] === 0, r.reflexo.map((v, i) => (i < 2 ? p(v) : v)).join(' · '));
  ok('cai e inclina com o vento', r.cai[0] < -4 && r.cai[1] > 1, r.cai.map((v) => v.toFixed(1)).join(' '));
  ok('qualidade: baixa sem reflexo, média e alta com', !r.baixa[1] && r.media[1] && r.alta[1] && r.baixa[0] < r.alta[0], JSON.stringify([r.baixa, r.media, r.alta]));
  ok('memória não cresce', r.mem[5][0] <= r.mem[3][0] + 2 && r.mem[5][1] <= r.mem[3][1] + 2, JSON.stringify(r.mem));
  ok('sem erros', !s.errors.length, JSON.stringify(s.errors.slice(0, 3)));
  await s.fechar();
  console.log(JSON.stringify({ falhas, erros: s.errors.length }));
  process.exit(falhas ? 1 : 0);
})();
