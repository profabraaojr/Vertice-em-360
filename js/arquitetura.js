// Arquitetura dos mapas gerados: ergue paredes, pisos, forros, remates e telhados a partir da planta,
// com sombra de contato nos vértices. Usa os mesmos materiais do cenário modelado (js/cenario.js).
import * as THREE from 'three';

const H = 5, S = 2; // altura das paredes e lado da célula, em metros
const SOLID = { '#': [[0, H]], w: [[0, 1], [2.3, H]], d: [[3, H]] };
const WALL = '#wd', SHADE = { '#': 0.6, w: 0.68, K: 0.66, X: 0.72, x: 0.78, b: 0.82, o: 0.8, T: 0.7 };
const ROOF = { city: { over: 0.35, rise: 0.12, max: 1.5 }, jungle: { over: 0.6, rise: 0.24, max: 2.4 }, ruins: { flat: 0.35, over: 0 } };

class Mesh {
  constructor(tile) { this.k = 1 / tile; this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }

  // quatro cantos em volta da face; a normal define o lado visível
  quad(p, n, c) {
    const b = this.p.length / 3, k = this.k, [a, d, e] = p;
    const ux = d[0] - a[0], uy = d[1] - a[1], uz = d[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    const front = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] > 0;
    p.forEach((q, j) => {
      this.p.push(...q); this.n.push(...n);
      const s = typeof c === 'number' ? c : c[j];
      this.c.push(s, s, s);
      if (Math.abs(n[1]) > 0.5) this.u.push((Math.abs(n[0]) > 0.05 ? q[2] : q[0]) * k, (Math.abs(n[0]) > 0.05 ? q[0] : q[2]) * k);
      else this.u.push((Math.abs(n[0]) > Math.abs(n[2]) ? q[2] : q[0]) * k, q[1] * k);
    });
    const t = p.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
    for (let j = 0; j < t.length; j += 3) this.i.push(b + t[j], b + t[front ? j + 1 : j + 2], b + t[front ? j + 2 : j + 1]);
  }

  box(x0, y0, z0, x1, y1, z1, c = 0.95) {
    this.quad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], c);
    this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], c * 0.6);
    for (const [x, n] of [[x0, -1], [x1, 1]]) this.quad([[x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]], [n, 0, 0], c);
    for (const [z, n] of [[z0, -1], [z1, 1]]) this.quad([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, n], c);
  }

  build() {
    if (!this.i.length) return null;
    const g = new THREE.BufferGeometry(), f = (a, s) => new THREE.Float32BufferAttribute(a, s);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3));
    g.setAttribute('uv', f(this.u, 2)); g.setAttribute('color', f(this.c, 3));
    g.setIndex(new THREE.BufferAttribute(new (this.p.length / 3 > 65535 ? Uint32Array : Uint16Array)(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}

// Altura da cumeeira acima do topo das paredes (as birutas ficam em cima dela).
export function roofRise(b, theme) {
  const R = ROOF[theme] || ROOF.city;
  return R.flat || Math.min(R.max, Math.min(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1) * S * R.rise) + 0.1;
}

// plan = { rows, buildings }; tiles = metros por repetição de cada parte
export function buildArchitecture({ rows, buildings }, HALF, theme, tiles) {
  const N = rows.length, M = {};
  for (const k of ['fora', 'dentro', 'piso', 'teto', 'remate', 'chao', 'cobertura']) M[k] = new Mesh(tiles[k]);
  const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? ' ' : rows[y][x]);
  const X = (c) => c * S - HALF;
  const roofed = rows.map((r) => new Array(r.length).fill(false));
  for (const b of buildings) for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) roofed[y][x] = true;
  const inner = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (at(x + i, y + j) === ',') return true; return false; };

  // sombra no chão: escurece junto do que está em volta de cada canto
  const corner = (x, y) => Math.min(...[[-1, -1], [0, -1], [-1, 0], [0, 0]].map(([i, j]) => SHADE[at(x + i, y + j)] || 1));
  const wallAt = (x, y) => at(x, y) === '#' || at(x, y) === 'w';

  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ch = rows[y][x], x0 = X(x), z0 = X(y), x1 = x0 + S, z1 = z0 + S, isWall = WALL.includes(ch);
    // ---------- piso e forro ----------
    if (ch !== '#' && ch !== 'w') {
      const m = roofed[y][x] ? M.piso : M.chao, h = roofed[y][x] ? 0.01 : 0, c = [corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)];
      if (Math.min(...c) === 1) m.quad([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], [0, 1, 0], 1);
      else {
        // quatro partes, para a sombra se concentrar perto da parede; sob um objeto o centro também escurece
        const mid = SHADE[ch] ? 0.6 : 1, e = (a, b) => (SHADE[ch] ? 0.8 : Math.min(1, 0.4 + Math.max(a, b) * 0.6 + (a + b < 1.4 ? 0 : 0.12)));
        const E = [e(c[0], c[1]), e(c[1], c[2]), e(c[2], c[3]), e(c[3], c[0])], cx = x0 + 1, cz = z0 + 1;
        // meio de uma aresta com parede do outro lado: sombra inteira
        [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([i, j], n) => { const s = SHADE[at(x + i, y + j)]; if (s) E[n] = s; });
        m.quad([[x0, h, z0], [cx, h, z0], [cx, h, cz], [x0, h, cz]], [0, 1, 0], [c[0], E[0], mid, E[3]]);
        m.quad([[cx, h, z0], [x1, h, z0], [x1, h, cz], [cx, h, cz]], [0, 1, 0], [E[0], c[1], E[1], mid]);
        m.quad([[cx, h, cz], [x1, h, cz], [x1, h, z1], [cx, h, z1]], [0, 1, 0], [mid, E[1], c[2], E[2]]);
        m.quad([[x0, h, cz], [cx, h, cz], [cx, h, z1], [x0, h, z1]], [0, 1, 0], [E[3], mid, E[2], c[3]]);
      }
      if (roofed[y][x] && !isWall) M.teto.quad([[x0, H, z0], [x1, H, z0], [x1, H, z1], [x0, H, z1]], [0, -1, 0], c.map((v) => v * 0.7 + 0.3));
    }
    if (!isWall) continue;

    // ---------- paredes ----------
    const w = inner(x, y) ? M.dentro : M.fora;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const other = SOLID[at(x + dx, y + dy)] || [];
      // cantos: escurece a borda encostada em outra parede
      const left = wallAt(x + dx - dy, y + dy - dx) ? 0.74 : 1, right = wallAt(x + dx + dy, y + dy + dx) ? 0.74 : 1;
      const cover = roofed[y + dy] && roofed[y + dy][x + dx];
      for (const [lo, hi] of SOLID[ch]) {
        const cuts = [...new Set([lo, hi, 0.6, 1, 2.3, 3, 4.2].filter((v) => v >= lo && v <= hi))].sort((a, b) => a - b);
        for (let i = 0; i + 1 < cuts.length; i++) {
          const a = cuts[i], b = cuts[i + 1];
          if (other.some(([l, h]) => l <= a && h >= b)) continue;
          const tone = (v) => (v === 0 ? 0.62 : v <= 0.6 ? 0.92 : cover && v > 4.5 ? 0.72 : 1), A = tone(a), B = tone(b);
          const fx = dx > 0 ? x1 : x0, fz = dy > 0 ? z1 : z0;
          const p = dx ? [[fx, a, z0], [fx, a, z1], [fx, b, z1], [fx, b, z0]] : [[x0, a, fz], [x1, a, fz], [x1, b, fz], [x0, b, fz]];
          // "left" é o vizinho no sentido negativo do eixo da face quando dx + dy > 0
          const l = dx + dy > 0 ? left : right, r = dx + dy > 0 ? right : left;
          w.quad(p, [dx, 0, dy], [A * l, A * r, B * r, B * l]);
        }
      }
    }
    if (ch !== '#') {
      // peitoril e verga, um pouco salientes
      const alongX = !!SOLID[at(x - 1, y)] && !!SOLID[at(x + 1, y)], e = 0.05, ex = alongX ? 0 : e, ez = alongX ? e : 0;
      const top = ch === 'w' ? 2.3 : 3;
      M.remate.box(x0 - ex, top - 0.03, z0 - ez, x1 + ex, top + 0.13, z1 + ez, 0.9);
      if (ch === 'w') M.remate.box(x0 - ex, 0.93, z0 - ez, x1 + ex, 1.03, z1 + ez, 0.95);
    }
    if (!roofed[y][x]) {
      const o = 0.07, side = (i, j) => (SOLID[at(x + i, y + j)] ? 0 : o);
      (theme === 'jungle' ? M.fora : M.remate).box(x0 - side(-1, 0), H - 0.02, z0 - side(0, -1), x1 + side(1, 0), H + 0.14, z1 + side(0, 1));
    }
  }

  // ---------- telhados e vigas ----------
  const R = ROOF[theme] || ROOF.city;
  for (const b of buildings) {
    const o = R.over, x0 = X(b.x0) - o, x1 = X(b.x1 + 1) + o, z0 = X(b.y0) - o, z1 = X(b.y1 + 1) + o, y0 = H + 0.02;
    const alongX = x1 - x0 >= z1 - z0;
    for (let c = 2; c < (alongX ? b.x1 - b.x0 : b.y1 - b.y0) - 1; c += 2) {
      const p = (alongX ? X(b.x0 + c) : X(b.y0 + c)) + 1;
      if (alongX) M.remate.box(p - 0.1, 4.76, X(b.y0 + 1), p + 0.1, H - 0.01, X(b.y1), 0.7); else M.remate.box(X(b.x0 + 1), 4.76, p - 0.1, X(b.x1), H - 0.01, p + 0.1, 0.7);
    }
    if (R.flat) { M.cobertura.box(x0, y0, z0, x1, y0 + R.flat, z1); continue; }
    const top = H + roofRise(b, theme), e = y0 + 0.1;
    M.cobertura.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], 0.55);
    const run = (alongX ? z1 - z0 : x1 - x0) / 2, len = Math.hypot(run, top - e), ny = run / len, ns = (top - e) / len;
    // (a, v): a = ao longo da cumeeira, v = atravessado
    const P = (a, y, v) => (alongX ? [a, y, v] : [v, y, a]), a0 = alongX ? x0 : z0, a1 = alongX ? x1 : z1, v0 = alongX ? z0 : x0, v1 = alongX ? z1 : x1, vm = (v0 + v1) / 2;
    for (const [v, s] of [[v0, -1], [v1, 1]]) {
      M.cobertura.quad([P(a0, e, v), P(a1, e, v), P(a1, top, vm), P(a0, top, vm)], alongX ? [0, ny, ns * s] : [ns * s, ny, 0], [0.88, 0.88, 1, 1]);
      M.remate.quad([P(a0, y0, v), P(a1, y0, v), P(a1, e, v), P(a0, e, v)], alongX ? [0, 0, s] : [s, 0, 0], 0.8);
    }
    for (const [a, s] of [[a0, -1], [a1, 1]]) {
      const n = alongX ? [s, 0, 0] : [0, 0, s];
      M.remate.quad([P(a, y0, v0), P(a, y0, v1), P(a, e, v1), P(a, e, v0)], n, 0.8);
      M.dentro.quad([P(a, e, v0), P(a, e, v1), P(a, top, vm)], n, 0.9);
    }
  }
  return Object.fromEntries(Object.entries(M).map(([k, m]) => [k, m.build()]));
}
