// Mapas gerados (js/gerador.js, js/arquitetura.js). Uso: node tests/mapas.cjs [plantas|convidado|bots <mapa> <semente>...]
const { abrir } = require('./lib.cjs');
const [, , parte = 'plantas', mapa = 'ferrugem', ...sementes] = process.argv;
const falhas = [];
const conferir = (nome, ok, extra = '') => { console.log(ok ? 'ok   ' : 'FALHA', nome, extra); if (!ok) falhas.push(nome); };

(async () => {
  const s = await abrir();
  if (parte === 'plantas') {
    for (const tema of ['city', 'jungle', 'ruins']) {
      const r = await s.page.evaluate(async (tema) => {
        const { generate, checkLayout } = await import('./js/gerador.js');
        const out = { n: 600, recusadas: 0, tentativas: 0, simetria: 0, repetiu: 0, distintas: 0, predios: 1e9, maxPredios: 0, semPorta: 0, retaMax: 0 }, vistos = new Set();
        const passa = '.,dAZvxbw';
        for (let sem = 1; sem <= out.n; sem++) {
          const g = generate(sem * 1663, tema);
          if (!g || checkLayout(g.rows)) { out.recusadas++; continue; }
          const { rows } = g, N = rows.length;
          out.tentativas = Math.max(out.tentativas, g.tries);
          if (sem % 20 === 0 && generate(sem * 1663, tema).rows.join() !== rows.join()) out.repetiu++;
          vistos.add(rows.join());
          const troca = { A: 'Z', Z: 'A' };
          for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if ((troca[rows[y][x]] || rows[y][x]) !== rows[N - 1 - y][N - 1 - x]) out.simetria++;
          out.predios = Math.min(out.predios, g.buildings.length); out.maxPredios = Math.max(out.maxPredios, g.buildings.length);
          for (const b of g.buildings) {
            let portas = 0;
            for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (rows[y][x] === 'd' && (x === b.x0 || x === b.x1 || y === b.y0 || y === b.y1)) portas++;
            if (portas < 2) out.semPorta++;
          }
          for (let a = 0; a < N; a++) { let h = 0, v = 0; for (let b = 0; b < N; b++) { h = passa.includes(rows[a][b]) ? h + 1 : 0; v = passa.includes(rows[b][a]) ? v + 1 : 0; out.retaMax = Math.max(out.retaMax, h, v); } }
        }
        out.distintas = vistos.size;
        return out;
      }, tema);
      console.log(tema, JSON.stringify(r));
      conferir(`${tema}: todas válidas, simétricas, repetíveis e diferentes`, !r.recusadas && !r.simetria && !r.repetiu && r.distintas === r.n);
      conferir(`${tema}: nenhuma reta de visão acima de 52 m`, r.retaMax <= 26);
      conferir(`${tema}: prédios com duas saídas ou mais`, r.predios >= 2 && !r.semPorta);
    }
  } else if (parte === 'convidado') {
    // o anfitrião sorteia; o convidado monta a planta com a configuração recebida pela rede
    const p2 = await s.context.newPage();
    await p2.goto(s.page.url());
    await p2.waitForFunction(() => window.__vertice && document.querySelector('#loading').classList.contains('done'), null, { timeout: 180000 });
    for (const map of ['ferrugem', 'ruinas']) {
      const [cfg, a] = await s.page.evaluate((map) => {
        window.T.start({ map, mode: 'team', bots: 3, seed: undefined });
        const g = window.T.g; return [JSON.stringify(g.config), [g.map.seed, JSON.stringify(g.map.boxes)]];
      }, map);
      const b = await p2.evaluate(([map, cfg]) => { const m = window.__vertice; m.renderer.setAnimationLoop(null); m.game.startClient = () => {}; m.startCoopClient({ config: JSON.parse(cfg), roster: [] }); return [m.map.seed, JSON.stringify(m.map.boxes)]; }, [map, cfg]);
      conferir(`${map}: convidado com o mesmo mapa`, a[0] > 0 && a[0] === b[0] && a[1] === b[1], `semente ${a[0]}`);
    }
    const r = await s.page.evaluate(() => {
      const T = window.T, a = T.app, o = [];
      T.start({ mode: 'ffa', bots: 1, seed: undefined }); const s1 = a.map.seed;
      a.restart(); o.push(a.map.seed === s1);
      a.state = 'ended'; a.restart(); o.push(a.map.seed !== s1 && a.map.seed > 0);
      T.start({ mode: 'story', mission: 'm1', map: 'ferrugem', seed: 5, intro: false }); o.push(a.map.seed === 0);
      for (const ruim of ['x', -1, 1e12, {}, null, NaN]) { T.start({ mode: 'ffa', seed: ruim }); o.push(a.map.seed === 0); }
      return o;
    });
    conferir('reiniciar repete, jogar de novo sorteia, missão fixa, semente inválida ignorada', r.every(Boolean), JSON.stringify(r));
  } else {
    for (const [i, sem] of sementes.map(Number).entries()) {
      const r = await s.page.evaluate(([map, seed, mode]) => {
        const T = window.T;
        T.start({ map, seed, mode, bots: 11, difficulty: 'veterano', rounds: 99 });
        const g = T.g, st = new Map(g.bots.map((b) => [b, { x: b.pos.x, z: b.pos.z, t: 0, max: 0 }]));
        let parede = 0, fora = 0, tick = 0, kills = 0;
        T.run(180, () => {
          g.player.spawnProtect = 9;
          if (++tick % 15) return false;
          for (const b of g.bots) {
            const e = st.get(b);
            if (!b.alive || g.phase !== 'live' || Math.hypot(b.pos.x - e.x, b.pos.z - e.z) > 0.6) { e.t = 0; e.x = b.pos.x; e.z = b.pos.z; if (!b.alive) continue; } else if (b.state !== 'engage') { e.t += 0.5; e.max = Math.max(e.max, e.t); }
            if (g.world.overlapsAny(b.pos.x - 0.12, b.pos.y + 0.4, b.pos.z - 0.12, b.pos.x + 0.12, b.pos.y + 1, b.pos.z + 0.12)) parede++;
            if (Math.abs(b.pos.x) > g.world.half || Math.abs(b.pos.z) > g.world.half || b.pos.y < -0.2 || b.pos.y > 6) fora++;
          }
          return !g.active;
        }, 1 / 30);
        for (const c of g.combatants) kills += c.kills;
        return { map, seed, mode, abates: kills, rodada: g.round, paradoMax: Math.max(...[...st.values()].map((e) => e.max)), parede, fora };
      }, [mapa, sem, i % 2 ? 'team' : 'ffa']);
      conferir(`${mapa} ${sem}`, !r.parede && !r.fora && r.paradoMax < 15 && r.abates > 0, JSON.stringify(r));
    }
  }
  conferir('sem erros no console', !s.errors.length, [...new Set(s.errors)].slice(0, 4).join(' / '));
  await s.fechar();
  process.exit(falhas.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
