// Cada arma num alvo parado: cadência, munição, recarga, dano e tempo para eliminar.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir();
  const out = await s.page.evaluate(async () => {
    const T = window.T, src = await import('/js/config.js');
    T.start({ bots: 1, botsShoot: false, mode: 'training' });
    const g = T.g, p = g.player, b = g.bots[0];
    // um corredor livre de 30 m
    let spot = null;
    for (let x = -40; x <= 46 && !spot; x += 0.5) for (let z = -40; z <= 46 && !spot; z += 0.5) {
      let ok = true;
      for (let d = 0; d <= 17; d += 0.5) if (g.world.overlapsAny(x - 0.4, 0.05, z - d - 0.4, x + 0.4, 1.9, z - d + 0.4)) { ok = false; break; }
      if (ok) spot = { x, z };
    }
    const place = (dist) => {
      p.pos.set(spot.x, 0, spot.z); p.vel.set(0, 0, 0); p.onGround = true;
      b.pos.set(spot.x, 0, spot.z - dist); b.vel.set(0, 0, 0); b.alive = true; b.health = 100; b.spawnProtect = 0; b.crouchT = 0;
      p.health = 100; p.alive = true;
    };
    const freeze = () => { b.pos.x = spot.x; b.vel.set(0, 0, 0); };
    b.update = () => {}; // alvo parado
    const rows = [];
    const ids = [...src.PRIMARY_IDS, ...src.HEAVY_IDS, src.SECRET_ID, ...src.SECONDARY_IDS];
    for (const id of ids) {
      const def = src.WEAPONS[id];
      const dist = def.model.type === 'shotgun' ? 5 : def.rocket ? 15 : 10;
      const sec = src.SECONDARY_IDS.includes(id);
      p.setLoadout(sec ? 'tempest' : id, sec ? id : 'vp9', false, 'katana');
      p.slot = sec ? 'secondary' : 'primary';
      T.release(); place(dist); p.resetView(); T.run(0.6);
      const w = p.weapon, total = w.mag + w.reserve;
      // 1) um disparo mirado no tronco
      place(dist); T.look(b.pos.x, 1.15, b.pos.z);
      if (def.zoom) { p.zoomLevel = 1; T.run(0.4); }
      let fired = 0; const fire = g.playerFire.bind(g);
      g.playerFire = (pl) => { fired++; fire(pl); };
      const i = T.app.input;
      const click = () => { i.mouse.left = true; i.mouse.leftPressed = true; T.run(1 / 60, null); i.mouse.left = false; };
      if (def.spin) { i.mouse.left = true; T.run(1.5, () => fired > 0); T.release(); } else click();
      T.run(def.rocket ? 1.5 : 0.1);
      const dmg1 = 100 - b.health;
      // 2) cadência segurando (automáticas) ou clicando o mais rápido possível (semi)
      p.setLoadout(sec ? 'tempest' : id, sec ? id : 'vp9', false, 'katana'); p.slot = sec ? 'secondary' : 'primary';
      T.release(); p.resetView(); T.run(0.6); place(dist);
      const w2 = p.weapon;
      fired = 0; let first = null, last = null, n = 0, tog = false;
      T.run(def.spin ? 6 : 4, (t) => {
        b.health = 100; b.alive = true; p.pitch = 0.35; // para cima: só mede a arma
        if (def.auto) { i.mouse.left = true; } else { tog = !tog; i.mouse.left = tog; i.mouse.leftPressed = tog; }
        if (fired > n) { if (first === null) first = t; last = t; n = fired; }
        return w2.mag === 0 || w2.overheated;
      }, 1 / 240);
      T.release();
      const rpm = n > 1 ? Math.round(((n - 1) / (last - first)) * 60) : null;
      const spent = def.mag - w2.mag;
      // 3) recarga
      if (w2.mag === def.mag) { w2.mag = 0; }
      T.run(0.05); if (!w2.reloading) w2.startReload();
      const res0 = w2.reserve, mag0 = w2.mag;
      let rel = 0; if (w2.reloading) { rel = w2.reloadT; T.run(def.reload + 0.2); }
      const conserv = w2.mag + w2.reserve === mag0 + res0;
      // 4) tempo para eliminar com tiros no tronco, mirando sempre
      p.setLoadout(sec ? 'tempest' : id, sec ? id : 'vp9', false, 'katana'); p.slot = sec ? 'secondary' : 'primary';
      T.release(); p.resetView(); T.run(0.6); place(dist);
      let ttk = null, used = 0; fired = 0; tog = false;
      if (def.zoom) { p.zoomLevel = 1; T.run(0.4); }
      const el = T.run(12, () => {
        if (!b.alive) return true;
        freeze(); T.look(b.pos.x, 1.15, b.pos.z);
        if (def.auto || def.spin) i.mouse.left = true; else { tog = !tog; i.mouse.left = tog; i.mouse.leftPressed = tog; }
      });
      if (!b.alive) { ttk = +el.toFixed(2); used = fired; }
      T.release(); T.run(1);
      g.playerFire = fire;
      rows.push({ id, rpmDef: def.rpm, rpm, mag: def.mag, gastos: spent, recarga: def.reload, rel: +rel.toFixed(2), conserv, dmg1, dmgDef: def.damage * def.pellets, ttk, tiros: used, dist });
    }
    // corpo a corpo
    for (const id of src.MELEE_IDS) {
      const def = src.WEAPONS[id];
      p.setLoadout('tempest', 'vp9', false, id); p.slot = 'melee';
      const r = { id };
      for (const [k, btn] of [['leve', 'left'], ['pesado', 'right']]) {
        T.release(); T.run(1.2); place(Math.min(1.4, def.reach - 0.2)); b.yaw = Math.PI; T.look(b.pos.x, 1.2, b.pos.z);
        const i = T.app.input; i.mouse[btn] = true; i.mouse[btn + 'Pressed'] = true; T.run(1 / 60); T.release(); T.run(0.4);
        r[k] = 100 - b.health;
      }
      T.release(); T.run(1.2); place(def.reach + 1.2); T.look(b.pos.x, 1.2, b.pos.z);
      T.app.input.mouse.left = true; T.run(0.5); T.release(); r.foraDeAlcance = 100 - b.health;
      rows.push(r);
    }
    return { spot, rows };
  });
  console.log('corredor', out.spot);
  console.table(out.rows);
  console.log('erros', s.errors.length, [...new Set(s.errors)].slice(0, 5));
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
