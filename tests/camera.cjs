// Câmera em primeira pessoa: tranco, passada, tremida e campo de visão, sem nunca desviar o centro da tela do tiro.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir({ viewport: { width: 480, height: 270 } });
  let falhas = 0;
  const ok = (nome, c, d) => { if (!c) falhas++; console.log(c ? 'ok   ' : 'FALHA', nome, JSON.stringify(d)); };
  const r = await s.page.evaluate(async () => {
    const { settings } = await import('/js/settings.js');
    const DEG = Math.PI / 180, out = {}, a = T.app;
    settings.fov = 80; settings.cameraMotion = 1; settings.loadout.primary = 'tempest';
    T.start({ mode: 'ffa', bots: 1, botsShoot: false }); await a.map.ready;
    const g = T.g, p = g.player, w = g.world, cam = a.camera; g.bots[0].update = () => {};
    // reta mais longa e livre do mapa
    let best = -1;
    for (let x = -28; x <= 28; x += 2) for (let z = -28; z <= 28; z += 2) {
      if (w.overlapsAny(x - 0.6, 0.05, z - 0.6, x + 0.6, 3, z + 0.6)) continue;
      for (let i = 0; i < 4; i++) { const an = i * Math.PI / 2, d = Math.min(...[-0.6, 0.6].map((l) => { const h = w.raycast(x + Math.cos(an) * l, 0.8, z - Math.sin(an) * l, -Math.sin(an), 0, -Math.cos(an), 60); return h ? h.t : 60; })); if (d > best) { best = d; out.p = [x, z, an]; } }
    }
    out.reta = +best.toFixed(0);
    const inicio = () => { T.release(); p.spawnAt(...out.p); p.resetView(); p.health = 100; p.spawnProtect = 0; T.run(0.5); p.spawnProtect = 0; };
    const desvio = () => { // ângulo entre o centro da tela e a direção do tiro
      const y = p.yaw + p.recoilYaw * DEG, x = p.pitch + p.recoilPitch * DEG, e = cam.matrixWorld.elements; cam.updateMatrixWorld();
      return Math.acos(Math.min(1, e[8] * Math.sin(y) * Math.cos(x) - e[9] * Math.sin(x) + e[10] * Math.cos(y) * Math.cos(x))) / DEG;
    };
    const olho = () => ({ y: cam.position.y - p.pos.y - p.eyeHeight(), l: (cam.position.x - p.pos.x) * Math.cos(p.yaw) - (cam.position.z - p.pos.z) * Math.sin(p.yaw), z: cam.rotation.z / DEG, fov: cam.fov });
    const grava = (t, dt, fn) => { const v = []; let mx = 0; T.run(t, (q) => { if (q > 0) { v.push(olho()); mx = Math.max(mx, desvio()); } if (fn) fn(q); }, dt); out.desvio = Math.max(out.desvio || 0, mx); return v; };
    const faixa = (v, k) => +(Math.max(...v.map((o) => o[k])) - Math.min(...v.map((o) => o[k]))).toFixed(4);
    // passada
    const passos = []; const f0 = g.audio.footstep; g.audio.footstep = function (...x) { passos.push(p.stepPhase); return f0.apply(this, x); };
    inicio(); a.input.keys.add('KeyW'); grava(0.5); const anda = grava(1.2);
    inicio(); a.input.keys.add('KeyW'); a.input.keys.add('ShiftLeft'); grava(0.6); const corre = grava(1.2); g.audio.footstep = f0;
    out.anda = faixa(anda, 'y'); out.corre = faixa(corre, 'y'); out.fovCorrida = +corre[corre.length - 1].fov.toFixed(1);
    out.pePasso = Math.max(...passos.map((q) => q - Math.floor(q))).toFixed(2); out.passos = passos.length;
    // dano dos dois lados
    const dano = (lado, dt) => { inicio(); const at = { pos: { x: p.pos.x + Math.cos(p.yaw) * 8 * lado, y: 0, z: p.pos.z - Math.sin(p.yaw) * 8 * lado }, hits: 0, damageDealt: 0 }; g.applyDamage(p, 30, at, 'body', null, null); const v = grava(1.4, dt); return { ini: +v.slice(0, Math.ceil(0.12 / (dt || 1 / 60))).reduce((x, o) => x + o.z, 0).toFixed(2), pico: +Math.max(...v.map((o) => Math.abs(o.z))).toFixed(2), fim: +Math.max(...v.slice(-6).map((o) => Math.abs(o.z))).toFixed(3), lado: +Math.max(...v.map((o) => Math.abs(o.l))).toFixed(3) }; };
    out.direita = dano(1); out.esquerda = dano(-1); out.lento = dano(1, 1 / 14);
    // rajada
    inicio(); a.input.mouse.left = true; const tiro = grava(0.6); a.input.mouse.left = false; out.tiroFov = faixa(tiro, 'fov'); out.tiroRoll = faixa(tiro, 'z');
    out.armaVolta = (() => { T.release(); T.run(1); const v = a.viewmodel; return +Math.abs(v.kickZ.x).toFixed(5); })();
    // sem movimento
    settings.cameraMotion = 0; const p0 = dano(1); inicio(); a.input.keys.add('KeyW'); a.input.keys.add('ShiftLeft'); const q0 = grava(1.2); out.zero = { roll: p0.pico, y: faixa(q0, 'y'), fov: faixa(q0, 'fov') }; settings.cameraMotion = 1; T.release();
    // luneta
    settings.loadout.primary = 'm82'; T.start({ mode: 'ffa', bots: 0 }); const g2 = T.g, P = g2.player; P.spawnProtect = 0; T.run(1); out.arma = P.weapon.def.id; out.zoom = P.weapon.def.zoom && P.weapon.def.zoom[0];
    a.input.mouse.rightPressed = true; const lun = []; T.run(1.2, () => { lun.push(+cam.fov.toFixed(1)); }); out.lunMax = Math.max(...lun); out.lunFim = lun[lun.length - 1];
    P.zoomLevel = 0; const sai = []; T.run(1.2, () => { sai.push(+cam.fov.toFixed(1)); }); out.saiMax = Math.max(...sai); out.saiFim = sai[sai.length - 1];
    return out;
  });
  ok('centro da tela = direção do tiro (graus)', r.desvio < 0.02, r.desvio);
  ok('balanço cresce ao correr', r.anda > 0.015 && r.corre > r.anda * 1.6 && r.corre < 0.12, [r.anda, r.corre, r.reta]);
  ok('corpo baixo no som do passo', r.passos >= 4 && Number(r.pePasso) < 0.1, [r.passos, r.pePasso]);
  ok('campo abre na corrida', r.fovCorrida > 84 && r.fovCorrida < 88, r.fovCorrida);
  ok('dano inclina para o lado oposto', r.direita.ini * r.esquerda.ini < 0 && r.direita.pico > 1.5 && r.direita.pico < 8, [r.direita, r.esquerda]);
  ok('tremida assenta', r.direita.fim < 0.1 && r.esquerda.fim < 0.1, 0);
  ok('estável a 14 quadros por segundo', r.lento.pico < 9 && r.lento.fim < 0.3, r.lento);
  ok('tranco do tiro', r.tiroFov > 0.2 && r.tiroRoll > 0.1 && r.armaVolta < 0.001, [r.tiroFov, r.tiroRoll, r.armaVolta]);
  ok('movimento em 0% para tudo', r.zero.roll < 0.01 && r.zero.y < 0.001 && r.zero.fov < 0.01, r.zero);
  ok('luneta abre e depois aproxima', r.lunMax > 82 && Math.abs(r.lunFim - r.zoom) < 0.3, [r.arma, r.zoom, r.lunMax, r.lunFim]);
  ok('saída da luneta volta ao normal', Math.abs(r.saiFim - 80) < 0.3 && r.saiMax < 88, [r.saiMax, r.saiFim]);
  console.log('erros', s.errors.length, s.errors.slice(0, 5)); console.log('falhas', falhas);
  await s.fechar(); process.exit(falhas || s.errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
