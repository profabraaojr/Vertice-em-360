// Vida, renascimento, rodadas e fim de partida; depois, cada mapa com 11 bots por vários minutos.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir();
  const rules = await s.page.evaluate(() => {
    const T = window.T, out = {};
    const app = T.app;
    let ended = null; const orig = app.game.onMatchEnd;
    app.game.onMatchEnd = (r) => { ended = r; orig(r); };
    // mata-mata: morte, renascimento, munição refeita, fim por pontos
    T.start({ mode: 'ffa', bots: 3, botsShoot: false, scoreLimit: 2 });
    let g = T.g, p = g.player, b = g.bots[0];
    T.run(2);
    p.weapon.mag = 3; p.weapon.reserve = 0; p.spawnProtect = 0;
    g.applyDamage(p, 500, b, 'body', { x: 0, y: 0, z: 1 }, b.weapon.def);
    out.morte = !p.alive && p.health === 0;
    const t = T.run(8, () => p.alive);
    out.renasceEm = +t.toFixed(2); out.vida = p.health; out.municaoRefeita = p.weapon.mag === p.weapon.def.mag && p.weapon.reserve === p.weapon.def.reserve;
    out.protecao = p.spawnProtect > 0;
    g.applyDamage(p, 50, b, 'body', { x: 0, y: 0, z: 1 }, b.weapon.def); out.protegidoNaoFere = p.health === 100;
    p.spawnProtect = 0;
    for (const v of [g.bots[1], g.bots[2]]) { v.spawnProtect = 0; g.applyDamage(v, 500, p, 'head', { x: 1, y: 0, z: 0 }, p.weapon.def); }
    T.run(8, () => !g.active);
    out.ffaFim = ended && ended.title; out.kills = p.kills; out.headshots = p.headshots;
    // equipe: rodadas sem renascimento até o limite
    ended = null;
    T.start({ mode: 'team', bots: 5, botsShoot: false, rounds: 2 });
    g = T.g; p = g.player;
    let rounds = 0, respawnInRound = false;
    for (let k = 0; k < 5 && g.active; k++) {
      T.run(7, () => g.phase === 'live');
      if (g.phase !== 'live') break;
      rounds++;
      for (const c of g.bots) if (c.team === 'B') { c.spawnProtect = 0; g.applyDamage(c, 500, p, 'body', { x: 1, y: 0, z: 0 }, p.weapon.def); }
      T.run(3); if (g.bots.some((c) => c.team === 'B' && c.alive) && g.phase === 'roundEnd') respawnInRound = true;
      T.run(12, () => g.phase === 'freeze' || !g.active);
    }
    out.equipe = ended && ended.subtitle; out.rodadas = rounds; out.renasceuNaRodada = respawnInRound;
    // fim por tempo
    ended = null; T.start({ mode: 'ffa', bots: 2, botsShoot: false, timeLimit: 0.2 }); T.run(30, () => !T.g.active); out.fimPorTempo = !!ended;
    ended = null; T.start({ mode: 'team', bots: 3, botsShoot: false, rounds: 1 }); g = T.g; g.config.roundTime = 8; T.run(40, () => { const c = g.bots.find((x) => x.alive && x.team === 'B'); if (g.phase === 'live' && c && c.health === 100) c.health = 60; return !g.active; }); out.rodadaPorTempo = ended && ended.subtitle;
    app.game.onMatchEnd = orig;
    return out;
  });
  console.log(rules);
  for (const map of ['ferrugem', 'noite', 'selva', 'ruinas']) for (const mode of ['ffa', 'team']) {
    const r = await s.page.evaluate(([map, mode]) => {
      const T = window.T;
      T.start({ map, mode, bots: 11, difficulty: 'veterano', rounds: 99 });
      const g = T.g, p = g.player;
      // o jogador observa de fora: invulnerável e longe do radar dos bots
      const st = new Map(g.bots.map((b) => [b, { x: b.pos.x, z: b.pos.z, t: 0, max: 0, where: '' }]));
      let inside = 0, out = 0, fall = 0, tick = 0, kills = 0, cost = 0, n = 0;
      const t0 = performance.now();
      T.run(240, () => {
        p.spawnProtect = 9; tick++; n++;
        if (tick % 30) return false;
        for (const b of g.bots) {
          const e = st.get(b);
          if (!b.alive || g.phase !== 'live') { e.t = 0; e.x = b.pos.x; e.z = b.pos.z; continue; }
          if (Math.hypot(b.pos.x - e.x, b.pos.z - e.z) > 0.6) { e.t = 0; e.x = b.pos.x; e.z = b.pos.z; }
          else if (b.state !== 'engage') { e.t += 0.5; if (e.t > e.max) { e.max = e.t; e.where = `${b.state} @ ${b.pos.x.toFixed(1)},${b.pos.z.toFixed(1)}`; } }
          const r = 0.12;
          if (g.world.overlapsAny(b.pos.x - r, b.pos.y + 0.4, b.pos.z - r, b.pos.x + r, b.pos.y + 1.0, b.pos.z + r)) inside++;
          if (Math.abs(b.pos.x) > g.world.half || Math.abs(b.pos.z) > g.world.half) out++;
          if (b.pos.y < -0.2 || b.pos.y > 6) fall++;
        }
        return !g.active;
      }, 1 / 30);
      cost = (performance.now() - t0) / n;
      let paradoMax = 0, onde = '', parados = 0;
      for (const e of st.values()) { if (e.max > paradoMax) { paradoMax = e.max; onde = e.where; } if (e.max >= 20) parados++; }
      for (const c of g.combatants) kills += c.kills;
      return { mapa: map, modo: mode, abates: kills, rodada: g.round, paradoMax, paradosMais20s: parados, onde, dentroDeParede: inside, foraDoMapa: out, alturaEstranha: fall, msPorQuadro: +cost.toFixed(3) };
    }, [map, mode]);
    console.log(JSON.stringify(r));
  }
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 5));
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
