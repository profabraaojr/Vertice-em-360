// Gera a versão leve das peças repetidas dos mapas, usada de longe: mesmos vértices, menos triângulos.
// Uso: npm i --no-save meshoptimizer && node simplifica.mjs   (reescreve assets/mapas/pecas.bin; pode rodar de novo)
import fs from 'node:fs';
import { MeshoptSimplifier as S } from 'meshoptimizer';

await S.ready;
const F = 'assets/mapas/pecas.bin', META = { conteiner: 0.3, caixa: 0.3, caixa2: 0.3, barril: 0.35, urna: 0.35, rochaBaixa: 0.35, rochaAlta: 0.35, penedo: 0.35, blocoBaixo: 0.4, blocoAlto: 0.4, coluna0: 0.25, coluna1: 0.3, coluna2: 0.35, coluna3: 0.35, arvoreA: 0.5, arvoreB: 0.5, arvoreLonge: 0.5 };
const b = fs.readFileSync(F), n = b.readUInt32LE(0), meta = JSON.parse(b.subarray(4, 4 + n)), o = 4 + n;
const fim = Math.max(...Object.values(meta).map((m) => m.ix + m.i * (m.big ? 4 : 2)));
const partes = [Buffer.from(b.subarray(o, o + fim))];
let em = fim;
for (const [k, alvo] of Object.entries(META)) {
  const m = meta[k], p = new Float32Array(m.n * 3), at = new Float32Array(m.n * 6), ix = new Uint32Array(m.i);
  for (let i = 0; i < m.n * 3; i++) { p[i] = b.readUInt16LE(o + m.p + i * 2) * m.sc; at[Math.floor(i / 3) * 6 + (i % 3)] = b.readInt8(o + m.nr + i) / 127; at[Math.floor(i / 3) * 6 + 3 + (i % 3)] = b[o + m.c + i] / 255; }
  for (let i = 0; i < m.i; i++) ix[i] = b.readUInt16LE(o + m.ix + i * 2);
  const [r, erro] = S.simplifyWithAttributes(ix, p, 3, at, 6, [0.25, 0.25, 0.25, 0.15, 0.15, 0.15], null, Math.floor(m.i * alvo / 3) * 3, 0.03, []);
  delete m.i2; delete m.ix2;
  console.log(k, m.i / 3, '->', r.length / 3, `erro ${(erro * S.getScale(p, 3) * 100).toFixed(1)} cm`);
  if (r.length > m.i * 0.8) continue;
  const u = Buffer.alloc(r.length * 2);
  r.forEach((v, i) => u.writeUInt16LE(v, i * 2));
  if (em % 2) { partes.push(Buffer.alloc(1)); em++; }
  m.ix2 = em; m.i2 = r.length; em += u.length; partes.push(u);
}
let h = Buffer.from(JSON.stringify(meta));
h = Buffer.concat([h, Buffer.alloc((4 - (h.length % 4)) % 4, 32)]);
const t = Buffer.alloc(4);
t.writeUInt32LE(h.length);
fs.writeFileSync(F, Buffer.concat([t, h, ...partes]));
