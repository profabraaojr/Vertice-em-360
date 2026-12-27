// Regressão: escalar um peitoril sob a verga de uma janela não pode jogar o jogador para dentro da parede.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir();
  const r = await s.page.evaluate(() => {
    const T = window.T; T.start({ map: 'noite', mode: 'ffa', bots: 0 });
    const g = T.g, p = g.player;
    const from = { x: -15.67, z: 17.66 }, to = { x: -16.62, z: 18.6 };
    p.spawnAt(from.x, from.z, Math.atan2(-(to.x - from.x), -(to.z - from.z))); p.resetView(); T.run(0.2);
    T.press('Space'); T.run(1 / 60); T.release();
    const escalou = !!p.climb, alvo = p.climb && [p.climb.to.x, p.climb.to.y, p.climb.to.z].map((v) => +v.toFixed(2));
    let dentro = 0;
    T.run(3, () => {
      if (!p.climb && g.world.overlapsAny(p.pos.x - 0.15, p.pos.y + 0.45, p.pos.z - 0.15, p.pos.x + 0.15, p.pos.y + 0.9, p.pos.z + 0.15)) dentro++;
      return false;
    });
    return { escalou, alvo, final: [p.pos.x, p.pos.y, p.pos.z].map((v) => +v.toFixed(2)), quadrosDentroDaParede: dentro };
  });
  console.log(JSON.stringify(r), 'erros', s.errors.length);
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
