// Gerador de mapas: a mesma semente produz sempre a mesma planta, em qualquer aparelho.
// Trabalha na grade de caracteres de js/map.js (cada célula = 2 x 2 m) e desenha só a metade de
// cima; a de baixo é o espelho pontual, para as duas bases terem o mesmo terreno.
import { mulberry32 } from './utils.js';

export const SIDE = 52;
const HALF_ROWS = SIDE / 2, LAST = SIDE - 1;
export const SEED_MAX = 999999;
export const newSeed = () => 1 + Math.floor(Math.random() * SEED_MAX);
export const cleanSeed = (v) => (Number.isInteger(v) && v >= 1 && v <= SEED_MAX ? v : 0);

const WALK = new Set(['.', ',', 'd', 'A', 'Z', 'v']);
const LOW = new Set(['x', 'b', 'w']); // bloqueia a passagem, mas não a visão

// Regras por ambiente. cover: maior distância, em células, até uma cobertura; sight: maior reta sem
// nada que tape a visão; house: maior lado de um galpão; lots: peso de cada tipo de lote; pieces: coberturas [desenho, peso].
const RULES = {
  city: {
    lot: 8, max: 15, house: 17, street: [2, 3], cover: 3, sight: 19, min: { corredor: 1, predio: 1, patio: 1, beco: 1 },
    lots: { predio: 4, corredor: 3, patio: 3, beco: 2, livre: 1 },
    pieces: [[['x'], 4], [['xx'], 3], [['xx', 'xx'], 2], [['X'], 3], [['b'], 3], [['KKKK'], 1]], tall: [['X'], ['KKKK'], ['K', 'K', 'K', 'K']], inside: 'xxXb',
  },
  jungle: {
    lot: 9, max: 17, house: 10, street: [3, 4], cover: 2, sight: 15, min: { predio: 2, muro: 1 },
    lots: { predio: 2, muro: 2, livre: 6 },
    pieces: [[['T'], 9], [['v'], 5], [['xx'], 2], [['x'], 2], [['X'], 2], [['KKK', 'KKK'], 1], [['b'], 1]], tall: [['T'], ['X'], ['KKK', 'KKK']], inside: 'xxb',
  },
  ruins: {
    lot: 8, max: 16, house: 13, street: [2, 3], cover: 3, sight: 17, min: { predio: 1, corredor: 1, colunata: 1, muro: 2 },
    lots: { predio: 2, corredor: 1, colunata: 3, muro: 4, livre: 1 },
    pieces: [[['o'], 6], [['x'], 4], [['xx'], 2], [['X'], 3], [['b'], 2], [['KKKK', 'KKKK'], 1]], tall: [['X'], ['KKKK'], ['X']], inside: 'xob',
  },
};

class Plan {
  constructor(seed, rules) {
    this.rnd = mulberry32(seed);
    this.R = rules;
    this.g = Array.from({ length: HALF_ROWS }, (_, y) => Array.from({ length: SIDE }, (_, x) => (y === 0 || x === 0 || x === LAST ? '#' : '.')));
    this.buildings = [];
    this.lots = [];
  }

  int(a, b) { return a + Math.floor(this.rnd() * (b - a + 1)); }
  pick(l) { return l[Math.floor(this.rnd() * l.length)]; }
  weighted(list) {
    let t = this.rnd() * list.reduce((s, e) => s + e[1], 0);
    for (const [v, w] of list) if ((t -= w) < 0) return v;
    return list[0][0];
  }

  // leitura na grade inteira: a metade de baixo vem do espelho
  at(x, y) {
    if (x < 0 || y < 0 || x > LAST || y > LAST) return '#';
    if (y < HALF_ROWS) return this.g[y][x];
    const c = this.g[LAST - y][LAST - x];
    return c === 'Z' ? 'A' : c;
  }

  set(x, y, c) { this.g[y][x] = c; }
  rect(x0, y0, x1, y1, c) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c); }
  base(x, y) { return x <= 11 && y <= 6; }

  // ---------- divisão do terreno em lotes separados por ruas ----------
  split(r) {
    const { lot, max, street } = this.R;
    const w = r.x1 - r.x0 + 1, h = r.y1 - r.y0 + 1, s = this.int(...street);
    const canX = w >= lot * 2 + s, canY = h >= lot * 2 + s;
    const need = w > max || h > max - 3;
    if ((!canX && !canY) || (!need && this.rnd() < 0.55)) { if (w >= 5 && h >= 5) this.lots.push({ ...r, w, h }); return; }
    if (canX && (!canY || w * (0.7 + this.rnd() * 0.6) >= h)) {
      const c = this.int(r.x0 + lot, r.x1 - lot - s + 1);
      this.split({ ...r, x1: c - 1 }); this.split({ ...r, x0: c + s });
    } else {
      const c = this.int(r.y0 + lot, r.y1 - lot - s + 1);
      this.split({ ...r, y1: c - 1 }); this.split({ ...r, y0: c + s });
    }
  }

  // ---------- lotes ----------
  shrink(r, minW, minH, k = 2) {
    const dx = Math.min(this.int(0, k), r.w - minW), dy = Math.min(this.int(0, k), r.h - minH);
    const l = this.int(0, Math.max(0, dx)), t = this.int(0, Math.max(0, dy));
    const x0 = r.x0 + l, y0 = r.y0 + t, x1 = r.x1 - (Math.max(0, dx) - l), y1 = r.y1 - (Math.max(0, dy) - t);
    return { x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }

  shell(r, kind) {
    this.rect(r.x0, r.y0, r.x1, r.y1, '#');
    this.rect(r.x0 + 1, r.y0 + 1, r.x1 - 1, r.y1 - 1, ',');
    this.buildings.push({ x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, kind });
  }

  // Portas em lados diferentes (sempre duas ou mais) e janelas no que sobrar.
  openings(r) {
    const { x0, y0, x1, y1 } = r, sides = [];
    const side = (cells, dx, dy) => {
      const ok = cells.filter(([x, y]) => this.at(x + dx, y + dy) === '.' && this.at(x - dx, y - dy) === ',');
      if (ok.length) sides.push({ ok, dx, dy });
    };
    const xs = [], ys = [];
    for (let x = x0 + 1; x < x1; x++) xs.push(x);
    for (let y = y0 + 1; y < y1; y++) ys.push(y);
    side(xs.map((x) => [x, y0]), 0, -1); side(xs.map((x) => [x, y1]), 0, 1);
    side(ys.map((y) => [x0, y]), -1, 0); side(ys.map((y) => [x1, y]), 1, 0);
    for (let i = sides.length - 1; i > 0; i--) { const j = this.int(0, i); [sides[i], sides[j]] = [sides[j], sides[i]]; }
    let doors = sides.reduce((n, s) => n + s.ok.filter(([x, y]) => this.at(x, y) === 'd').length, 0);
    const want = Math.max(2, Math.min(sides.length, 2 + Math.floor((r.w * r.h) / 90)));
    sides.forEach((s, i) => {
      if (i >= want && doors >= 2) return;
      const [x, y] = this.pick(s.ok);
      this.set(x, y, 'd'); doors++;
      const nx = x + (s.dy ? 1 : 0), ny = y + (s.dx ? 1 : 0);
      if (s.ok.length > 5 && this.rnd() < 0.5 && s.ok.some(([a, b]) => a === nx && b === ny)) this.set(nx, ny, 'd');
    });
    for (const s of sides) for (const [x, y] of s.ok) if (this.at(x, y) === '#' && this.rnd() < 0.3) this.set(x, y, 'w');
    return doors >= 2;
  }

  // Cobertura interna: só onde toda a volta é piso, então nunca fecha uma passagem.
  furnish(r) {
    for (let n = Math.floor((r.w * r.h) / 16); n > 0; n--) {
      const x = this.int(r.x0 + 1, r.x1 - 1), y = this.int(r.y0 + 1, r.y1 - 1);
      if (this.clear(x, y, 1, 1, ',')) this.set(x, y, this.pick([...this.R.inside]));
    }
  }

  predio(lot) {
    const r = this.shrink(lot, 6, 6, 3), cap = this.R.house;
    if (r.w < 5 || r.h < 5) return false;
    if (r.w > cap) { r.w = this.int(cap - 2, cap); r.x0 = this.int(r.x0, r.x1 - r.w + 1); r.x1 = r.x0 + r.w - 1; }
    if (r.h > cap) { r.h = this.int(cap - 2, cap); r.y0 = this.int(r.y0, r.y1 - r.h + 1); r.y1 = r.y0 + r.h - 1; }
    this.shell(r, 'galpao');
    // galpão grande: uma divisória com passagem
    if (r.w >= 12 && this.rnd() < 0.6) {
      const x = this.int(r.x0 + 5, r.x1 - 5);
      this.rect(x, r.y0 + 1, x, r.y1 - 1, '#');
      this.set(x, this.int(r.y0 + 2, r.y1 - 2), 'd');
    }
    this.openings(r);
    this.furnish(r);
    return true;
  }

  // Prédio de salas: corredor de ponta a ponta, com salas de um lado ou dos dois.
  corredor(lot) {
    const r = this.shrink(lot, 11, 8, 1), across = r.w >= r.h; // corredor no eixo maior
    const len = across ? r.w : r.h, dep = across ? r.h : r.w;
    if (len < 10 || dep < 7) return false;
    this.shell(r, 'salas');
    const put = (a, b, c) => (across ? this.set(r.x0 + a, r.y0 + b, c) : this.set(r.x0 + b, r.y0 + a, c));
    const both = dep >= 11, c0 = both ? Math.floor(dep / 2) - 1 : this.rnd() < 0.5 ? 1 : dep - 3; // corredor: c0 e c0 + 1
    for (const [wall, lo, hi] of [[c0 - 1, 1, c0 - 2], [c0 + 2, c0 + 3, dep - 2]]) {
      if (hi - lo < 1) continue; // sem espaço para salas: é a parede externa
      for (let a = 1; a < len - 1; a++) put(a, wall, '#');
      let a0 = 1;
      while (a0 < len - 1) {
        let a1 = a0 + this.int(3, 5);
        if (len - 2 - a1 < 4) a1 = len - 1;
        for (let b = lo; b <= hi; b++) if (a1 < len - 1) put(a1, b, '#');
        put(this.int(a0, a1 - 1), wall, 'd');
        a0 = a1 + 1;
      }
    }
    // as duas pontas do corredor saem para a rua, quando há rua
    for (const [a, out] of [[0, -1], [len - 1, len]]) {
      const b = c0 + this.int(0, 1), X = across ? r.x0 + out : r.x0 + b, Y = across ? r.y0 + b : r.y0 + out;
      if (this.at(X, Y) === '.') put(a, b, 'd');
    }
    this.openings(r);
    this.furnish(r);
    return true;
  }

  // Beco: dois muros paralelos com aberturas desencontradas.
  beco(lot) {
    const across = lot.w >= lot.h, len = across ? lot.w : lot.h, dep = across ? lot.h : lot.w;
    const b0 = this.int(1, Math.max(1, dep - 5)), gap = this.int(2, 3);
    [b0, b0 + gap + 1].forEach((b, k) => {
      const hole = this.int(1, 3) + (k ? Math.floor(len / 2) : 0);
      for (let a = 0; a < len; a++) {
        const c = a === hole || a === hole + 1 ? '.' : this.rnd() < 0.14 ? 'w' : '#';
        if (across) this.set(lot.x0 + a, lot.y0 + b, c); else this.set(lot.x0 + b, lot.y0 + a, c);
      }
    });
    return true;
  }

  // Pátio de contêineres: fileiras paralelas, com corredores de uma ou duas células.
  patio(lot) {
    const across = this.rnd() < 0.5, len = across ? lot.w : lot.h, dep = across ? lot.h : lot.w;
    for (let b = this.int(0, 1); b < dep; b += this.int(2, 3) + 1) {
      for (let a = this.int(0, 2); a + 4 <= len; a += 4 + this.int(1, 3)) {
        if (this.rnd() < 0.2) continue;
        for (let i = 0; i < 4; i++) if (across) this.set(lot.x0 + a + i, lot.y0 + b, 'K'); else this.set(lot.x0 + b, lot.y0 + a + i, 'K');
      }
    }
    return true;
  }

  // Muros soltos em L, com janela e passagem.
  muro(lot) {
    const r = this.shrink(lot, 6, 6, 3), flipX = this.rnd() < 0.5, flipY = this.rnd() < 0.5;
    const yy = flipY ? r.y1 : r.y0, xx = flipX ? r.x1 : r.x0;
    for (let x = r.x0; x <= r.x1; x++) this.set(x, yy, this.rnd() < 0.18 ? 'w' : '#');
    for (let y = r.y0; y <= r.y1; y++) this.set(xx, y, this.rnd() < 0.18 ? 'w' : '#');
    this.set(this.int(r.x0 + 2, r.x1 - 2), yy, 'd');
    this.set(xx, this.int(r.y0 + 2, r.y1 - 2), '.');
    return true;
  }

  colunata(lot) {
    const px = this.int(3, 4), py = this.int(3, 4);
    for (let y = lot.y0 + 1; y < lot.y1; y += py) for (let x = lot.x0 + 1; x < lot.x1; x += px) if (this.rnd() < 0.85) this.set(x, y, 'o');
    return true;
  }

  livre() { return true; }

  // ---------- cobertura ----------
  // A peça e toda a sua volta estão livres (sobre o tipo de piso indicado)?
  clear(x, y, w, h, floor = '.') {
    if (y + h - 1 >= HALF_ROWS) return false;
    if (y + h >= HALF_ROWS && x + w > 19 && x < 33) return false; // encostaria no próprio reflexo
    for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) if (this.at(i, j) !== floor) return false;
    return true;
  }

  piece(shape, x, y) {
    const w = shape[0].length, h = shape.length;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (this.base(i, j)) return false;
    if (!this.clear(x, y, w, h)) return false;
    shape.forEach((row, j) => [...row].forEach((c, i) => this.set(x + i, y + j, c)));
    return true;
  }

  // Distância (em células, com diagonais) de cada ponto livre até o obstáculo mais próximo.
  distances() {
    const d = new Int16Array(SIDE * SIDE).fill(-1), q = [];
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) if (!WALK.has(this.at(x, y))) { d[y * SIDE + x] = 0; q.push(y * SIDE + x); }
    for (let i = 0; i < q.length; i++) {
      const c = q[i], cx = c % SIDE, cy = (c / SIDE) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, y = cy + dy, n = y * SIDE + x;
        if (x < 0 || y < 0 || x > LAST || y > LAST || d[n] >= 0) continue;
        d[n] = d[c] + 1; q.push(n);
      }
    }
    return d;
  }

  // Põe peças nos pontos mais expostos até ninguém ficar longe de uma cobertura.
  addCover() {
    const banned = new Set();
    for (let n = 0; n < 260; n++) {
      const d = this.distances(), cand = [];
      let top = this.R.cover;
      for (let y = 1; y < HALF_ROWS; y++) for (let x = 1; x < LAST; x++) {
        const k = y * SIDE + x;
        if (this.at(x, y) !== '.' || this.base(x, y) || banned.has(k) || d[k] < top) continue;
        if (d[k] > top) { top = d[k]; cand.length = 0; }
        cand.push(k);
      }
      if (!cand.length) return;
      const k = this.pick(cand), shape = this.weighted(this.R.pieces);
      if (!this.piece(shape, k % SIDE, (k / SIDE) | 0) && !this.piece([shape[0][0] === 'K' ? 'X' : shape[0][0]], k % SIDE, (k / SIDE) | 0)) banned.add(k);
    }
  }

  // Um obstáculo nesta célula deixaria a volta dela ligada? (vale em rua estreita, junto da parede)
  plug(x, y) {
    if (this.at(x, y) !== '.' || this.base(x, y)) return false;
    const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([i, j]) => WALK.has(this.at(x + i, y + j)));
    let parts = 0;
    for (let i = 0; i < 8; i++) {
      if (!ring[i] || ring[(i + 7) % 8]) continue; // começo de um trecho livre
      let k = i, side = false;
      while (ring[k % 8] && k < i + 8) { if (k % 2 === 0) side = true; k++; }
      if (side) parts++;
    }
    if (parts > 1) return false;
    this.set(x, y, this.R.tall[0][0]);
    return true;
  }

  // Quebra as retas longas demais com algo que tape a visão.
  breakLines() {
    const see = (x, y) => WALK.has(this.at(x, y)) || LOW.has(this.at(x, y));
    for (let pass = 0; pass < 3; pass++) for (const across of [true, false]) {
      for (let b = 1; b < (across ? HALF_ROWS : LAST); b++) {
        let from = 0;
        for (let a = 0; a <= SIDE; a++) {
          if (a < SIDE && (across ? see(a, b) : see(b, a))) continue;
          if (a - from > this.R.sight) {
            const mid = (from + a) >> 1;
            for (let k = 0; k < 40; k++) {
              const off = (k % 20 + 1 >> 1) * (k % 2 ? 1 : -1); // do meio para as pontas; primeiro com folga, depois encostado
              const x = across ? mid + off : b, y = across ? b : mid + off;
              if (y < 1 || y >= HALF_ROWS || x < 1) continue;
              if (k < 20 ? this.piece(this.pick(this.R.tall), x, y) || this.piece([this.R.tall[0][0]], x, y) : this.plug(x, y)) break;
            }
          }
          from = a + 1;
        }
      }
    }
  }

  build() {
    const R = this.R;
    this.rect(2, 2, 8, 3, 'Z');
    if (this.rnd() < 0.5) { this.split({ x0: 1, y0: 8, x1: 11, y1: 24 }); this.split({ x0: 13, y0: 1, x1: 50, y1: 24 }); }
    else { this.split({ x0: 1, y0: 8, x1: 50, y1: 24 }); this.split({ x0: 13, y0: 1, x1: 50, y1: 6 }); }
    // os maiores lotes recebem primeiro os tipos obrigatórios; os demais são sorteados
    const lots = this.lots.sort((a, b) => b.w * b.h - a.w * a.h), left = { ...R.min };
    for (const lot of lots) {
      const need = Object.keys(left).filter((k) => left[k] > 0);
      const kind = need.length ? need[0] : this.weighted(Object.entries(R.lots));
      if (this[kind](lot)) { if (left[kind]) left[kind]--; } else this.predio(lot);
    }
    this.addCover();
    this.breakLines();
    const half = this.g.map((r) => r.join(''));
    return [...half, ...half.slice().reverse().map((r) => [...r].reverse().map((c) => (c === 'Z' ? 'A' : c)).join(''))];
  }
}

// ---------- conferência da planta ----------
function flood(rows, start, blocked) {
  const prev = new Int32Array(SIDE * SIDE).fill(-2), q = [start];
  prev[start] = -1;
  for (let i = 0; i < q.length; i++) {
    const c = q[i], x = c % SIDE, y = (c / SIDE) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = (y + dy) * SIDE + x + dx;
      if (prev[n] !== -2 || !WALK.has(rows[y + dy][x + dx]) || (blocked && blocked.has(n))) continue;
      prev[n] = c; q.push(n);
    }
  }
  return { prev, count: q.length };
}

// Maior reta (linha ou coluna) sem nada que tape a visão, em células.
export function longestLine(rows) {
  let best = 0;
  for (let a = 0; a < SIDE; a++) {
    let h = 0, v = 0;
    for (let b = 0; b < SIDE; b++) {
      h = WALK.has(rows[a][b]) || LOW.has(rows[a][b]) ? h + 1 : 0;
      v = WALK.has(rows[b][a]) || LOW.has(rows[b][a]) ? v + 1 : 0;
      best = Math.max(best, h, v);
    }
  }
  return best;
}

// Devolve o motivo da recusa, ou uma cadeia vazia quando a planta serve para jogar.
export function checkLayout(rows) {
  const cells = { A: [], Z: [] };
  let walk = 0, open = 0;
  for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
    const c = rows[y][x];
    if (cells[c]) cells[c].push(y * SIDE + x);
    if (!WALK.has(c)) continue;
    walk++;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (WALK.has(rows[y + dy][x + dx])) n++;
    if (n === 9) open++;
  }
  const a = cells.Z[0], b = cells.A[0], all = flood(rows, a);
  if (all.count !== walk) return 'área isolada';
  if (walk < SIDE * SIDE * 0.42) return 'pouco espaço livre';
  if (longestLine(rows) > 26) return 'reta longa demais';
  if (open < 60) return 'poucos pontos de entrada';
  // dois caminhos: sem o miolo do mais curto ainda se chega à outra base
  const path = [];
  for (let c = b; c !== -1; c = all.prev[c]) path.push(c);
  const cut = new Set();
  for (const c of path.slice(Math.floor(path.length * 0.25), Math.ceil(path.length * 0.75))) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) cut.add(c + dy * SIDE + dx);
  if (flood(rows, a, cut).prev[b] === -2) return 'caminho único';
  // uma base não enxerga a outra
  for (const s of cells.Z) for (const t of cells.A) {
    const x0 = s % SIDE, y0 = (s / SIDE) | 0, x1 = t % SIDE, y1 = (t / SIDE) | 0;
    let seen = true;
    for (let k = 1; k < 200 && seen; k++) { const c = rows[Math.round(y0 + ((y1 - y0) * k) / 200)][Math.round(x0 + ((x1 - x0) * k) / 200)]; seen = WALK.has(c) || LOW.has(c); }
    if (seen) return 'bases à vista';
  }
  return '';
}

// Planta para a semente: { rows, buildings, tries }. As tentativas recusadas derivam da mesma
// semente, então o resultado continua igual em todos os aparelhos. null = nenhuma serviu.
export function generate(seed, theme) {
  const rules = RULES[theme === 'night' ? 'city' : theme];
  if (!rules) return null;
  for (let tries = 1; tries <= 60; tries++) {
    const p = new Plan(Math.imul(seed, 7919) + Math.imul(tries, 104729), rules), rows = p.build();
    if (checkLayout(rows)) continue;
    const twin = p.buildings.map((b) => ({ x0: LAST - b.x1, y0: LAST - b.y1, x1: LAST - b.x0, y1: LAST - b.y0, kind: b.kind }));
    return { rows, buildings: [...p.buildings, ...twin], tries };
  }
  return null;
}
