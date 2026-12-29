// Sons: timbre por arma, piso, recarga, direção, paredes, ambiente e o que toca durante a partida.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir({ viewport: { width: 480, height: 270 } });
  let falhas = 0;
  const ok = (nome, c, d) => { if (!c) falhas++; console.log(c ? 'ok   ' : 'FALHA', nome, JSON.stringify(d)); };
  const r = await s.page.evaluate(async () => {
    const { AudioEngine } = await import('/js/audio.js');
    const { WEAPONS } = await import('/js/config.js');
    const { PISOS, temposRecarga, pisoEm } = await import('/js/sons.js');
    const { CENAS } = await import('/js/ambiente.js');
    const out = {}, SR = 32000;
    // grava o que fn tocar num contexto à parte
    const grava = async (dur, fn, prep) => {
      const c = new OfflineAudioContext(2, SR * dur, SR), e = new AudioEngine();
      e.init(c); e.setVolumes(1, 1, 0, 1);
      for (const g of [e.master, e.sfx, e.ambBus]) { g.gain.cancelScheduledValues(0); g.gain.value = 1; }
      e.updateListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
      if (prep) prep(e);
      fn(e, c);
      const b = await c.startRendering();
      return [b.getChannelData(0), b.getChannelData(1)];
    };
    const rms = (x, a = 0, b = x.length) => { let q = 0; for (let i = a; i < b; i++) q += x[i] * x[i]; return Math.sqrt(q / (b - a)); };
    const db = (v) => 20 * Math.log10(v + 1e-9);
    // energia em faixas de oitava (Goertzel esparso)
    const BANDAS = [60, 120, 240, 480, 960, 1900, 3800, 7600];
    const espectro = (x, a, n) => BANDAS.map((f0) => { let e = 0; for (const m of [0.8, 0.9, 1, 1.12, 1.25]) { const w = 2 * Math.PI * f0 * m / SR, k = 2 * Math.cos(w); let p = 0, q = 0; for (let i = 0; i < n; i++) { const y = (x[a + i] || 0) + k * p - q; q = p; p = y; } e += p * p + q * q - k * p * q; } return 10 * Math.log10(e + 1e-9); });
    const marca = (x) => { const v = [...espectro(x, 0, 1600), ...espectro(x, 1600, 4800), ...espectro(x, 6400, 9600)].map((q) => Math.max(q, -25)); return v; };
    const media = async (n, dur, fn) => { let m = null; for (let i = 0; i < n; i++) { const v = marca((await grava(dur, fn))[0]); m = m ? m.map((q, j) => q + v[j] / n) : v.map((q) => q / n); } return m; };
    const dist = (a, b) => Math.sqrt(a.reduce((q, v, i) => q + (v - b[i]) ** 2, 0) / a.length);
    const pares = (m) => { const k = Object.keys(m), v = []; for (let i = 0; i < k.length; i++) for (let j = i + 1; j < k.length; j++) v.push([+dist(m[k[i]], m[k[j]]).toFixed(1), k[i], k[j]]); return v.sort((a, b) => a[0] - b[0]); };
    // armas
    const armas = {};
    const ids = Object.keys(WEAPONS).filter((id) => !WEAPONS[id].melee && !WEAPONS[id].nade && id !== 'rpg');
    await Promise.all(ids.map(async (id) => { armas[id] = await media(24, 0.6, (e) => e.shot(WEAPONS[id].sound)); }));
    const ref = await media(24, 0.6, (e) => e.shot(WEAPONS.tempest.sound));
    out.armas = ids.length; out.armasPerto = pares(armas).slice(0, 4); out.mesmaArma = +dist(ref, armas.tempest).toFixed(1);
    // pisos
    const pisos = {}, nivel = {};
    await Promise.all(Object.keys(PISOS).map(async (id) => { pisos[id] = await media(6, 0.6, (e) => e.footstep(0.6, null, id)); nivel[id] = +db(rms((await grava(0.4, (e) => e.footstep(0.6, null, id)))[0])).toFixed(1); }));
    out.pisosPerto = pares(pisos).slice(0, 3); out.nivelPisos = nivel;
    // de onde vem: passo à direita, à esquerda, à frente, atrás
    const lado = async (x, z, prep) => { const b = await grava(0.5, (e) => { for (let i = 0; i < 12; i++) e.footstep(0.12, { x, y: 0, z }, 'concreto'); }, (e) => { let q = 1; const d = e.noise.getChannelData(0); for (let i = 0; i < d.length; i++) { q = (q * 16807) % 2147483647; d[i] = q / 1073741823 - 1; } if (prep) prep(e); }); const a = Math.exp(-2 * Math.PI * 1500 / SR); const f = [0, 0, 0, 0]; let H = 0, L = 0; for (const v of b[0]) { let h = v; for (let i = 0; i < 4; i++) { f[i] = a * f[i] + (1 - a) * h; h -= f[i]; } L += f[0] * f[0]; H += h * h; } return { l: db(rms(b[0])), r: db(rms(b[1])), agudo: 10 * Math.log10(H / L) }; };
    const [dir, esq, fr, tr] = await Promise.all([lado(10, 0), lado(-10, 0), lado(0, -10), lado(0, 10)]);
    out.direita = +(dir.r - dir.l).toFixed(1); out.esquerda = +(esq.l - esq.r).toFixed(1); out.atrasMenosAgudo = +(fr.agudo - tr.agudo).toFixed(1);
    const muro = await lado(0, -10, (e) => { e.world = { clear: () => false }; });
    out.paredeAbafa = +(fr.agudo - muro.agudo).toFixed(1); out.paredeAudivel = +(Math.max(muro.l, muro.r)).toFixed(1);
    // propagação: 100 m
    const b = (await grava(0.8, (e) => e.shot(WEAPONS.m82.sound, { x: 0, y: 1.6, z: -100 })))[0]; let i0 = 0; while (Math.abs(b[i0]) < 0.002 && i0 < b.length) i0++; out.atraso = +(i0 / SR).toFixed(3);
    { let pk = 0; for (const x of await grava(0.6, (e) => { for (const id of ['m82', 'cometa', 'bulldog', 'tempest']) e.shot(WEAPONS[id].sound); })) for (const v of x) pk = Math.max(pk, Math.abs(v)); out.pico = +pk.toFixed(3); }
    // ambiente em cada mapa comparado ao passo inimigo a 12 m
    const passo = (await grava(0.2, (e) => e.footstep(0.8, { x: 0, y: 0, z: -12 }, 'terra')))[0]; out.passo12 = +db(rms(passo)).toFixed(1);
    out.ambiente = {};
    for (const k of Object.keys(CENAS)) {
      const f = async (dentro) => { const x = (await grava(4, (e) => { e.ambBus.gain.value = 0.6; e.ambience.start(k); for (let i = 0; i < 120; i++) e.ambience.update(1 / 30, 3, dentro); }))[0]; return db(rms(x, SR * 2)); };
      out.ambiente[k] = [+(await f(false)).toFixed(1), +(await f(true)).toFixed(1)];
    }
    // recarga: tempos crescentes e dentro da recarga, e cancelada não soa
    out.recarga = ids.every((id) => { const t = temposRecarga(WEAPONS[id]).map((q) => q[0]); return t.length >= 2 && t.every((q, i) => q > 0 && q < 1 && (!i || q > t[i - 1])); });
    out.recargaCheia = +db(rms((await grava(3, (e) => e.reload(WEAPONS.tempest)))[0], SR)).toFixed(1);
    out.recargaCancelada = +db(rms((await grava(3, (e) => { e.reload(WEAPONS.tempest); e.stopReload(); }))[0], SR)).toFixed(1);

    // ---- na partida
    const a = T.app, au = a.audio, log = [];
    au.init();
    for (const n of ['footstep', 'reload', 'stopReload', 'bolt', 'land']) { const f = au[n]; au[n] = function (...x) { log.push([n, ...x]); return f.apply(this, x); }; }
    out.pisosMapa = {};
    for (const map of ['ferrugem', 'selva', 'ruinas', 'noite']) {
      T.start({ map, mode: 'ffa', bots: 3, botsShoot: false }); await a.map.ready; log.length = 0;
      const g = T.g, p = g.player; T.run(45, (t) => { if (log.filter((q) => q[0] === 'footstep' && q[2]).length > 5) return true; p.health = 100; p.spawnProtect = 9; const b = g.bots[Math.floor(t / 4) % 3]; if (b) { p.pos.set(b.pos.x, 9, b.pos.z); p.vel.set(0, 0, 0); } });
      const passos = log.filter((q) => q[0] === 'footstep' && q[2]);
      out.pisosMapa[map] = { passos: passos.length, tipos: [...new Set(passos.map((q) => q[3]))], cena: !!au.ambience.bus };
      const cx = g.world.boxes.find((q) => q.max[1] > 0.9 && q.max[1] < 1.3 && q.min[1] === 0 && !g.world.overlapsAny((q.min[0] + q.max[0]) / 2 - 0.3, q.max[1] + 0.02, (q.min[2] + q.max[2]) / 2 - 0.3, (q.min[0] + q.max[0]) / 2 + 0.3, 3, (q.min[2] + q.max[2]) / 2 + 0.3));
      out.pisosMapa[map].caixa = cx && [cx.mat, pisoEm(g.world, g.map, { x: (cx.min[0] + cx.max[0]) / 2, y: cx.max[1], z: (cx.min[2] + cx.max[2]) / 2 })];
    }
    // agachado não faz barulho; aliado soa mais baixo; troca de arma corta a recarga
    T.start({ mode: 'tdm', bots: 5, botsShoot: false }); await a.map.ready; T.run(0.5);
    const g = T.g, p = g.player, bot = g.bots[0], anda = (q) => { log.length = 0; bot.pos.set(p.pos.x + 3, 0, p.pos.z); bot.onGround = true; bot.vel.set(4, 0, 0); bot.crouching = q; bot.crouchT = q ? 1 : 0; for (let i = 0; i < 90; i++) bot.walkSound(1 / 60, g); const f = log.filter((x) => x[0] === 'footstep'); return [f.length, f[0] && f[0][1]]; };
    bot.team = p.team === 'A' ? 'B' : 'A'; const time0 = bot.team; out.emPe = anda(false); out.agachado = anda(true); bot.team = p.team; out.aliado = anda(false); bot.team = time0;
    // convidado da rede: passos e recarga também se ouvem
    { const { Proxy } = await import('/js/remote.js'); const c = new Proxy({ id: 99, name: 'x', team: time0, color: 0xffffff }); c.alive = true; log.length = 0; let x = p.pos.x + 3; for (let i = 0; i < 90; i++) { x += 4 / 60; c.applyNet(x, 0, p.pos.z, 0, 0, 0, 'tempest', 4, 0); c.applyPosture(i > 40 ? 2 : 1, 0); c.update(1 / 60, g); } out.rede = [log.filter((q) => q[0] === 'footstep').length, log.filter((q) => q[0] === 'reload').length]; }
    p.weapon.mag = 1; log.length = 0; T.press('KeyR'); T.run(0.1); T.release(); out.recarregou = log.some((q) => q[0] === 'reload' && !q[2]); p.switchTo(p.slot === 'primary' ? 'secondary' : 'primary', g); out.cortou = log.some((q) => q[0] === 'stopReload' && !q[1]) && !au.recargas.has(au);
    a.pause(); out.pausa = !au.ambience.bus; a.resume(); T.run(0.1); out.volta = !!au.ambience.bus;
    // custo: um segundo de tiroteio cheio
    const t0 = performance.now(); for (let i = 0; i < 100; i++) au.shot(WEAPONS.tempest.sound, { x: 5 + i % 7, y: 1.5, z: 8 }); out.msPorTiro = +((performance.now() - t0) / 100).toFixed(3);
    return out;
  });
  ok('armas todas distintas entre si', r.armasPerto[0][0] > 1.5 && r.armasPerto[0][0] > 1.4 * r.mesmaArma, { armas: r.armas, maisParecidas: r.armasPerto, mesmaArmaDuasVezes: r.mesmaArma });
  ok('pisos distintos entre si', r.pisosPerto[0][0] > 2.2 * r.mesmaArma, r.pisosPerto);
  const nv = Object.values(r.nivelPisos); ok('nenhum piso esconde o passo', Math.max(...nv) - Math.min(...nv) < 9, r.nivelPisos);
  ok('direita e esquerda', r.direita > 6 && r.esquerda > 6, [r.direita, r.esquerda]);
  ok('atrás soa mais fechado que à frente', r.atrasMenosAgudo > 2, r.atrasMenosAgudo);
  ok('parede abafa sem calar', r.paredeAbafa > 4 && r.paredeAudivel > -60, [r.paredeAbafa, r.paredeAudivel]);
  ok('atraso do som a 100 m', Math.abs(r.atraso - 0.294) < 0.03, r.atraso);
  ok('ambiente abaixo do passo inimigo a 12 m', Object.values(r.ambiente).every((q) => q[0] < r.passo12 - 6 && q[1] < r.passo12 - 6 && q[0] > -75), { passo: r.passo12, ambiente: r.ambiente });
  ok('tiros somados não estouram a saída', r.pico < 1, r.pico);
  ok('recarga', r.recarga && r.recargaCheia > -60 && r.recargaCancelada < -90, [r.recargaCheia, r.recargaCancelada]);
  ok('passos dos bots pelo piso de cada mapa', Object.values(r.pisosMapa).every((q) => q.passos > 0 && q.cena), r.pisosMapa);
  ok('em cima de caixa', r.pisosMapa.ferrugem.caixa[1] !== 'terra' && r.pisosMapa.ruinas.caixa[1] === 'pedra', [r.pisosMapa.ferrugem.caixa, r.pisosMapa.ruinas.caixa]);
  ok('agachado em silêncio, aliado mais baixo', r.emPe[0] > 1 && r.agachado[0] === 0 && r.aliado[1] < r.emPe[1] * 0.6, [r.emPe, r.agachado, r.aliado]);
  ok('jogador da rede se ouve', r.rede[0] > 1 && r.rede[1] === 1, r.rede);
  ok('trocar de arma corta a recarga', r.recarregou && r.cortou, [r.recarregou, r.cortou]);
  ok('pausa silencia o ambiente', r.pausa && r.volta, [r.pausa, r.volta]);
  ok('custo por tiro', r.msPorTiro < 2, r.msPorTiro + ' ms');
  console.log('falhas', falhas, 'erros', s.errors.length, s.errors.slice(0, 4));
  await s.fechar();
  process.exit(falhas || s.errors.length ? 1 : 0);
})();
