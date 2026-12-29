// Superfície exata do cenário para balas, foguetes e granadas: os triângulos das próprias peças
// desenhadas, repartidos numa grade. O corpo dos combatentes continua a usar as caixas de physics.js,
// mais simples e previsíveis para andar, subir e se proteger.
import * as THREE from 'three';

const CEL = 2; // lado da célula, m
// peças sólidas do cenário (folhagem, capim e entorno ficam de fora)
const PECAS = new Set(['caixa', 'caixa2', 'conteiner', 'barril', 'rochaBaixa', 'rochaAlta', 'penedo', 'arvoreA', 'arvoreB', 'blocoBaixo', 'blocoAlto', 'coluna0', 'coluna1', 'coluna2', 'coluna3', 'urna']);
const PAREDES = new Set(['fora', 'dentro', 'remate']);

export class Malha {
  // cenario: grupo devolvido por loadScenery; boxes: colisores do mapa; half: meia largura do mapa
  constructor(cenario, boxes, half) {
    this.half = half + CEL * 2;
    this.n = Math.ceil((this.half * 2) / CEL);
    const pos = [], dono = [], donos = new Set(); // dono: caixa a que o triângulo pertence, ou -1 nas paredes
    const M = new THREE.Matrix4(), P = new THREE.Vector3();
    for (const m of cenario.children) {
      if (m.isInstancedMesh && PECAS.has(m.name)) {
        if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
        for (let i = 0; i < m.count; i++) {
          m.getMatrixAt(i, M);
          P.setFromMatrixPosition(M);
          const y = P.y + 0.3, k = boxes.findIndex((b) => P.x > b.min[0] && P.x < b.max[0] && P.z > b.min[2] && P.z < b.max[2] && y > b.min[1] && y < b.max[1]);
          if (k < 0) continue; // fora da área de jogo
          // pedra ou bloco empilhado é uma peça só para dois colisores: todos os que ela preenche
          const alto = P.y + m.geometry.boundingBox.max.y * M.getMaxScaleOnAxis();
          boxes.forEach((b, j) => { if (j === k || (P.x > b.min[0] && P.x < b.max[0] && P.z > b.min[2] && P.z < b.max[2] && b.min[1] >= P.y && b.max[1] < alto + 0.15)) donos.add(j); });
          this.junta(m.geometry, M, k, pos, dono);
        }
      } else if (m.isMesh && PAREDES.has(m.name)) this.junta(m.geometry, null, -1, pos, dono);
    }
    this.tri = new Float32Array(pos);
    this.dono = new Int32Array(dono);
    this.boxes = boxes;
    this.visto = new Int32Array(dono.length); // evita testar duas vezes o triângulo que ocupa várias células
    this.vez = 0;
    // grade em lista compacta: ini[c] a ini[c + 1] são os triângulos da célula c
    const N = this.n, conta = new Uint32Array(N * N + 1), cobre = (t, fn) => {
      const T = this.tri, o = t * 9;
      const x0 = this.cel(Math.min(T[o], T[o + 3], T[o + 6])), x1 = this.cel(Math.max(T[o], T[o + 3], T[o + 6]));
      const z0 = this.cel(Math.min(T[o + 2], T[o + 5], T[o + 8])), z1 = this.cel(Math.max(T[o + 2], T[o + 5], T[o + 8]));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) fn(z * N + x);
    };
    for (let t = 0; t < dono.length; t++) cobre(t, (c) => { conta[c + 1]++; });
    for (let c = 0; c < N * N; c++) conta[c + 1] += conta[c];
    this.ini = conta;
    this.lista = new Uint32Array(conta[N * N]);
    const at = conta.slice();
    for (let t = 0; t < dono.length; t++) cobre(t, (c) => { this.lista[at[c]++] = t; });
    // estas caixas passam a valer só para os corpos: para os projéteis vale a peça desenhada
    for (const k of donos) boxes[k].fina = true;
    this._r = { t: 0, nx: 0, ny: 0, nz: 0, mat: 'concrete', dono: -1 };
  }

  cel(v) { return Math.max(0, Math.min(this.n - 1, Math.floor((v + this.half) / CEL))); }

  junta(g, M, k, pos, dono) {
    const p = g.attributes.position.array, ix = g.index.array, v = new THREE.Vector3(), q = new Float32Array(p.length);
    for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]); if (M) v.applyMatrix4(M); q[i] = v.x; q[i + 1] = v.y; q[i + 2] = v.z; }
    for (let i = 0; i < ix.length; i += 3) {
      for (let j = 0; j < 3; j++) { const a = ix[i + j] * 3; pos.push(q[a], q[a + 1], q[a + 2]); }
      dono.push(k);
    }
  }

  // Percorre as células sob o raio; fn(triângulo, t) recebe cada batida até max.
  raio(ox, oy, oz, dx, dy, dz, max, fn) {
    const N = this.n, T = this.tri, H = this.half, vez = ++this.vez;
    let x = Math.floor((ox + H) / CEL), z = Math.floor((oz + H) / CEL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ax = Math.abs(dx) < 1e-9 ? Infinity : CEL / Math.abs(dx), az = Math.abs(dz) < 1e-9 ? Infinity : CEL / Math.abs(dz);
    let tx = ax === Infinity ? Infinity : ((x + (dx > 0 ? 1 : 0)) * CEL - H - ox) / dx;
    let tz = az === Infinity ? Infinity : ((z + (dz > 0 ? 1 : 0)) * CEL - H - oz) / dz;
    let t0 = 0;
    while (t0 <= max && x >= 0 && z >= 0 && x < N && z < N) {
      const c = z * N + x;
      for (let i = this.ini[c]; i < this.ini[c + 1]; i++) {
        const k = this.lista[i];
        if (this.visto[k] === vez) continue;
        this.visto[k] = vez;
        const o = k * 9;
        const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2];
        const e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2];
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det, sxx = ox - T[o], syy = oy - T[o + 1], szz = oz - T[o + 2];
        const u = (sxx * px + syy * py + szz * pz) * inv;
        if (u < -1e-5 || u > 1.00001) continue;
        const qx = syy * e1z - szz * e1y, qy = szz * e1x - sxx * e1z, qz = sxx * e1y - syy * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < -1e-5 || u + v > 1.00001) continue;
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (t > 1e-5 && t < max) max = fn(k, t) ?? max;
      }
      if (tx < tz) { t0 = tx; tx += ax; x += sx; } else { t0 = tz; tz += az; z += sz; }
    }
  }

  // normal do triângulo, voltada contra a direção (dx, dy, dz)
  normal(k, dx, dy, dz, out) {
    const T = this.tri, o = k * 9;
    const ax = T[o + 3] - T[o], ay = T[o + 4] - T[o + 1], az = T[o + 5] - T[o + 2], bx = T[o + 6] - T[o], by = T[o + 7] - T[o + 1], bz = T[o + 8] - T[o + 2];
    let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    const l = Math.hypot(x, y, z) || 1, s = x * dx + y * dy + z * dz > 0 ? -1 / l : 1 / l;
    out.nx = x * s; out.ny = y * s; out.nz = z * s;
    return out;
  }

  mat(k) { const d = this.dono[k]; return d < 0 ? 'concrete' : this.boxes[d].mat; }

  // Triângulos que podem encostar numa esfera dentro da região dada.
  perto(x0, y0, z0, x1, y1, z1, out) {
    out.length = 0;
    const T = this.tri, N = this.n, vez = ++this.vez;
    for (let z = this.cel(z0); z <= this.cel(z1); z++) for (let x = this.cel(x0); x <= this.cel(x1); x++) {
      const c = z * N + x;
      for (let i = this.ini[c]; i < this.ini[c + 1]; i++) {
        const k = this.lista[i], o = k * 9;
        if (this.visto[k] === vez) continue;
        this.visto[k] = vez;
        if (Math.min(T[o], T[o + 3], T[o + 6]) > x1 || Math.max(T[o], T[o + 3], T[o + 6]) < x0) continue;
        if (Math.min(T[o + 1], T[o + 4], T[o + 7]) > y1 || Math.max(T[o + 1], T[o + 4], T[o + 7]) < y0) continue;
        if (Math.min(T[o + 2], T[o + 5], T[o + 8]) > z1 || Math.max(T[o + 2], T[o + 5], T[o + 8]) < z0) continue;
        out.push(k);
      }
    }
    return out;
  }

  // Ponto do triângulo k mais próximo de (px, py, pz), em out[0..2].
  proximo(k, px, py, pz, out) {
    const T = this.tri, o = k * 9, ax = T[o], ay = T[o + 1], az = T[o + 2];
    const abx = T[o + 3] - ax, aby = T[o + 4] - ay, abz = T[o + 5] - az, acx = T[o + 6] - ax, acy = T[o + 7] - ay, acz = T[o + 8] - az;
    const apx = px - ax, apy = py - ay, apz = pz - az;
    const p = (v, w) => { out[0] = ax + abx * v + acx * w; out[1] = ay + aby * v + acy * w; out[2] = az + abz * v + acz * w; return out; };
    const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
    if (d1 <= 0 && d2 <= 0) return p(0, 0);
    const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    if (d3 >= 0 && d4 <= d3) return p(1, 0);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return p(d1 / (d1 - d3), 0);
    const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    if (d6 >= 0 && d5 <= d6) return p(0, 1);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return p(0, d2 / (d2 - d6));
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return p(1 - w, w); }
    const den = 1 / (va + vb + vc);
    return p(vb * den, vc * den);
  }
}
