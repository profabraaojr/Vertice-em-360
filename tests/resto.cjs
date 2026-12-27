// Colisão do jogador, estande, dojô, lança-granadas, armas coletáveis e números de desempenho.
const { abrir } = require('./lib.cjs');
(async () => {
  const t0 = Date.now();
  const s = await abrir();
  console.log('carga até o menu (servidor local, sem GPU):', ((Date.now() - t0) / 1000).toFixed(1), 's');
  console.log('— colisão: 8 direções a partir de 6 pontos por mapa, correndo e pulando');
  for (const map of ['ferrugem', 'selva', 'ruinas', 'noite']) {
    const r = await s.page.evaluate((map) => {
      const T = window.T; T.start({ map, mode: 'ffa', bots: 0 });
      const g = T.g, p = g.player, H = g.world.half;
      const onde = []; let pen = 0, fora = 0, abaixo = 0, alto = 0, maxY = 0, amostras = 0;
      for (let n = 0; n < 6; n++) {
        const at = g.findSpawn(p);
        for (let k = 0; k < 8; k++) {
          p.spawnAt(at.x, at.z, (k / 8) * Math.PI * 2); p.resetView(); T.release();
          let f = 0;
          T.run(9, () => {
            T.app.input.keys.add('KeyW'); T.app.input.keys.add('ShiftLeft');
            if (++f % 45 === 0) T.app.input.pressed.add('Space');
            if (p.climb) return false;
            amostras++;
            if (g.world.overlapsAny(p.pos.x - 0.15, p.pos.y + 0.45, p.pos.z - 0.15, p.pos.x + 0.15, p.pos.y + 0.9, p.pos.z + 0.15)) { pen++; const bx = g.world.boxes.find((b) => p.pos.x + 0.15 > b.min[0] && p.pos.x - 0.15 < b.max[0] && p.pos.z + 0.15 > b.min[2] && p.pos.z - 0.15 < b.max[2] && p.pos.y + 0.9 > b.min[1] && p.pos.y + 0.45 < b.max[1]); if (onde.length < 4) onde.push({ x: +p.pos.x.toFixed(2), y: +p.pos.y.toFixed(2), z: +p.pos.z.toFixed(2), chao: p.onGround, f, bx: bx && { min: bx.min.map((v) => +v.toFixed(2)), max: bx.max.map((v) => +v.toFixed(2)), mat: bx.mat }, h: p.height, crouch: p.crouching }); }
            if (Math.abs(p.pos.x) > H || Math.abs(p.pos.z) > H) fora++;
            if (p.pos.y < -0.1) abaixo++;
            maxY = Math.max(maxY, p.pos.y);
            return false;
          });
        }
      }
      return { onde, amostras, dentroDeObjeto: pen, foraDoMapa: fora, abaixoDoChao: abaixo, alturaMaxima: +maxY.toFixed(2) };
    }, map);
    console.log(map, JSON.stringify(r));
  }
  console.log('— estande, dojô, granada');
  const x = await s.page.evaluate(async () => {
    const T = window.T, a = T.app, o = {};
    for (const area of ['range', 'dojo']) {
      a.menu.reset("screen-main"); a.menu.openTraining(); a.menu.startTraining(area); a.input.locked = true; T.run(1);
      const g = T.g, p = g.player;
      o[area] = { ativo: g.active, arma: p.weapon.def.id, pos: [Math.round(p.pos.x), Math.round(p.pos.z)] };
      let tog = false;
      T.run(3, () => { tog = !tog; a.input.mouse.left = a.input.mouse.leftPressed = tog; return false; });
      T.release(); T.run(4);
      o[area].disparos = p.shots; o[area].golpes = p.meleeSwings;
      a.quitToMenu();
    }
    T.start({ bots: 2, botsShoot: false }); const g = T.g, p = g.player, b = g.bots[0];
    p.setLoadout('kestrel', 'vp9', false, 'katana'); p.weapons.primary.def = { ...p.weapons.primary.def, gl: true }; p.weapons.primary.gl = 2;
    b.pos.set(p.pos.x, 0, p.pos.z - 8); b.update = () => {}; b.spawnProtect = 0; T.look(b.pos.x, 0.6, b.pos.z); T.run(0.6);
    T.press('KeyG'); T.run(1.5); T.release();
    o.granada = { restam: p.weapons.primary.gl, disparada: p.shots };
    return o;
  });
  console.log(JSON.stringify(x));
  console.log('— desenho por mapa (qualidade alta, 11 bots)');
  const perf = [];
  for (const map of ['ferrugem', 'noite', 'selva', 'ruinas']) {
    perf.push(await s.page.evaluate((map) => {
      const T = window.T, a = T.app; const t = performance.now();
      T.start({ map, mode: 'ffa', bots: 11 }); const troca = performance.now() - t;
      T.run(5); a.renderer.info.autoReset = false; a.renderer.info.reset(); a.renderer.render(a.game.scene, a.camera);
      const i = a.renderer.info; const r = { mapa: map, montarMs: Math.round(troca), chamadas: i.render.calls, triangulos: i.render.triangles, geometrias: i.memory.geometries, texturas: i.memory.textures };
      a.renderer.info.autoReset = true; a.quitToMenu(); return r;
    }, map));
  }
  console.table(perf);
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 5));
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
