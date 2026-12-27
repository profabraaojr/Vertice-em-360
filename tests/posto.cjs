// Missão 4: o que se vê do posto, e se a missão fecha quando o jogador desce para quem ficou escondido.
const { abrir } = require('./lib.cjs');
(async () => {
  const s = await abrir();
  const r = await s.page.evaluate(() => {
    const T = window.T; T.start({ mode: 'story', mission: 'm4', map: 'ruinas', difficulty: 'soldado', intro: false });
    const g = T.g, m = g.story, p = g.player, out = {};
    out.posto = [p.pos.x, p.pos.y, p.pos.z].map((v) => +v.toFixed(1));
    T.run(0.5);
    out.visiveis = m.def.crew.map((c, i) => {
      const b = m.crew[i].b;
      let ok = false;
      for (let dx = -2.5; dx <= 2.5 && !ok; dx += 0.5) for (let dz = -2.5; dz <= 2.5 && !ok; dz += 0.5) {
        const x = p.pos.x + dx, z = p.pos.z + dz;
        if (g.world.overlapsAny(x - 0.3, 2.75, z - 0.3, x + 0.3, 4.4, z + 0.3) || !g.world.overlapsAny(x - 0.1, 2.3, z - 0.1, x + 0.1, 2.65, z + 0.1)) continue;
        for (const h of [1.72, 1.55, 1.2, 0.8]) if (g.world.clear(x, 2.7 + 1.62, z, b.pos.x, b.pos.y + h, b.pos.z)) { ok = true; break; }
      }
      return `${c.at}${c.marksman ? ' (Agulha)' : ''}: ${ok ? 'sim' : 'NÃO'}`;
    });
    return out;
  });
  console.log(r);
  console.log('erros', s.errors.length, s.errors.slice(0, 3));
  await s.fechar();
})().catch((e) => { console.error(e.message); process.exit(1); });
