// Corpo com esqueleto: articulações, mira, salto, recarga, impacto, arremesso, mortes e zonas de acerto nos ossos.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir({ viewport: { width: 480, height: 270 } });
  let falhas = 0;
  const ok = (nome, c, d) => { if (!c) falhas++; console.log(c ? 'ok   ' : 'FALHA', nome, JSON.stringify(d)); };
  const r = await s.page.evaluate(async () => {
    const THREE = await import('three'), V = THREE.Vector3, { WEAPONS } = await import('/js/config.js'), { Proxy } = await import('/js/remote.js'), { planDeath } = await import('/js/mortes.js');
    const DEG = Math.PI / 180, o = {}, rnd = (a, b) => a + Math.random() * (b - a);
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 1, botsShoot: false }); await T.app.map.ready;
    const g = T.g, b = g.bots[0], m = b.model; await m.whenReady; b.update = () => {}; T.run(0.1);
    g.player.pos.y = -60; const B = m.b, J = m.J, W = Object.getPrototypeOf(b).constructor && b.weapon.constructor;
    let P; for (let x = -26; x <= 26 && !P; x++) for (let z = -26; z <= 26; z++) if (!g.world.overlapsAny(x - 3, 0.05, z - 3, x + 3, 4, z + 3) && !g.world.raycast(x, 1, z, 0, 1, 0, 9)) { P = [x, z]; break; }
    const poe = (q = {}) => { b.spawnAt(P[0], P[1], q.yaw || 0); b.spawnProtect = 0; b.pitch = q.pitch || 0; b.crouchT = q.c || 0; b.crouching = !!q.c; b.onGround = true; b.lowReady = false; b.state = 'fight'; b.vel.set(...(q.v || [0, 0, 0])); if (q.arma) { b.weapons.primary = new W(WEAPONS[q.arma]); b.slot = 'primary'; m.setWeapon(b.weapon.def); } anda(q.t ?? 1); };
    const anda = (t, fn, dt = 1 / 60) => { for (let i = 0; i < Math.round(t / dt); i++) { if (fn) fn(i * dt); m.update(dt, b); } };
    // ---- articulações: comprimentos, joelho para a frente, sola no chão, mãos na arma
    let osso = 0, joelho = 0, chao = 9, nan = 0, passos = 0, pat = 0, np = 0;
    for (let k = 0; k < 30; k++) {
      const v = rnd(0, 6), a = rnd(0, 6.28); poe({ v: [Math.sin(a) * v, 0, Math.cos(a) * v], c: k % 3 === 0 ? 1 : 0, pitch: rnd(-0.8, 0.8), t: 0.6 });
      anda(0.8, () => { passos++;
        for (const x of ['L', 'R']) {
          osso = Math.max(osso, Math.abs(B[`th${x}`].position.distanceTo(B[`sh${x}`].position) - m.len[x][0]), Math.abs(B[`sh${x}`].position.distanceTo(B[`ft${x}`].position) - m.len[x][1]));
          const kn = B[`sh${x}`].position, h = B[`th${x}`].position, f = B[`ft${x}`].position, t = (h.y - kn.y) / (h.y - f.y), lin = h.z + (f.z - h.z) * t; if (kn.z > lin + 0.02) joelho++;
          chao = Math.min(chao, f.y - J[`ank${x}`].y + 0.0); if (!Number.isFinite(kn.x + f.y + B[`ha${x}`].position.x)) nan++;
        } });
    }
    o.juntas = { quadros: passos, osso: +osso.toFixed(4), joelhoAoContrario: joelho, pe: +chao.toFixed(3), nan };
    // ---- mira: a arma aponta para onde ele olha e o tronco participa
    o.mira = [-0.8, -0.4, 0, 0.4, 0.8].map((p) => { poe({ pitch: p, arma: 'kestrel' }); m.root.updateWorldMatrix(true, true); const d = new V(0, 0, -1).transformDirection(m.gunHolder.matrixWorld); return [p, +((Math.asin(d.y) - p) / DEG).toFixed(1), +(B.upp.rotation.x / DEG).toFixed(0)]; });
    // ---- salto
    { poe({ v: [0, 0, -4] }); let vy = 6.3, y = 0, recolhe = 0, lado = 0; const base = J.ankL.y; b.onGround = false;
      anda(2, () => { if (b.onGround) return; vy -= 18 * (1 / 60); y += vy / 60; if (y <= 0) { y = 0; b.onGround = true; b.vel.set(0, 0, 0); } b.pos.y = y; recolhe = Math.max(recolhe, B.ftL.position.y - base); });
      poe(); const alt = B.pel.position.y; let dip = 0; b.onGround = false; b.pos.y = 1.2; vy = 0; y = 1.2; anda(1.6, () => { if (!b.onGround) { vy -= 18 / 60; y += vy / 60; if (y <= 0) { y = 0; b.onGround = true; } b.pos.y = y; } else dip = Math.max(dip, alt - B.pel.position.y); }); o.salto = { recolhe: +recolhe.toFixed(2), cede: +dip.toFixed(3), volta: +(alt - B.pel.position.y).toFixed(3) }; }
    // ---- impacto
    const imp = (dir, part, at) => { poe(); const u0 = B.upp.rotation.clone(), y0 = B.pel.position.y; let e = [0, 0, 0], q = 0; m.flinch(b, dir, part, 40, at && { x: b.pos.x + at, y: 1.3, z: b.pos.z }); anda(1.2, () => { const u = B.upp.rotation; for (const [i, k] of ['x', 'y', 'z'].entries()) if (Math.abs(u[k] - u0[k]) > Math.abs(e[i])) e[i] = u[k] - u0[k]; q = Math.max(q, y0 - B.pel.position.y); }); return [...e.map((x) => +(x / DEG).toFixed(1)), +q.toFixed(3), +(Math.abs(B.upp.rotation.x - u0.x) / DEG).toFixed(1)]; };
    o.frente = imp({ x: 0, y: 0, z: 1 }, 'body', 0.18); o.costas = imp({ x: 0, y: 0, z: -1 }, 'body', 0); o.lado = imp({ x: 1, y: 0, z: 0 }, 'body', 0); o.perna = imp({ x: 0, y: 0, z: 1 }, 'legs', 0);
    { poe(); b.spawnProtect = 0; const n = m.react.back.v; g.applyDamage(b, 20, g.player, 'body', new V(0, 0, 1), WEAPONS.kestrel); o.ligado = m.react.back.v !== n && b.alive; }
    // ---- arremesso
    { poe(); const rel = () => B.haL.position.clone(); const p0 = rel(); let topo = 0, fr = 0; m.toss(); anda(0.7, () => { const p = rel(); topo = Math.max(topo, p.y - B.uaL.position.y); fr = Math.max(fr, B.uaL.position.z - p.z); }); o.lanca = [+topo.toFixed(2), +fr.toFixed(2), +rel().distanceTo(p0).toFixed(3)]; }
    // ---- recarga de cada arma: a mão sai, volta e o cotovelo não estica além do braço
    o.recarga = {}; for (const id of Object.keys(WEAPONS)) { const d = WEAPONS[id]; if (!d.reload || d.melee || d.rocket || d.model.type === 'gauntlet' || !d.mag || id === 'neblina' || id === 'pinha') continue; poe({ arma: id, t: 0.5 }); const w = b.weapon, gh = () => { m.root.updateWorldMatrix(true, true); return m.gunHolder.worldToLocal(m.body.localToWorld(B.haL.position.clone())); }, p0 = gh(); w.mag = 0; w.reserve = 200; w.startReload(); let ida = 0, estica = 0; anda(Math.min(9, d.reload * 1.02), () => { w.update(1 / 60); ida = Math.max(ida, gh().distanceTo(p0)); const R = m.armRest[m.grip]; for (const x of ['L', 'R']) estica = Math.max(estica, Math.abs(B[`ua${x}`].position.distanceTo(B[`fa${x}`].position) - R[`ua${x}`].distanceTo(R[`fa${x}`]))); }); anda(1.2, () => w.update(1 / 60)); o.recarga[id] = [+ida.toFixed(2), +gh().distanceTo(p0).toFixed(2), +estica.toFixed(3)]; }
    // ---- zonas de acerto contra a malha visível
    const contorno = (q) => { poe({ arma: 'kestrel', ...q }); m.root.updateMatrixWorld(true); const ms = []; m.body.traverse((x) => { if (x.isSkinnedMesh && x.visible && !/mochila|antena/.test(x.name)) { x.computeBoundingSphere(); ms.push(x); } });
      const rc = new THREE.Raycaster(); let vis = 0, fura = 0, zona = 0, vazio = 0;
      for (let a = 0; a < 4; a++) { const an = a * Math.PI / 2 + 0.4, d = new V(-Math.sin(an), 0, -Math.cos(an)), rt = new V(d.z, 0, -d.x); for (let y = 0.05; y < 1.95; y += 0.05) for (let x = -0.6; x <= 0.6; x += 0.05) { const p = b.pos.clone().addScaledVector(d, -4).addScaledVector(rt, x); p.y += y; rc.set(p, d); const v = rc.intersectObjects(ms, false).length > 0, h = !!b.hitRay(p, d, 10); if (v) { vis++; if (!h) fura++; } if (h) { zona++; if (!v) vazio++; } } }
      return [+(100 * fura / vis).toFixed(1), +(100 * vazio / zona).toFixed(1)]; };
    o.zonas = { parado: contorno({}), agachado: contorno({ c: 1 }), correndo: contorno({ v: [0, 0, -5.5] }), cima: contorno({ pitch: 0.7 }) };
    // girar o corpo inteiro não muda o que se acerta; mão à frente do rosto não protege
    { let dif = 0, n = 0; poe({ v: [0, 0, -4] }); const base = []; const ys = []; for (let i = 0; i < 200; i++) { const x = rnd(-0.4, 0.4), y = rnd(0, 1.8); ys.push([x, y]); const h = b.hitRay(new V(b.pos.x + x, y, b.pos.z - 5), new V(0, 0, 1), 20); base.push(h ? [h.part, h.t] : null); }
      const yaw = 1.1; b.yaw = yaw; const R = new THREE.Matrix4().makeRotationY(yaw); ys.forEach(([x, y], i) => { n++; const p = new V(x, 0, -5).applyMatrix4(R), d = new V(0, 0, 1).transformDirection(R), h = b.hitRay(new V(b.pos.x + p.x, y, b.pos.z + p.z), d, 20); if (!!h !== !!base[i] || (h && (h.part !== base[i][0] || Math.abs(h.t - base[i][1]) > 1e-4))) dif++; }); o.giro = [dif, n]; }
    { poe({ arma: 'kestrel' }); const h = B.head.position, p = new V(b.pos.x + h.x + 0.036, h.y + 0.11, b.pos.z - 5), q = b.hitRay(p, new V(0, 0, 1), 20); o.rosto = q && q.part; const k = B.shL.position, e = b.hitRay(new V(b.pos.x + (B.ftL.position.x + B.ftR.position.x) / 2, 0.25, b.pos.z - 5), new V(0, 0, 1), 20); o.entrePernas = e && e.part; void k; }
    { const p = new V(b.pos.x, 1.2, b.pos.z - 5), d = new V(0, 0, 1); const t0 = performance.now(); for (let i = 0; i < 5000; i++) b.hitRay(p, d, 20); o.msRaio = +((performance.now() - t0) / 5000).toFixed(5); }
    // ---- mortes: cada tipo termina no chão, sem afundar, e o corpo se levanta inteiro ao renascer
    o.mortes = []; for (const k of [0, 1, 2, 4]) { poe({ v: [0, 0, -4] }); const D = planDeath(g.world, b, { dir: new V(0, 0, 1), part: k === 2 ? 'legs' : 'body', def: WEAPONS.kestrel, from: { x: b.pos.x, z: b.pos.z - 9 } }); D.k = k; b.death = D; b.alive = false; anda(3); m.root.updateWorldMatrix(true, true); let mn = 9, mx = -9; for (const n of ['pel', 'upp', 'head', 'thL', 'thR', 'shL', 'shR', 'ftL', 'ftR', 'uaL', 'uaR', 'haL', 'haR']) { const y = B[n].getWorldPosition(new V()).y; mn = Math.min(mn, y); mx = Math.max(mx, y); } o.mortes.push([k, +mn.toFixed(2), +mx.toFixed(2), !!m.dropped]); }
    poe(); o.renasce = [+B.head.position.y.toFixed(2), m.gun.group.parent === m.gunHolder, +m.react.air.toFixed(2)];
    // ---- jogador da rede: no ar também no ponto mais alto do salto; no chão ao andar
    { const p = new Proxy({ id: 77, name: 'C', team: 'B', color: 0x3399ff, peerId: 3 }); await p.model.whenReady; let y = 0, vy = 6.3, ar = 0, tot = 0, mxAir = 0; p.applyNet(P[0], 0, P[1], 0, 0, 0, 'kestrel'); for (let i = 0; i < 30; i++) p.update(1 / 60, g); const chaoAntes = p.onGround; for (let i = 0; i < 40; i++) { vy -= 18 / 60; y = Math.max(0, y + vy / 60); p.applyNet(P[0], y, P[1], 0, 0, 0, 'kestrel'); p.update(1 / 60, g); if (p.pos.y > 0.12) { tot++; if (!p.onGround) ar++; } mxAir = Math.max(mxAir, p.model.react.air); } for (let i = 0; i < 40; i++) p.update(1 / 60, g); o.rede = [chaoAntes, ar, tot, +mxAir.toFixed(2), p.onGround]; }
    return o;
  });
  ok('ossos com comprimento fixo, joelho para a frente', r.juntas.osso < 0.004 && r.juntas.joelhoAoContrario === 0 && r.juntas.nan === 0 && r.juntas.pe > -0.03, r.juntas);
  ok('arma aponta para a mira e o tronco acompanha', r.mira.every((x) => Math.abs(x[1]) < 3) && r.mira[4][2] - r.mira[0][2] > 25, r.mira);
  ok('salto recolhe a perna; joelhos cedem ao pousar e voltam', r.salto.recolhe > 0.2 && r.salto.cede > 0.04 && Math.abs(r.salto.volta) < 0.02, r.salto);
  ok('impacto empurra para o lado certo e passa', r.frente[0] > 3 && r.frente[1] < -3 && r.costas[0] < -3 && r.lado[2] < -3 && r.perna[3] > 0.03 && r.frente[4] < 1.5 && r.ligado, { frente: r.frente, costas: r.costas, lado: r.lado, perna: r.perna });
  ok('arremesso: braço por cima, à frente e de volta à arma', r.lanca[0] > 0.2 && r.lanca[1] > 0.3 && r.lanca[2] < 0.03, r.lanca);
  const R = Object.entries(r.recarga); ok(`recarga em ${R.length} armas: a mão sai e volta`, R.length > 8 && R.every(([, x]) => x[0] > 0.1 && x[1] < 0.04 && x[2] < 0.01), r.recarga);
  ok('zonas de acerto seguem o corpo (% visível sem zona, % zona no vazio)', Object.values(r.zonas).every((x) => x[0] < 10 && x[1] < 12), r.zonas);
  ok('zonas giram com o corpo; rosto e vão das pernas', r.giro[0] === 0 && r.rosto === 'head' && r.entrePernas === null, { giro: r.giro, rosto: r.rosto, vao: r.entrePernas, msPorRaio: r.msRaio });
  ok('mortes terminam deitadas, sem afundar, e o corpo renasce inteiro', r.mortes.every((x) => x[1] > -0.05 && x[2] < 0.75 && x[3]) && r.renasce[0] > 1.4 && r.renasce[1], { mortes: r.mortes, renasce: r.renasce });
  ok('salto visto pela rede', r.rede[0] && r.rede[1] >= r.rede[2] - 2 && r.rede[3] > 0.8 && r.rede[4], r.rede);
  console.log('falhas', falhas, 'erros', s.errors.length, s.errors.slice(0, 4));
  await s.fechar(); process.exit(falhas || s.errors.length ? 1 : 0);
})();
