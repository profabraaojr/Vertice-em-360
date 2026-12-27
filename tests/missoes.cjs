// Conclui as quatro missões com as interações do jogo (segurar E, cortar fios, atirar do posto),
// provoca as derrotas e confere o progresso salvo.
const { abrir } = require('./lib.cjs');

function ajudas() {
  const T = window.T;
  T.mission = (id, difficulty = 'soldado') => {
    const m = { m1: 'ferrugem', m2: 'noite', m3: 'selva', m4: 'ruinas' };
    T.release();
    T.start({ mode: 'story', mission: id, map: m[id], difficulty, intro: false });
    return T.g.story;
  };
  T.safe = () => { const p = T.g.player; if (p.alive) p.spawnProtect = 9; return false; };
  T.step = (s) => T.run(s, T.safe);
  // para a 1,2 m do ponto, num lado livre, olhando para ele
  T.goto = (pos, d = 1.2) => {
    const g = T.g, p = g.player;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x = pos.x + Math.cos(a) * d, z = pos.z + Math.sin(a) * d;
      if (g.world.overlapsAny(x - 0.36, 0.05, z - 0.36, x + 0.36, 1.7, z + 0.36)) continue;
      if (!g.world.clear(x, 1.5, z, pos.x, (pos.y || 0) + 1.1, pos.z)) continue;
      p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.onGround = true; T.look(pos.x, (pos.y || 0) + 1, pos.z); return true;
    }
    return false;
  };
  T.hold = (s) => { T.press('KeyE'); T.run(s, () => { T.safe(); return false; }); T.release(); };
  T.shoot = (b) => {
    const g = T.g, p = g.player, o = p.pos.clone().set(b.pos.x, b.pos.y + 1, b.pos.z + 0.8), d = o.clone().set(0, 0, -1);
    g.resolveShot(p, o, d, p.weapon.def);
  };
  T.finish = () => T.run(60, () => { const g = T.g; if (g.cine) g.cine.finish(); return !g.active; });
  T.cuffAll = () => {
    const g = T.g, m = g.story, fail = [];
    for (const { b } of m.crew) {
      if (!b.alive || b.cuffed || m.ended) continue;
      m.surrender(b); T.step(0.3);
      if (!T.goto(b.pos)) { fail.push(b.name); continue; }
      T.hold(1.7);
      if (!b.cuffed) fail.push(b.name);
    }
    return fail;
  };
}

(async () => {
  const s = await abrir();
  await s.page.evaluate(ajudas);
  let last = null;
  await s.page.evaluate(() => { const a = __vertice; const o = a.game.onMatchEnd; a.game.onMatchEnd = (r) => { window.lastR = r; o(r); }; });
  const run = async (nome, fn) => {
    try { const r = await s.page.evaluate(fn); console.log(nome, JSON.stringify(r)); }
    catch (e) { console.log(nome, 'ERRO', e.message.split('\n').slice(0, 3).join(' / ')); }
  };
  await s.page.evaluate(() => { localStorage.clear(); });

  await run('M1 completa', () => {
    const T = window.T; window.lastR = null;
    const m = T.mission('m1'), g = T.g, out = {};
    T.step(0.5);
    out.semAlgema = [];
    for (const h of m.hostages) { if (!T.goto(h.b.pos)) { out.semAcesso = h.b.name; continue; } T.hold(1.9); }
    out.libertos = m.hostages.filter((h) => h.b.hState !== 'tied').length;
    // escolta: o agente fica junto do refém mais atrasado
    out.escolta = +T.run(150, () => {
      T.safe();
      const lag = m.hostages.filter((h) => h.b.hState !== 'safe').sort((a, b) => Math.hypot(b.b.pos.x - m.extract.x, b.b.pos.z - m.extract.z) - Math.hypot(a.b.pos.x - m.extract.x, a.b.pos.z - m.extract.z))[0];
      if (!lag) return true;
      if (Math.hypot(g.player.pos.x - lag.b.pos.x, g.player.pos.z - lag.b.pos.z) > 8) T.goto(lag.b.pos, 2);
      return false;
    }).toFixed(0);
    out.salvos = m.hostages.filter((h) => h.b.hState === 'safe').length;
    out.material = T.goto(m.evidPos) && (T.hold(1.6), !!m.evidence);
    out.semAlgema = T.cuffAll();
    out.algemados = m.crew.filter(({ b }) => b.cuffed).length;
    T.step(0.5);
    out.objetivos = m.objs.filter((o) => !o.done).map((o) => o.id);
    T.finish(); const r = window.lastR;
    out.fim = r && r.title; out.estrelas = r && r.story.stars; out.pontos = r && r.story.score;
    return out;
  });

  await run('M2 completa', () => {
    const T = window.T; window.lastR = null;
    const m = T.mission('m2'), g = T.g, out = {};
    T.step(0.5);
    T.app.setNightVision(true); T.step(0.3);
    out.acesso = T.goto(m.bombPos); T.step(0.5);
    T.hold(1.5); out.painel = m.blocksInput;
    const wrong = [0, 1, 2, 3].find((i) => i !== m.order[0]);
    const before = m.bombLeft; T.press('Digit' + (wrong + 1)); T.step(0.1); T.release();
    out.penalidade = Math.round(before - m.bombLeft);
    for (const i of m.order) { T.press('Digit' + (i + 1)); T.step(0.1); T.release(); }
    out.desarmado = m.defused;
    T.finish(); const r = window.lastR;
    out.fim = r && r.title; out.estrelas = r && r.story.stars;
    return out;
  });

  await run('M3 completa', () => {
    const T = window.T; window.lastR = null;
    const m = T.mission('m3'), g = T.g, out = {}, L = m.leader;
    T.step(0.5);
    for (const { b } of m.crew) if (!b.isLeader) { b.spawnProtect = 0; g.applyDamage(b, 500, g.player, 'body', { x: 1, y: 0, z: 0 }, g.player.weapon.def); }
    out.acesso = T.goto(L.pos, 6); T.step(2);
    out.fugiu = !!L.fleeing;
    for (let i = 0; i < 12 && !L.surrendered; i++) { L.spawnProtect = 0; g.applyDamage(L, 30, g.player, 'head', { x: 1, y: 0, z: 0 }, g.player.weapon.def); T.step(0.4); }
    out.rendeu = !!L.surrendered; out.vivo = L.alive;
    T.goto(L.pos); T.hold(1.7); out.algemado = !!L.cuffed;
    T.finish(); const r = window.lastR;
    out.fim = r && r.title; out.estrelas = r && r.story.stars;
    return out;
  });

  await run('M4 completa (sem sair do posto)', () => {
    const T = window.T; window.lastR = null;
    const m = T.mission('m4'), g = T.g, p = g.player, out = { tiros: 0 };
    const perch = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
    const seenFrom = new Set();
    let cd = 0;
    T.step(1);
    const t = T.run(120, (tt) => {
      T.safe();
      if (m.ended) return true;
      cd -= 1 / 60;
      const w = p.weapon;
      if (w.mag === 0 && !w.reloading) w.startReload();
      if (w.reserve <= 1) w.reserve = 25; // o teste mede a linha de tiro, não a munição
      if (cd > 0 || !w.canFire) return false;
      for (const { b } of m.crew) {
        if (!b.alive || b.surrendered) continue;
        for (const h of [1.55, 1.2]) {
          p.eyePos(T.v || (T.v = p.pos.clone()));
          if (!g.world.clear(T.v.x, T.v.y, T.v.z, b.pos.x, b.pos.y + h, b.pos.z)) continue;
          T.look(b.pos.x, b.pos.y + h - 0.0, b.pos.z); p.zoomLevel = 1; g.scopeT = 1; b.spawnProtect = 0;
          g.playerFire(p); out.tiros++; seenFrom.add(b.name); cd = 1.5; return false;
        }
      }
      return false;
    });
    out.bloqueio = m.blocker ? `${m.blocker.name} marcado` : '-';
    // desce do posto e vai até quem ficou escondido
    const t2 = T.run(240, () => {
      T.safe();
      if (m.ended) return true;
      cd -= 1 / 60;
      if (p.weapon.mag === 0 && !p.weapon.reloading) p.weapon.startReload();
      const e = m.crew.find(({ b }) => b.alive && !b.surrendered);
      if (!e || cd > 0 || !p.weapon.canFire) return false;
      if (T.goto(e.b.pos, 4)) { T.look(e.b.pos.x, e.b.pos.y + 1.2, e.b.pos.z); p.zoomLevel = 1; g.scopeT = 1; e.b.spawnProtect = 0; g.playerFire(p); cd = 1.5; }
      return false;
    });
    out.depoisDeDescer = Math.round(t2) + ' s';
    out.tempo = Math.round(t);
    out.inimigosVivos = m.crew.filter(({ b }) => b.alive && !b.surrendered).map(({ b }) => `${b.name}@${b.pos.x.toFixed(0)},${b.pos.z.toFixed(0)}`);
    out.aliados = m.allies.filter((a) => a.b.alive).length; out.ponto = m.waypointIdx;
    out.abertos = m.objs.filter((o) => !o.done).map((o) => o.id);
    T.finish(); const r = window.lastR;
    out.fim = r && r.title; out.motivo = r && !r.playerWon ? r.subtitle : ''; out.estrelas = r && r.story.stars;
    return out;
  });

  await run('Progresso salvo', () => { const d = JSON.parse(localStorage.getItem('vertice.settings.v1')).story || {}; return Object.fromEntries(Object.entries(d).map(([k, v]) => [k, `${v.done ? 'feita' : '-'} ${v.stars}★`])); });

  await run('Derrotas', () => {
    const T = window.T, out = {};
    const end = (id, prep, max = 400) => {
      window.lastR = null; const m = T.mission(id), g = T.g; T.run(0.3);
      prep(m, g);
      T.run(max, () => m.ended); T.finish();
      return window.lastR ? window.lastR.subtitle : 'sem fim';
    };
    out.morte = end('m1', (m, g) => { const p = g.player; p.spawnProtect = 0; g.applyDamage(p, 900, m.crew[0].b, 'body', { x: 1, y: 0, z: 0 }, p.weapon.def); }, 6);
    out.refem = end('m1', (m, g) => T.shoot(m.hostages[0].b), 2);
    out.alarme = end('m1', (m) => { m.alarm = true; m.kind.onAlarm(m); g0(); function g0() {} T.app.game.player.spawnProtect = 999; }, 120);
    out.bomba = end('m2', (m, g) => { g.player.spawnProtect = 999; }, 300);
    out.fuga = end('m3', (m, g) => { g.player.spawnProtect = 999; for (const { b } of m.crew) if (!b.isLeader) b.alive = false; T.goto(m.leader.pos, 8); }, 120);
    out.civil = end('m4', (m, g) => T.shoot(m.civilians[0].b), 2);
    out.equipe = end('m4', (m, g) => { g.player.spawnProtect = 999; for (const a of m.allies) { a.b.spawnProtect = 0; g.applyDamage(a.b, 900, m.crew[0].b, 'body', { x: 1, y: 0, z: 0 }, m.crew[0].b.weapon.def); } }, 3);
    return out;
  });

  await run('Sair durante a cena final', () => {
    const T = window.T;
    localStorage.clear();
    const st = T.app.game; delete (window.__s || {});
    return import('/js/settings.js').then(({ settings }) => {
      delete settings.story;
      const m = T.mission('m2'), g = T.g; T.step(0.3);
      T.app.setNightVision(true); T.goto(m.bombPos); T.step(0.3); T.hold(1.5);
      for (const i of m.order) { T.press('Digit' + (i + 1)); T.step(0.1); T.release(); }
      T.run(6, () => !!g.cine);
      const emCena = !!g.cine, venceu = m.success;
      T.app.quitToMenu();
      return { venceu, emCena, gravado: !!(settings.story && settings.story.m2 && settings.story.m2.done) };
    });
  });

  await run('M4 com a equipe travada', () => {
    const T = window.T; window.lastR = null; const m = T.mission('m4'), g = T.g;
    for (const a of m.allies) a.b.passive = true;
    g.player.spawnProtect = 999;
    T.run(75, () => { for (const a of m.allies) a.b.spawnProtect = 9; return T.safe(); });
    const wp = m.kind.waypoint(m);
    return { marcado: !!m.blocker, marcador: wp && wp.label, ponto: m.waypointIdx, fim: m.ended };
  });
  await run('M1 ignorando os rendidos', () => {
    const T = window.T; window.lastR = null; const m = T.mission('m1'), g = T.g;
    T.step(0.3);
    for (const h of m.hostages) h.b.hState = 'safe';
    for (const { b } of m.crew) m.surrender(b);
    const t = T.run(40, () => { T.safe(); return m.ended; });
    T.finish(); const r = window.lastR;
    return { encerraEm: Math.round(t) + ' s', fim: r && r.title, tempoContado: r && r.story.criteria[3][2] };
  });

  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 6));
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
