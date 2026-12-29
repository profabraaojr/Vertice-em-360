// Granadas de mão: precisão da trajetória, quique, dano com abrigo, fumaça, bots, rede e botões do celular.
const { abrir } = require('./lib.cjs');
let falhas = 0;
const conferir = (n, ok, d = '') => { if (!ok) falhas++; console.log(ok ? 'ok   ' : 'FALHA', n, d); };
(async () => {
  const s = await abrir();
  const r = await s.page.evaluate(async () => {
    const T = window.T, a = T.app, o = {};
    const { flyStep } = await import('./js/granadas.js'), { World } = await import('./js/physics.js'), { Vector3: V } = await import('three');
    // lugar aberto do mapa, com espaço à frente
    const aberto = (n = 16) => {
      const w = T.g.world;
      for (let x = -26; x <= 26; x += 1) for (let z = 26; z >= -10; z -= 1) if (!w.overlapsAny(x - 1.5, 0.05, z - n, x + 1.5, 5, z + 1)) return { x, z };
      return null;
    };
    const posto = (p, x, z) => { p.spawnAt(x, z, 0); p.resetView && p.resetView(); p.spawnProtect = 0; };
    const larga = (key, segura = 0.4, fn) => { T.press(key); T.run(segura, fn); T.release(); T.run(0.05); };

    // ---- voo num mundo de teste
    const w = new World([{ min: [-5, 0, -6], max: [5, 4, -5.5], mat: 'concrete' }]);
    const b = { p: new V(0, 1.5, 0), v: new V(0, 3, -9), rest: false }; let q = 0, ymin = 9, zmin = 0;
    for (let i = 0; i < 900 && !b.rest; i++) { if (flyStep(w, b) === 1) q++; ymin = Math.min(ymin, b.p.y); zmin = Math.min(zmin, b.p.z); }
    o.quique = { q, ymin, zmin, parou: b.rest, z: b.p.z };
    // 400 lançamentos ao acaso dentro de um mapa: nenhuma termina dentro de uma caixa
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 0 }); let dentro = 0, n = 0;
    for (let i = 0; i < 400; i++) {
      const x = Math.random() * 56 - 28, z = Math.random() * 56 - 28; if (T.g.world.overlapsAny(x - 0.2, 1, z - 0.2, x + 0.2, 2, z + 0.2)) continue;
      const g = { p: new V(x, 1.5, z), v: new V(Math.random() * 30 - 15, Math.random() * 14 - 4, Math.random() * 30 - 15), rest: false }; n++;
      for (let k = 0; k < 600 && !g.rest; k++) flyStep(T.g.world, g);
      const c = ['x', 'y', 'z'], solida = T.g.world.boxes.some((b) => !b.fina && c.every((e, i) => g.p[e] > b.min[i] && g.p[e] < b.max[i])); // peças com forma própria: tests/fisica.cjs
      if (solida || g.p.y < 0) dentro++;
    }
    o.dentro = [dentro, n];

    // ---- a marca da mira é onde a granada bate, em taxas de quadros diferentes
    const c = aberto(); o.precisao = [];
    for (const dt of [1 / 60, 1 / 25, 1 / 144]) {
      const p = T.g.player; posto(p, c.x, c.z); p.pitch = 0.05; T.g.grenades.clear();
      T.press('Digit4'); T.run(0.3, null, dt);
      const m = T.g.grenades.mark.position.clone(), mira = p.nadeAim, tiros = p.shots;
      a.input.mouse.left = a.input.mouse.leftPressed = true; T.run(0.1, null, dt); const semTiro = p.shots === tiros; a.input.mouse.left = false;
      T.release(); let hit = null; const nb = a.audio.nadeBounce; a.audio.nadeBounce = (q) => { hit = hit || q.clone(); };
      T.run(3, () => !!hit, dt); a.audio.nadeBounce = nb;
      o.precisao.push({ mira, semTiro, erro: hit ? Math.hypot(hit.x - m.x, hit.z - m.z) : 99, resta: p.nades.pinha });
    }
    // segunda granada na mesma vida: não sai; botão direito desiste sem gastar; pausa também
    { const p = T.g.player; T.g.grenades.clear(); larga('Digit4'); o.segunda = T.g.grenades.list.length;
      T.press('Digit5'); T.run(0.2); a.input.mouse.rightPressed = true; T.run(0.1); T.release(); T.run(0.2); o.desistiu = [T.g.grenades.list.length, p.nades.neblina];
      T.run(0.6); T.press('Digit5'); T.run(0.2); a.pause(); a.resume(); a.input.locked = true; T.release(); T.run(0.2); o.pausa = [T.g.grenades.list.length, p.nades.neblina]; }

    // ---- dano: perto, longe e atrás de abrigo
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 3 }); { const g = T.g, [b1, b2, b3] = g.bots, k = aberto(12), ex = (dx, dz) => ({ x: k.x + dx, z: k.z - 6 + dz });
      for (const b of g.bots) { b.ctrl = () => true; }
      const pt = ex(0, 0), wall = { min: [k.x - 1.4, 0, k.z - 8], max: [k.x + 1.4, 3, k.z - 7.8], mat: 'concrete' };
      posto(b1, pt.x + 1.2, pt.z); posto(b2, pt.x, pt.z + 4.5); posto(b3, pt.x, pt.z - 2.6); g.world.boxes.push(wall);
      posto(g.player, k.x, k.z + 30 > 28 ? k.z : k.z); g.player.pos.set(k.x + 40, 0, k.z);
      const { WEAPONS } = await import('./js/config.js');
      const h = g.bots.map((b) => b.health); g.ordnance.explode(new V(pt.x, 0.05, pt.z), g.player, WEAPONS.pinha, 'g0', new V(0, 1, 0));
      o.dano = g.bots.map((b, i) => h[i] - Math.max(0, b.health)); g.world.boxes.pop(); }

    // ---- fumaça: tapa a visão de todos e depois some
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 1 }); { const g = T.g, b = g.bots[0], p = g.player, k = aberto(16), ver = () => { b.target = null; b.targetVisible = false; b.yaw = Math.PI; b.perceive(g); return b.targetVisible; };
      b.ctrl = () => true; posto(p, k.x, k.z); posto(b, k.x, k.z - 13); o.ve = [ver()];
      g.grenades.release(new V(k.x, 0.05, k.z - 6.5)); T.run(4); o.ve.push(ver()); o.nuvens = g.grenades.smoke.list.length;
      T.run(14); o.ve.push(ver()); T.run(3); o.sobrou = [g.grenades.smoke.list.length, g.grenades.clouds.length]; }

    // ---- bots: lançam com moderação e fogem
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 7, difficulty: 'elite' }); { const g = T.g; let l = 0, f = 0, eu = 0; const o0 = g.grenades.launch.bind(g.grenades);
      g.grenades.launch = (sh, id, ...r) => { if (id === 'pinha') l++; else f++; return o0(sh, id, ...r); };
      const ap = g.applyDamage.bind(g); g.applyDamage = (v, d, at, pa, di, def) => { if (def && def.id === 'pinha' && v === at) eu++; return ap(v, d, at, pa, di, def); };
      T.run(90, null, 1 / 30); o.bots = { pinhas: l, fumacas: f, emSi: eu }; delete g.grenades.launch; g.applyDamage = ap; delete g.applyDamage; }
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 1, difficulty: 'veterano' }); { const g = T.g, b = g.bots[0], k = aberto(12); posto(g.player, -k.x, -k.z); posto(b, k.x, k.z - 5); b.passive = true;
      g.grenades.launch(g.player, 'pinha', new V(k.x + 0.6, 0.5, k.z - 5), new V(0, 0, 0)); T.run(3); o.fuga = Math.hypot(b.pos.x - k.x, b.pos.z - k.z + 5); }
    // treino repõe; estande não tem
    T.start({ map: 'ferrugem', mode: 'training', bots: 0 }); { larga('Digit4'); const d0 = T.g.player.nades.pinha; T.run(5.5); o.treino = [d0, T.g.player.nades.pinha]; }

    // ---- rede: o anfitrião confere o pedido; o convidado recebe voo, fumaça e explosão
    T.start({ map: 'ferrugem', mode: 'ffa', bots: 0 }); { const g = T.g, { Proxy } = await import('./js/remote.js'), k = aberto(16), env = [];
      const net = g.net, coop = g.coop; const r1 = new Proxy({ id: 101, name: 'Colega', team: 'B', color: 0x3399ff, peerId: 7 });
      g.fxQueue = []; g.snapT = 0; g.coop = true;
      g.net = { role: 'host', broadcast() {}, sendTo() {}, send(p, m) { if (m.t === 'fx') env.push(...m.l); }, connectedPeers: [{ id: 9 }] };
      r1.setLoadout('kestrel', 'vp9'); r1.spawnAt(k.x, k.z, 0); g.combatants.push(r1);
      const pede = (m) => { g.hostHandle(7, { t: 'nade', k: 'pinha', o: [k.x, 1.5, k.z], v: [0, 4, -12], ...m }); return g.grenades.list.length; };
      o.rede = [pede({ k: 'constructor' }), pede({ v: [NaN, 0, 0] }), pede({ o: 'x' }), pede({}), pede({}), r1.nades.pinha];
      const voo = g.fxQueue.find((f) => f.k === 'gr'); g.fxQueue = [];
      T.run(4); o.explodiu = env.some((f) => f.k === 'ex' && f.rid === `g${voo.rid}`); const ex = env.find((f) => f.k === 'ex');
      g.combatants.pop(); g.net = net; g.coop = coop; g.grenades.clear();
      g.clientFx(JSON.parse(JSON.stringify(voo))); let fim = null; T.run(3.3, () => { const n = g.grenades.list[0]; if (n && n.fuse > 0) fim = n.p.clone(); });
      o.convidado = { desvio: Math.hypot(fim.x - ex.p[0], fim.z - ex.p[2]), antes: g.grenades.list.length }; g.clientFx(ex); o.convidado.depois = g.grenades.list.length;
      g.clientFx({ k: 'fu', id: -1, rid: 5, p: [k.x, 0.05, k.z - 5] }); o.convidado.fumaca = g.grenades.clouds.length; }
    a.quitToMenu(); o.limpo = [T.g.grenades.list.length, T.g.grenades.clouds.length];
    return o;
  });
  console.log(JSON.stringify(r));
  conferir('quica na parede e no chão e para', r.quique.q >= 3 && r.quique.parou && r.quique.zmin > -5.5 && r.quique.ymin > 0);
  conferir('nenhuma granada entra em parede ou chão', r.dentro[0] === 0, r.dentro.join('/'));
  conferir('cai onde a mira mostrou', r.precisao.every((x) => x.mira === 'pinha' && x.semTiro && x.erro < 0.3 && x.resta === 0), r.precisao.map((x) => x.erro.toFixed(2)).join(' '));
  conferir('uma por vida; botão direito e pausa desistem', r.segunda === 0 && `${r.desistiu}|${r.pausa}` === '0,1|0,1');
  conferir('dano cai com a distância e respeita abrigo', r.dano[0] > 90 && r.dano[1] > 15 && r.dano[1] < 70 && r.dano[2] === 0, r.dano.join(' '));
  conferir('fumaça tapa a visão do bot e se desfaz', r.ve.join() === 'true,false,true' && r.sobrou.join() === '0,0');
  conferir('bots lançam com moderação', r.bots.pinhas >= 1 && r.bots.pinhas <= 14, JSON.stringify(r.bots));
  conferir('bot foge da granada', r.fuga > 5, r.fuga.toFixed(1));
  conferir('treino repõe a granada', r.treino.join() === '0,1');
  conferir('anfitrião recusa pedido inválido e a segunda granada', r.rede.join() === '0,0,0,1,1,0');
  conferir('convidado vê o mesmo voo, a explosão e a fumaça', r.explodiu && r.convidado.desvio < 0.3 && r.convidado.antes === 1 && r.convidado.depois === 0 && r.convidado.fumaca === 1, r.convidado.desvio.toFixed(2));
  conferir('sair da partida limpa tudo', r.limpo.join() === '0,0');
  // treino: a reposição das granadas não pode prender a arma abaixada
  const tr = await s.page.evaluate(() => {
    const T = window.T, a = T.app, o = {};
    for (const mode of ['training', 'ffa']) {
      T.start({ map: 'ferrugem', mode, bots: 0 }); T.run(4);
      const p = T.g.player, w = p.weapon, m = w.mag; o[mode] = [p.nadeT > 0, +(a.viewmodel.nadeK || 0).toFixed(2)];
      a.input.mouse.left = true; T.run(0.5); a.input.mouse.left = false; o[mode].push(m - w.mag);
      T.press('KeyR'); T.run(0.1); T.release('KeyR'); T.run(w.def.reload + 0.3); o[mode].push(w.mag === w.def.mag);
    }
    return o;
  });
  conferir('no treino a arma aparece, atira e recarrega', ['training', 'ffa'].every((k) => !tr[k][0] && tr[k][1] === 0 && tr[k][2] > 0 && tr[k][3]), JSON.stringify(tr));
  if (s.errors.length) falhas++;
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 5));
  await s.fechar();

  // celular: segurar o botão, arrastar para mirar e soltar
  const m = await abrir({ device: 'Pixel 7 landscape', query: '?touch' });
  const t = await m.page.evaluate(() => {
    const T = window.T, a = T.app; T.start({ map: 'ferrugem', mode: 'ffa', bots: 0 }); T.run(0.3);
    const tc = a.touchUI, bt = () => { tc.sync(); return tc.rects.find((r) => r.e.cmd === 'pinha'); }, r = bt(); if (!r) return null;
    const ev = (x, y) => ({ pointerId: 9, clientX: x, clientY: y, preventDefault() {} }), y0 = T.g.player.yaw;
    const o = { visivel: r.available, tam: Math.round(r.size) };
    tc.onDown(ev(r.cx, r.cy)); T.run(0.2); o.mira = T.g.player.nadeAim; tc.onMove(ev(r.cx + 40, r.cy - 10)); T.run(0.1); o.girou = T.g.player.yaw !== y0;
    tc.onUp(ev(r.cx + 40, r.cy - 10)); T.run(0.1); o.lancou = T.g.grenades.list.length; o.some = bt().available; return o;
  });
  console.log(JSON.stringify(t));
  conferir('botão do celular mira e lança', t && t.visivel && t.tam >= 44 && t.mira === 'pinha' && t.girou && t.lancou === 1 && !t.some);
  if (m.errors.length) { falhas++; console.log(m.errors.slice(0, 4)); }
  await m.fechar();
  console.log('falhas', falhas); process.exit(falhas ? 1 : 0);
})();
