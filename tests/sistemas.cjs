// Dados salvos corrompidos, mensagens de rede malformadas, pausa/reinício, casos extremos,
// áudio e vazamento de memória ao trocar de mapa várias vezes.
const { abrir } = require('./lib.cjs');
(async () => {
  console.log('— dados salvos corrompidos');
  const saves = {
    'não é JSON': '{{{',
    'null': 'null',
    'número': '7',
    'volume texto': '{"master":"alto","sfx":null,"music":-4}',
    'valores absurdos': '{"fov":9999,"sensitivity":"x","renderScale":0,"quality":"xyz"}',
    'arma inexistente': '{"loadout":{"primary":"zzz","secondary":"qqq","melee":"www","fit":null}}',
    'partida inválida': '{"match":{"map":"lua","mode":"xx","bots":-5,"difficulty":"deus","rounds":"a","timeLimit":"b"}}',
    'história inválida': '{"story":{"m1":null,"m2":{"done":true}},"storyLoadouts":{"m1":{"primary":"zzz"}},"look":{"head":"zz"},"nickname":123,"touchProfiles":"x","training":5,"xp":"muito"}',
  };
  for (const [nome, raw] of Object.entries(saves)) {
    let s;
    try {
      s = await abrir({ storage: raw });
      const r = await s.page.evaluate(() => {
        const T = window.T, a = T.app, passos = [];
        for (const act of ['settings', 'play', 'story', 'training', 'loadout', 'profile', 'ranking']) {
          try { a.menu.reset('screen-main'); a.menu.action(act); } catch (e) { passos.push(`${act}: ${e.message}`); }
        }
        try { a.menu.reset('screen-main'); a.menu.action('play'); a.menu.action('start'); if (!a.game.active) T.start({}); a.input.locked = true; T.run(2); } catch (e) { passos.push('partida: ' + e.message); }
        try { a.quitToMenu(); a.menu.storySel = 'm1'; a.menu.openStory(); a.menu.startStory(); a.input.locked = true; T.run(2); } catch (e) { passos.push('história: ' + e.message); }
        const p = a.game.player;
        return { passos, camera: Number.isFinite(a.camera.fov) && Number.isFinite(p.pos.x + p.yaw), arma: p.weapon && p.weapon.def.id };
      });
      console.log(nome.padEnd(18), JSON.stringify(r), s.errors.length ? [...new Set(s.errors)].slice(0, 3) : '');
    } catch (e) { console.log(nome.padEnd(18), 'NÃO ABRIU:', e.message.split('\n')[0], s ? [...new Set(s.errors)].slice(0, 3) : ''); }
    if (s) await s.fechar();
  }

  const s = await abrir();
  console.log('— casos extremos');
  const ext = await s.page.evaluate(() => {
    const T = window.T, a = T.app, o = {};
    T.start({ mode: 'ffa', bots: 3, botsShoot: false });
    let g = T.g, p = g.player;
    // sem munição: clicar, recarregar e trocar
    p.weapon.mag = 0; p.weapon.reserve = 0;
    a.input.mouse.left = a.input.mouse.leftPressed = true; T.run(0.3); T.release(); T.press('KeyR'); T.run(0.3); T.release();
    o.semMunicao = { mag: p.weapon.mag, res: p.weapon.reserve, recarregando: p.weapon.reloading };
    // trocar de arma no meio da recarga não dá munição
    p.spawnAt(p.pos.x, p.pos.z, 0); p.weapon.mag = 5; const res = p.weapon.reserve;
    T.press('KeyR'); T.run(0.3); T.release(); T.press('Digit2'); T.run(0.8); T.release(); T.press('Digit1'); T.run(0.8); T.release();
    o.trocaNaRecarga = { mag: p.weapon.mag, reservaIgual: p.weapon.reserve === res };
    // morrer com a arma recarregando e renascer
    p.weapon.mag = 1; T.press('KeyR'); T.run(0.2); T.release(); p.spawnProtect = 0;
    g.applyDamage(p, 999, g.bots[0], 'body', p.pos.clone().set(1, 0, 0), g.bots[0].weapon.def); T.run(6, () => p.alive); T.run(0.5);
    o.morteNaRecarga = { vivo: p.alive, mag: p.weapon.mag, recarregando: p.weapon.reloading };
    // dano depois da morte não conta duas vezes
    p.spawnProtect = 0; const d = p.deaths;
    for (let i = 0; i < 3; i++) g.applyDamage(p, 999, g.bots[0], 'body', p.pos.clone().set(1, 0, 0), g.bots[0].weapon.def);
    o.mortesContadas = p.deaths - d;
    // pausa congela o relógio e sair/reiniciar repetidamente não duplica nada
    T.start({ mode: 'ffa', bots: 6 }); g = T.g; T.run(2); const t0 = g.time; a.pause(); o.pausado = a.state; a.resume(); a.input.locked = true;
    const counts = [];
    for (let i = 0; i < 6; i++) { a.restart(); a.input.locked = true; T.run(1); counts.push(`${g.bots.length}/${g.scene.children.length}`); }
    o.reinicios = counts.join(' ');
    a.quitToMenu(); o.menu = { ativo: g.active, bots: g.bots.length, historia: !!g.story, radio: document.querySelectorAll('.st-obj').length };
    // reiniciar missão no meio de um evento (painel da bomba aberto)
    T.start({ mode: 'story', mission: 'm2', map: 'noite', intro: false }); g = T.g; T.run(0.3); g.story.bombOpen = true; a.pause(); a.restart(); a.input.locked = true; T.run(0.5);
    o.reinicioNaBomba = { painel: g.story.blocksInput, desarmes: g.story.cuts, paineis: document.querySelectorAll('.st-bomb').length };
    a.quitToMenu();
    o.sobras = document.querySelectorAll('.st-obj, .st-bomb, .cinema, #wind-hud').length;
    return o;
  });
  console.log(ext);

  console.log('— rede: mensagens malformadas no anfitrião');
  const net = await s.page.evaluate(async () => {
    const T = window.T, a = T.app, falhas = [];
    a.startMatch({ map: 'ferrugem', mode: 'team', bots: 2, difficulty: 'soldado', rounds: 3, botsShoot: true, timeLimit: 0, scoreLimit: 0 });
    a.input.locked = true;
    const co = a.coop || a.game.net;
    const keys = Object.keys(a).filter((k) => /coop|net|lobby/i.test(k));
    return { temRede: !!co, keys };
  });
  console.log(JSON.stringify(net));

  console.log('— áudio');
  const aud = await s.page.evaluate(async () => {
    const T = window.T, a = T.app, au = a.audio, { WEAPONS } = await import('/js/config.js'), falhas = [];
    au.init();
    const pos = T.g.player.pos.clone(); pos.x += 8;
    for (const d of Object.values(WEAPONS)) {
      if (d.melee) continue;
      try { au.shot(d.sound, null, 1); au.shot(d.sound, pos, 1); au.reload(d); } catch (e) { falhas.push(d.id + ': ' + e.message); }
    }
    for (const n of ['overheat', 'rocketLaunch', 'explosion', 'swing', 'dryFire', 'bolt', 'pump', 'switchWeapon', 'zoom', 'footstep', 'land', 'jump', 'hitmarker', 'killConfirm', 'hurt', 'death', 'beep', 'roundStart', 'roundEnd', 'uiHover', 'uiClick', 'startMusic', 'stopMusic']) { try { au[n](); } catch (e) { falhas.push(n + ': ' + e.message); } }
    for (const n of ['slashHit', 'clang', 'impact', 'fleshHit', 'whizz', 'bodyFall']) { try { au[n](pos); } catch (e) { falhas.push(n + ': ' + e.message); } }
    au.setVolumes(0, 0, 0); const mudo = au.master ? au.master.gain.value : null;
    au.setVolumes(0.8, 0.9, 0.45);
    return { contexto: au.ctx && au.ctx.state, mestre: !!au.master, falhas };
  });
  console.log(JSON.stringify(aud));

  console.log('— memória ao alternar mapas (geometrias/texturas/programas)');
  const mem = await s.page.evaluate(() => {
    const T = window.T, a = T.app, out = [];
    for (let ciclo = 0; ciclo < 4; ciclo++) {
      for (const [map, mission] of [['ferrugem', null], ['noite', null], ['selva', null], ['ruinas', null]]) {
        T.start({ map, mode: 'ffa', bots: 7 }); T.run(1); a.renderer.render(a.game.scene, a.camera); a.quitToMenu(); a.renderer.render(a.game.scene, a.camera);
      }
      const i = a.renderer.info;
      out.push({ geom: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, nos: document.querySelectorAll('*').length });
    }
    return out;
  });
  console.table(mem);
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 5));
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
