// Colisão e física: corpo contra paredes, bala contra a peça desenhada, tiro no centro da mira e quique das granadas.
const { abrir } = require('./lib.cjs');
const MAPAS = (process.argv[2] || 'ferrugem,selva,ruinas').split(',');
(async () => {
  const s = await abrir({ viewport: { width: 480, height: 270 } });
  let falhas = 0;
  const ok = (nome, c, d) => { if (!c) falhas++; console.log(c ? 'ok   ' : 'FALHA', nome, JSON.stringify(d)); };
  for (const map of MAPAS) {
    const r = await s.page.evaluate(async (map) => {
      const THREE = await import('three'), { flyStep } = await import('/js/granadas.js'), V = THREE.Vector3;
      const out = {}, rnd = (a, b) => a + Math.random() * (b - a);
      T.start({ map, mode: 'ffa', bots: 0 }); await T.app.map.ready; await new Promise((q) => setTimeout(q, 50));
      const g = T.g, w = g.world, p = g.player, a = T.app, L = w.half - 2;
      const vaga = (r = 0.4) => { for (;;) { const x = rnd(-L, L), z = rnd(-L, L); if (!w.overlapsAny(x - r, 0.02, z - r, x + r, 1.9, z + r)) return [x, z]; } };
      // ---- corpo: comandos ao acaso, empurrões e quadros lentos
      const K = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'Space', 'KeyC']; let pior = 0, cruzou = 0, n = 0;
      for (const dt of [1 / 60, 1 / 20, 1 / 10]) for (let k = 0; k < 6; k++) {
        T.release(); p.spawnAt(...vaga(), rnd(0, 6.28)); p.resetView(); let o = p.pos.clone();
        for (let q = 0; q < 10; q++) {
          T.release(); for (const x of K) if (Math.random() < (x === 'KeyW' ? 0.8 : 0.35)) T.press(x);
          p.yaw = rnd(0, 6.28); if (Math.random() < 0.2) { p.vel.x += rnd(-12, 12); p.vel.z += rnd(-12, 12); p.vel.y += rnd(0, 6); p.onGround = false; }
          T.run(0.5, () => {
            p.health = 100; p.spawnProtect = 9; n++;
            if (!p.climb && !p.perch) {
              for (const b of w.boxes) pior = Math.max(pior, Math.min(p.pos.x + p.radius - b.min[0], b.max[0] - p.pos.x + p.radius, p.pos.z + p.radius - b.min[2], b.max[2] - p.pos.z + p.radius, b.max[1] - p.pos.y, p.pos.y + p.height - b.min[1]));
              const d = Math.hypot(p.pos.x - o.x, p.pos.z - o.z); if (d > 1e-3 && d < 3 && w.raycast(o.x, o.y + 0.9, o.z, (p.pos.x - o.x) / d, 0, (p.pos.z - o.z) / d, d)) cruzou++;
            }
            o = p.pos.clone();
          }, dt);
        }
      }
      T.release(); out.corpo = [n, +pior.toFixed(3), cruzou];
      // ---- bala: onde ela bate comparado ao que se vê
      const ms = []; a.scene.updateMatrixWorld(true);
      a.map.root.traverse((o) => { if (o.isMesh && o.visible && !o.material.transparent && !o.material.alphaTest && (o.isInstancedMesh || ['fora', 'dentro', 'remate', 'teto', 'cobertura'].includes(o.name))) ms.push(o); });
      const rc = new THREE.Raycaster(), mede = (N) => {
        let t = 0, bons = 0, noAr = 0; const M = w.fina;
        for (let i = 0; i < N; i++) {
          const [x, z] = vaga(), y = rnd(0.2, 1.8), an = rnd(0, 6.28), d = new V(Math.cos(an), rnd(-0.03, 0.12), Math.sin(an)).normalize();
          rc.set(new V(x, y, z), d); rc.far = 30; const v = rc.intersectObjects(ms, false)[0];
          const f = w.shotPath({ x, y, z }, d, 30), chao = d.y < 0 ? -y / d.y : 99, b = Math.min(f.soft.length ? f.soft[0].t : 30, f.stop ? f.stop.t : 30), e = b - Math.min(v ? v.distance : 30, chao, 30);
          t++; if (Math.abs(e) < 0.03) bons++; else if (e < -0.03) noAr++;
        }
        return [t, +(100 * bons / t).toFixed(1), noAr];
      };
      const F = w.fina; out.temMalha = !!F; out.tri = F && F.dono.length;
      const finas = w.boxes.filter((b) => b.fina); w.fina = null; finas.forEach((b) => { b.fina = false; }); out.antes = mede(500); w.fina = F; finas.forEach((b) => { b.fina = true; }); out.depois = mede(900);
      { const t0 = performance.now(); let c = 0; for (let i = 0; i < 3000; i++) { const an = i, [x, z] = [rnd(-L, L), rnd(-L, L)]; w.shotPath({ x, y: 1.5, z }, { x: Math.cos(an), y: 0, z: Math.sin(an) }, 100); c++; } out.msTiro = +((performance.now() - t0) / c).toFixed(4); }
      // ---- granadas soltas ao acaso: nenhuma some no chão nem termina dentro de uma peça
      let presa = 0, m = 0, ganhou = 0, andando = 0; const C = [0, 0, 0], tris = [];
      const t1 = performance.now(); let passos = 0;
      for (let i = 0; i < 220; i++) {
        const [x, z] = vaga(0.2), q = { p: new V(x, 1.5, z), v: new V(rnd(-15, 15), rnd(-4, 10), rnd(-15, 15)), rest: false }; m++;
        let E = 0.5 * q.v.lengthSq() + 9.8 * q.p.y;
        for (let k = 0; k < 900 && !q.rest; k++) { flyStep(w, q); passos++; const e = 0.5 * q.v.lengthSq() + 0.2 * 0.0016 * q.w.lengthSq() + 9.8 * q.p.y; if (e > E + 0.12) ganhou++; E = Math.min(E, e + 0.05); }
        if (!q.rest) andando++;
        const u = q.p, R = 0.03; let ruim = u.y < R || w.boxes.some((b) => !b.fina && Math.hypot(...['x', 'y', 'z'].map((e, i) => Math.max(b.min[i] - u[e], 0, u[e] - b.max[i]))) < R);
        F.perto(u.x - 0.1, u.y - 0.1, u.z - 0.1, u.x + 0.1, u.y + 0.1, u.z + 0.1, tris); for (const k of tris) { F.proximo(k, u.x, u.y, u.z, C); if (Math.hypot(C[0] - u.x, C[1] - u.y, C[2] - u.z) < R) ruim = true; }
        if (ruim) presa++;
      }
      out.granadas = [m, presa, ganhou, andando]; out.msPasso = +((performance.now() - t1) / passos).toFixed(4);
      return out;
    }, map);
    ok(`${map}: corpo não entra em nada`, r.corpo[1] < 0.02 && r.corpo[2] === 0, { quadros: r.corpo[0], penetracao: r.corpo[1], atravessou: r.corpo[2] });
    ok(`${map}: bala bate no que se vê`, r.temMalha && r.depois[1] > 98, { antes: r.antes[1] + '%', depois: r.depois[1] + '%', paradasNoAr: [r.antes[2] + '/' + r.antes[0], r.depois[2] + '/' + r.depois[0]], triangulos: r.tri, msPorTiro: r.msTiro });
    ok(`${map}: granadas não atravessam nem ganham energia`, r.granadas[1] === 0 && r.granadas[2] === 0 && r.granadas[3] < 4, { lancadas: r.granadas[0], presas: r.granadas[1], ganhos: r.granadas[2], semParar: r.granadas[3], msPorPasso: r.msPasso });
  }
  const r = await s.page.evaluate(async () => {
    const THREE = await import('three'), { flyStep } = await import('/js/granadas.js'), { World } = await import('/js/physics.js'), { settings } = await import('/js/settings.js'), V = THREE.Vector3, DEG = Math.PI / 180;
    const out = {};
    // ---- quique por piso: solta de 1,5 m e mede a altura da primeira volta; e quanto rola
    out.pisos = {};
    for (const c of ['terra', 'areia', 'grama', 'concreto', 'pedra']) {
      const w = new World([]); w.chao = c; const q = { p: new V(0, 1.5, 0), v: new V(), rest: false }; let topo = 0, b = 0;
      for (let i = 0; i < 600 && !q.rest; i++) { if (flyStep(w, q) === 1) b++; if (b === 1) topo = Math.max(topo, q.p.y); }
      const l = { p: new V(0, 0.05, 0), v: new V(5, 0, 0), rest: false }; for (let i = 0; i < 900 && !l.rest; i++) flyStep(w, l);
      out.pisos[c] = [+topo.toFixed(2), +l.p.x.toFixed(1), l.rest];
    }
    // quina de uma caixa: bate na aresta e sai para a frente e para cima, não de volta pelo caminho
    { const w = new World([{ min: [-1, 0, -2], max: [1, 1, -1], mat: 'metal' }]), q = { p: new V(0, 1.1, 0), v: new V(0, 0, -8), rest: false }; let i = 0; while (flyStep(w, q) !== 1 && i++ < 60); out.quina = q.v.toArray().map((x) => +x.toFixed(1)); }
    // parede em ângulo: devolve menos na normal do que conserva ao longo
    { const w = new World([{ min: [-9, 0, -3], max: [9, 4, -2.5], mat: 'concrete' }]), q = { p: new V(0, 2, -1), v: new V(6, 0, -6), rest: false }; let i = 0; while (flyStep(w, q) !== 1 && i++ < 60); out.parede = [q.v.x, q.v.z, q.w.length()].map((x) => +x.toFixed(1)); }
    // ---- tiro
    const a = T.app; settings.cameraMotion = 1; settings.loadout.primary = 'tempest';
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 0 }); await a.map.ready; const g = T.g, p = g.player, cam = a.camera; T.run(3.2);
    const f0 = g.resolveShot, tiros = []; let ruido = [];
    g.resolveShot = function (sh, o, d, def) { // distância entre a linha do tiro e o centro da imagem mostrada no quadro
      cam.updateMatrixWorld(); const e = cam.matrixWorld.elements, olho = p.eyePos(new V());
      const lat = (q) => new V().subVectors(q, new V(e[12], e[13], e[14])).cross(new V(-e[8], -e[9], -e[10])).length();
      tiros.push([lat(o), lat(olho)]); ruido.push(d.clone()); return f0.call(this, sh, o.clone(), d, def);
    };
    let best = [0, 0, 0, 0]; for (let x = -30; x <= 30; x += 3) for (let z = -30; z <= 30; z += 3) { if (g.world.overlapsAny(x - 0.6, 0.05, z - 0.6, x + 0.6, 3, z + 0.6)) continue; for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2, h = g.world.raycast(x, 0.8, z, -Math.sin(an), 0, -Math.cos(an), 60), d = h ? h.t : 60; if (d > best[3]) best = [x, z, an, d]; } }
    p.spawnAt(...best.slice(0, 3)); p.resetView(); T.run(0.2);
    a.input.keys.add('KeyW'); let corre = 0;
    T.run(2.2, (t) => { p.weapon.mag = 30; p.shake = 0.8; a.input.mouse.left = t > 0.5; corre = t; }); T.release();
    out.centro = { tiros: tiros.length, agora: +(1000 * Math.max(...tiros.map((q) => q[0]))).toFixed(1), antes: +(1000 * Math.max(...tiros.map((q) => q[1]))).toFixed(1) };
    // parado e mirando: primeiro tiro sem dispersão; de quadril continua a dispersão da arma
    const grupo = (mira) => { const v = []; for (let i = 0; i < 12; i++) { p.recoilPitch = p.recoilYaw = 0; T.release(); a.input.mouse.right = mira; T.run(0.9); p.recoilPitch = p.recoilYaw = 0; p.weapon.spreadAdd = 0; p.weapon.mag = 30; ruido = []; const m = new V(-Math.sin(p.yaw) * Math.cos(p.pitch), Math.sin(p.pitch), -Math.cos(p.yaw) * Math.cos(p.pitch)); a.input.mouse.left = a.input.mouse.leftPressed = true; T.run(1 / 60); a.input.mouse.left = false; if (ruido[0]) v.push(ruido[0].angleTo(m) / DEG); } return [v.length, +Math.max(...v).toFixed(4)]; };
    out.mirando = grupo(true); out.quadril = grupo(false);
    // clique: no mesmo quadro; e um clique curto dado 100 ms antes de a pistola ficar pronta
    T.release(); T.run(0.5); p.switchTo('secondary', g); T.run(1); p.weapon.mag = 15; tiros.length = 0;
    const clica = () => { a.input.mouse.leftPressed = true; }; clica(); T.run(1 / 60); out.mesmoQuadro = tiros.length;
    let cedo = false, espera = -1; T.run(0.4, (t) => { if (!cedo && p.weapon.cooldown < 0.1) { cedo = true; clica(); espera = -p.weapon.cooldown; } }); out.guardado = tiros.length; out.falso = (T.run(0.5), tiros.length);
    delete g.resolveShot;
    return out;
  });
  const P = r.pisos;
  ok('quique e rolamento conforme o piso', P.areia[0] < P.grama[0] && P.grama[0] < P.terra[0] && P.terra[0] < P.concreto[0] && P.areia[1] < P.grama[1] && P.grama[1] < P.concreto[1] && Object.values(P).every((q) => q[2]), P);
  ok('quina desvia em vez de voltar', r.quina[1] > 0.5, r.quina);
  ok('parede em ângulo conserva o sentido e ganha giro', r.parede[0] > 2.5 && r.parede[1] > 1 && r.parede[2] > 5, r.parede);
  ok('tiro sai do centro da tela, andando e tremendo (mm)', r.centro.tiros > 8 && r.centro.agora < r.centro.antes / 2, r.centro);
  ok('primeiro tiro parado e mirando no ponto exato (graus)', r.mirando[0] === 12 && r.mirando[1] < 0.02, { mirando: r.mirando, quadril: r.quadril });
  ok('clique no mesmo quadro e clique adiantado guardado', r.mesmoQuadro === 1 && r.guardado === 2 && r.falso === 2, [r.mesmoQuadro, r.guardado, r.falso]);
  console.log('falhas', falhas, 'erros', s.errors.length, s.errors.slice(0, 4));
  await s.fechar();
  process.exit(falhas || s.errors.length ? 1 : 0);
})();
