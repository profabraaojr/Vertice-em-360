// Neblina (js/nevoa.js): onde existe, segue a sombra do sol, não deixa rastro ao girar, desliga quando deve e libera a memória.
const { abrir } = require('./lib.cjs');

(async () => {
  let falhas = 0;
  const ok = (nome, v, extra = '') => { if (!v) falhas++; console.log(`${v ? 'ok     ' : 'FALHA  '} ${nome} ${extra}`); };
  const s = await abrir({ viewport: { width: 320, height: 180 } });
  const r = await s.page.evaluate(async () => {
    const a = T.app, R = a.renderer, gl = R.getContext(), cam = a.camera, o = { mapas: {} };
    const inicia = async (map, seed = 0) => { T.start({ map, mode: 'ffa', bots: 0, seed }); await a.map.ready; a.viewmodel.scene.visible = false; };
    const quadro = (p, q, n = 1, fov = 80) => { for (let i = 0; i < n; i++) { const g = T.g, u = g.update; g.update = () => {}; g.player.pos.set(0, -60, 0); cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(...p); cam.lookAt(...q); const t = performance.now(); a.last = t - 30; a.frame(t); g.update = u; } };
    const le = () => { const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, d = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
    const media = (x, y) => { let n = 0; for (let i = 0; i < x.length; i += 4) n += Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); return n / (x.length / 4) / 3; };
    for (const map of ['ferrugem', 'noite', 'selva', 'ruinas', 'estande']) { await inicia(map); const p = a.map.ffaSpawns[0]; quadro([p.x, 1.6, p.z], [p.x + 1, 1.6, p.z], 3); o.mapas[map] = !!(a.map.nevoa && a.map.nevoa.ligada); }
    // a luz de cada ponto da grade concorda com o raio até o sol
    await inicia('selva');
    let m = a.map; const w = T.g.world;
    const sol = m.sun.position.clone().sub(m.sun.target.position).normalize(), y = Math.atan2(sol.x, sol.z);
    const P = m.ffaSpawns.filter((p, i) => i % 9 === 0 && !w.raycast(p.x, 1.6, p.z, 0, 1, 0, 14)).slice(0, 14);
    const claro = [], escuro = [];
    for (const p of P) {
      quadro([p.x, 1.6, p.z], [p.x + Math.sin(y + 1.2), 1.7, p.z + Math.cos(y + 1.2)], 10);
      const u = m.nevoa.u, g = u.uGrade.value, n = u.uCamadas.value, t = m.nevoa.pares[0], W = t.width, H = t.height, d = new Float32Array(W * H * 4);
      const meio = new Uint16Array(W * H * 4); R.readRenderTargetPixels(t, 0, 0, W, H, meio);
      for (let i = 0; i < d.length; i++) { const v = meio[i], e = (v >> 10) & 31; d[i] = e ? 2 ** (e - 15) * (1 + (v & 1023) / 1024) : (v & 1023) / 1024 * 2 ** -14; }
      for (let k = 4; k < n * 0.7; k += 3) for (let j = 2; j < g.w; j += 5) for (let i = 2; i < g.z; i += 5) {
        const z = u.uTg.value.z * ((k + 0.5) / n) ** 2, v = cam.position.clone().set(((i + 0.5) / g.z * 2 - 1) * u.uTg.value.x * z, ((j + 0.5) / g.w * 2 - 1) * u.uTg.value.y * z, -z).applyMatrix4(cam.matrixWorld);
        if (v.y < 0.3 || v.y > 3) continue;
        const I = ((Math.floor(k / g.x) * g.w + j) * W + (k % g.x) * g.z + i) * 4, lum = d[I] + d[I + 1] + d[I + 2];
        // só pontos com folga: três raios vizinhos concordam
        const b = [[0, 0], [0.5, 0], [0, 0.5], [-0.5, -0.5]].map(([dx, dz]) => !!w.raycast(v.x + dx, v.y, v.z + dz, sol.x, sol.y, sol.z, 60));
        if (b.every((q) => q)) escuro.push(lum); else if (!b.some((q) => q)) claro.push(lum);
      }
    }
    const md = (l) => l.slice().sort((p, q) => p - q)[l.length >> 1];
    o.sol = [md(claro), md(escuro), claro.length, escuro.length];
    // some e volta sem mexer no resto; giro brusco se assenta logo
    const p = P[0], A = [p.x, 1.6, p.z], B = [p.x + Math.sin(y), 1.7, p.z + Math.cos(y)], C = [p.x - Math.sin(y), 1.7, p.z - Math.cos(y)];
    const tk = m.nevoa.tick; let fora = false; m.nevoa.tick = (d, r2, c, v, q, x) => tk(d, r2, c, { x: 0, z: 0 }, q, x || fora);
    quadro(A, B, 40); const com = le(); quadro(A, B, 2); o.treme = media(com, le());
    quadro(A, C, 12); quadro(A, B, 14); o.giro = media(com, le());
    fora = true; quadro(A, B, 2); const sem = le(); o.efeito = media(com, sem); quadro(A, B, 2); o.folhas = media(sem, le()); fora = false; m.nevoa.tick = tk;
    // a neblina fica atrás do que está perto: um bloco a 1 m quase não muda
    const L = R.getContext().getError(); o.gl = L;
    const S = (await import('/js/settings.js')).settings, q0 = S.quality; o.q = {};
    for (const q of ['baixa', 'media', 'alta', 'ultra']) { S.quality = q; a.applySettings(); await inicia('selva'); quadro(A, B, 4); o.q[q] = a.map.nevoa ? [a.map.nevoa.ligada, a.map.nevoa.pares[0].width * a.map.nevoa.pares[0].height] : null; }
    S.quality = q0; a.applySettings();
    const mem = []; for (let i = 0; i < 6; i++) { await inicia(i % 2 ? 'selva' : 'estande'); const f = a.map.ffaSpawns[0]; a.scene.traverse((q) => { if (q.isMesh || q.isPoints) q.frustumCulled = false; }); quadro([f.x, 1.6, f.z], [f.x + 1, 1.6, f.z], 3); mem.push([R.info.memory.geometries, R.info.memory.textures]); } o.mem = mem;
    return o;
  });
  ok('neblina na selva, poeira nos interiores, estande limpo', r.mapas.selva && r.mapas.ferrugem && r.mapas.noite && r.mapas.ruinas && !r.mapas.estande, JSON.stringify(r.mapas));
  ok('o ar brilha onde o sol passa e escurece na sombra', r.sol[2] > 50 && r.sol[3] > 50 && r.sol[0] > r.sol[1] * 1.12, r.sol.map((v) => +v.toFixed(2)).join(' · '));
  ok('imagem parada não tremula além das folhas ao vento', r.treme < r.folhas + 1, `${r.treme.toFixed(2)} (sem neblina ${r.folhas.toFixed(2)})`);
  ok('giro brusco não deixa rastro', r.giro < Math.max(1.5, r.efeito * 0.2), `${r.giro.toFixed(2)} (efeito ${r.efeito.toFixed(1)})`);
  ok('sem erro na placa de vídeo', r.gl === 0, r.gl);
  ok('qualidade: baixa sem, as outras com grade crescente', !r.q.baixa && r.q.media[0] && r.q.alta[0] && r.q.ultra[0] && r.q.media[1] < r.q.alta[1] && r.q.alta[1] < r.q.ultra[1], JSON.stringify(r.q));
  ok('memória não cresce', r.mem[5][0] <= r.mem[3][0] && r.mem[5][1] <= r.mem[3][1] + 2, JSON.stringify(r.mem));
  ok('sem erros', !s.errors.length, JSON.stringify(s.errors.slice(0, 3)));
  await s.fechar();
  console.log(JSON.stringify({ falhas, erros: s.errors.length }));
  process.exit(falhas ? 1 : 0);
})();
