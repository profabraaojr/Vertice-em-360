// Mapas do jogo: layout em grade, temas visuais, geometria, colisores, navegação e radar.
import * as THREE from 'three';
import * as TX from './textures.js';
import { mulberry32 } from './utils.js';
import { Malha } from './malha.js';
import { loadScenery } from './cenario.js';
import { generate, cleanSeed } from './gerador.js';
import { montaChuva } from './chuva.js';
import { SOMBRA, soltaSombra } from './desempenho.js';
import { montaNevoa } from './nevoa.js';
import { roofRise } from './arquitetura.js';
import { setWorldEnvironment } from './materiais.js';
import { buildSky } from './ceu.js';
import { softness } from './luz.js';
import { montaLuzes, mapaDeLuz } from './luzes.js';

export const CELL = 2;
// Lado do mapa carregado, em células. Os mapas de combate têm 52 (104 m); o Centro de Treinamento, 36.
export let N = 36;
export let HALF = (N * CELL) / 2;
export let PAD = 0; // células acrescentadas em volta do miolo de 36 (as missões usam as coordenadas do miolo)
export const WALL_H = 5;

/*
 * Legenda (cada caractere = 2 x 2 m):
 *  #  parede      w  janela (vão entre 1,0 e 2,3 m)   d  porta (verga a 3 m)
 *  x  obstáculo baixo (1 m, dá para pular)   X  obstáculo alto (2,3 m)
 *  K  bloco grande (contêiner, rocha, plataforma)   b  barris / urnas
 *  T  árvore   o  coluna   v  moita (não bloqueia a passagem)
 *  ,  piso interno coberto   .  piso externo
 *  Z  base Sentinela (B)      A  base Vanguarda (A, gerada pelo espelhamento)
 * Só a metade de cima é desenhada: a de baixo é seu espelho pontual, o que equilibra as bases.
 */
const TOP_URBAN = [
  '####################################',
  '#..........#..........#,,,,,,,,,,,,#',
  '#.ZZZZZZZ..#....xx....#,,,,,,,,,,,,#',
  '#.ZZZZZZZ..d....xx....d,,,x,,,,X,,,#',
  '#..........d..........#,,,,,,,,,,,,#',
  '#...xx.....#..........w,,,,,,,,,,,,#',
  '#...xx.....#....X.....w,,,,,,,,,,,,#',
  '#..........#..........#,,,,,X,,,,,,#',
  '######dd####....b.....####ww##dd####',
  '#,,,,,,,,,#................x.......#',
  '#,,,,,,,,,d.......KKKK.............#',
  '#,,X,,,,,,d.......KKKK......xx.....#',
  '#,,X,,,x,,#.................xx.....#',
  '#,,,,,,x,,#####.......X............#',
  '#,,,,,,,,,w........................#',
  '#,,xx,,,,,w.....x..KKKK.....b......#',
  '#,,xx,,,,,d........................#',
  '####dd#####.........X.......XX.....#',
];

const TOP_JUNGLE = [
  '####################################',
  '#....T.....T......v.....T......T...#',
  '#.ZZZZZZZ....v..........xx....v....#',
  '#.ZZZZZZZ..T.....T...........T.....#',
  '#.......v.......xx....T.....###d####',
  '#..T.........v.............T#,,,,,##',
  '#......xx.........T.........w,,x,,##',
  '#.T..........T.......v......d,,,,,##',
  '#.....v...........XX........#,,,,,##',
  '#..........T................###w####',
  '#...T.........KKK......T...........#',
  '#.......xx....KKK...v.......T...xx.#',
  '####d###..........T................#',
  '#,,,,,,#.....T.........xx.....T....#',
  '#,,x,,,w...v.......T.........v.....#',
  '#,,,,,,d......b........T.....XX....#',
  '#,,,,,,#..T.........v..............#',
  '####d###.........x......T......v...#',
];

const TOP_RUINS = [
  '####################################',
  '#............#.....o....o.....#....#',
  '#.ZZZZZZZ....d................x....#',
  '#.ZZZZZZZ....#.....o....o..........#',
  '#............#...............xx....#',
  '#....xx......d.....o....o..........#',
  '#............#..............####d###',
  '######dd#####.....X.........#,,,,,,#',
  '#...........o...............w,,o,,,#',
  '#..x........o......KKKK.....d,,,,,,#',
  '#...........o......KKKK.....#,,o,,,#',
  '#....o......................########',
  '#...........o....x.................#',
  '#..XX.......#####.......o.....o....#',
  '#...........w...................b..#',
  '#....o......w....x..KKKK..o.....o..#',
  '#...........d......................#',
  '#####dd#####.........X.......XX....#',
];

// Centro de Treinamento: galpão de tiro (com a raia que sai pelo norte do mapa) e dojô ao sul.
// Desenho completo das 36 linhas (sem espelhamento).
const TOP_RANGE = [
  '############............############',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#............#..........#',
  '#..........#,,,,,,,,,,,,#..........#',
  '#..........#,,,,,,,,,,,,#..........#',
  '#..........#,,,,,,,,,,,,#..........#',
  '#..........#,,,,,,,,,,,,#..........#',
  '#..........######dd######..........#',
  '#..................................#',
  '#...............AAAA...............#',
  '#..................................#',
  '#..................................#',
  '#...############dd##############...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...w,,,,,,,,,,,,,,,,,,,,,,,,,,w...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...w,,,,,,,,,,,,,,,,,,,,,,,,,,w...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...#,,,,,,,,,,,,,,,,,,,,,,,,,,#...#',
  '#...############################...#',
  '#..................................#',
  '#...............ZZZZ...............#',
  '#..................................#',
  '####################################',
];

function mirrorRow(r) {
  return r.split('').reverse().map((ch) => (ch === 'Z' ? 'A' : ch === 'A' ? 'Z' : ch)).join('');
}
/*
 * Área externa dos mapas de combate: um anel de 8 células em volta do miolo de 36 x 36.
 * north = 7 linhas (sem as bordas); west/east = faixas laterais; gate* = passagens abertas no muro
 * antigo. As bases passam para os cantos do anel. A metade de baixo continua sendo o espelho.
 */
const RINGS = {
  urban: {
    north: ['................#,,,,,,,,,,,,#....................', '.ZZZZZZZ........#,,x,,,,,,,,,#.....KKKK...........', '.ZZZZZZZ........d,,x,,,X,,,,,d.....KKKK.....xx....',
      '...........xx...#,,,,,,,,,,,,#..............xx....', '................#####dd##ww###....................', '....b................................x......b.....', '..............x..........X........................'],
    west: ['#.......', '#.......', '#..K....', '#..K....', '#..K....', '#..K....', '#.......', '#......x', '#.xx....', '####d##.', '#,,,,,#.', '#,,,x,d.', '#,,,,,#.', '#,,,,,w.', '####d##.', '#.......', '#....b..', '#.......'],
    east: ['.......#', '..x....#', '..x....#', '.......#', '....b..#', '.......#', '..KKKK.#', '.......#', '.......#', 'x......#', '.....X.#', '.......#', '.......#', '...xx..#', '.......#', '..X....#', '.......#', '.......#'],
    gateN: '#####...########..###########dd#####', gateW: '####..########d###', gateE: '###d#######...####',
  },
  jungle: {
    north: ['....T.....v....T.......T......v.....T.......T.....', '.ZZZZZZZ..T........xx......T...........v.......T..', '.ZZZZZZZ......v.........T.......KKK..........v....',
      '...........T....v...............KKK....T..........', '..v..T.........T......v...T..............xx..T....', '........xx.........T...........T....v.........v...', '...T.........v..........X...........T.............'],
    west: ['#..T....', '#......v', '#.xx....', '#.....T.', '#..v....', '#.......', '#....T..', '#.T.....', '#....v..', '#..XX...', '#.......', '#.....T.', '#.v.....', '#...xx..', '#T......', '#.......', '#..v..T.', '#.......'],
    east: ['....T..#', '.v.....#', '....xx.#', '.T.....#', '......v#', '..T....#', '.......#', '.v..T..#', '...XX..#', '.......#', '.T.....#', '....v..#', '..b....#', '.....T.#', '.v.....#', '...xx..#', '.T....v#', '.......#'],
    gateN: '##....###....####....v...##..T..####', gateW: '#...##..T...##d###', gateE: '#..#######..v##...',
  },
  ruins: {
    north: ['..............o......o......o......o..............', '.ZZZZZZZ.............................#####d###....', '.ZZZZZZZ.........xx..................#,,,,,,,#....',
      '..............o......o......o......o.d,,,x,,,d....', '.....x...............................#,,,,,,,#....', '............KKKK.....................##w###d##....', '.......b.........X........x.......................'],
    west: ['#.......', '#..o....', '#.......', '#.......', '#..o....', '#.......', '#....x..', '#..o....', '#.......', '#.XX....', '#.......', '#..o....', '#......b', '#.......', '#..o....', '#.......', '#....xx.', '#..o....'],
    east: ['.......#', '....o..#', '.x.....#', '.......#', '....o..#', '.......#', '..KKKK.#', '.......#', '.......#', '....o..#', '.......#', '..X....#', '.......#', '....o..#', '.b.....#', '.......#', '....o..#', '.......#'],
    gateN: '####....######...####...#######..###', gateW: '#..###.###..##..##', gateE: '##..####d###..##..',
  },
};
function makeLayout(def) {
  const ring = RINGS[def.ring];
  if (!ring) return def.top.slice();
  const half = ['#'.repeat(52), ...ring.north.map((r) => `#${r}#`)];
  def.top.forEach((row, y) => {
    const core = row.replace(/[AZ]/g, '.').split('');
    if (y === 0) for (let x = 0; x < 36; x++) core[x] = ring.gateN[x];
    if (y > 0) { core[0] = ring.gateW[y]; core[35] = ring.gateE[y]; }
    half.push(ring.west[y] + core.join('') + ring.east[y]);
  });
  return [...half, ...half.slice().reverse().map(mirrorRow)];
}

export const MAPS = {
  ferrugem: { id: 'ferrugem', name: 'Distrito Ferrugem', tag: 'Dia', theme: 'city', top: TOP_URBAN, ring: 'urban', desc: 'Complexo industrial ao sol: depósitos, escritórios e um pátio de contêineres.' },
  noite: { id: 'noite', name: 'Ferrugem à Noite', tag: 'Noturno', theme: 'night', top: TOP_URBAN, ring: 'urban', desc: 'O distrito industrial sob chuva, com as luzes no asfalto molhado. Nas sombras, os óculos de visão noturna (tecla X) fazem diferença.' },
  selva: { id: 'selva', name: 'Selva Esmeralda', tag: 'Amanhecer', theme: 'jungle', top: TOP_JUNGLE, ring: 'jungle', desc: 'Amanhecer na mata: neblina rasteira cortada pelo sol, clareiras, moitas que escondem, rochas e cabanas de bambu.' },
  estande: { id: 'estande', name: 'Centro de Treinamento', tag: 'Treino', theme: 'range', top: TOP_RANGE, training: true, desc: 'Estande de tiro de longa distância e dojô de cortes em bambu.' },
  ruinas: { id: 'ruinas', name: 'Ruínas de Aruanã', tag: 'Construção antiga', theme: 'ruins', top: TOP_RUINS, ring: 'ruins', desc: 'Templo de pedra ao entardecer: colunatas, câmaras e muros em ruínas.' },
};
export const MAP_IDS = ['ferrugem', 'noite', 'selva', 'ruinas'];

// layout do mapa carregado no momento (consultado por charAt)
export let LAYOUT = makeLayout(MAPS.ferrugem);
export const layoutOf = (id) => makeLayout(MAPS[id] || MAPS.ferrugem);

const x0of = (c) => c * CELL - HALF;
const WALKABLE = new Set(['.', ',', 'd', 'A', 'Z', 'v']);

export const cellToWorld = (c) => c * CELL - HALF + CELL / 2;
export const worldToCell = (v) => Math.floor((v + HALF) / CELL);

export function charAt(cx, cy) {
  if (cx < 0 || cy < 0 || cx >= N || cy >= N) return '#';
  return LAYOUT[cy][cx];
}

// ---------- construtor de geometria com UV em escala de mundo ----------
class GeoBuilder {
  constructor() {
    this.pos = [];
    this.norm = [];
    this.uv = [];
    this.idx = [];
  }

  quad(p, n, uvs) {
    const base = this.pos.length / 3;
    // garante sentido anti-horário visto de fora
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
    const bx = p[2][0] - p[0][0], by = p[2][1] - p[0][1], bz = p[2][2] - p[0][2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    for (let i = 0; i < 4; i++) {
      this.pos.push(p[i][0], p[i][1], p[i][2]);
      this.norm.push(n[0], n[1], n[2]);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
    if (flip) this.idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
    else this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /*
   * opts.uv: 'world' (escala su/sv em metros) ou 'face' (0..1 por face)
   * opts.skip: faces omitidas, ex.: { ny: true }
   */
  box(x0, y0, z0, x1, y1, z1, opts = {}) {
    const su = opts.su || 0.5;
    const sv = opts.sv || 0.5;
    const face = opts.uv === 'face';
    const skip = opts.skip || {};
    const u = (a, b) => (face ? [a, b] : null);
    // +X
    if (!skip.px) this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0],
      face ? [u(0, 0), u(1, 0), u(1, 1), u(0, 1)] : [[-z1 * su, y0 * sv], [-z0 * su, y0 * sv], [-z0 * su, y1 * sv], [-z1 * su, y1 * sv]]);
    if (!skip.nx) this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0],
      face ? [u(0, 0), u(1, 0), u(1, 1), u(0, 1)] : [[z0 * su, y0 * sv], [z1 * su, y0 * sv], [z1 * su, y1 * sv], [z0 * su, y1 * sv]]);
    if (!skip.pz) this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1],
      face ? [u(0, 0), u(1, 0), u(1, 1), u(0, 1)] : [[x0 * su, y0 * sv], [x1 * su, y0 * sv], [x1 * su, y1 * sv], [x0 * su, y1 * sv]]);
    if (!skip.nz) this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1],
      face ? [u(0, 0), u(1, 0), u(1, 1), u(0, 1)] : [[-x1 * su, y0 * sv], [-x0 * su, y0 * sv], [-x0 * su, y1 * sv], [-x1 * su, y1 * sv]]);
    const st = opts.st || su;
    if (!skip.py) this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0],
      face ? [u(0, 0), u(1, 0), u(1, 1), u(0, 1)] : [[x0 * st, z1 * st], [x1 * st, z1 * st], [x1 * st, z0 * st], [x0 * st, z0 * st]]);
    if (!skip.ny) this.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0],
      face ? [u(0, 0), u(1, 0), u(1, 1), u(0, 1)] : [[x0 * st, z0 * st], [x1 * st, z0 * st], [x1 * st, z1 * st], [x0 * st, z1 * st]]);
  }

  plane(x0, z0, x1, z1, y, s) {
    this.quad([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0],
      [[x0 * s, z1 * s], [x1 * s, z1 * s], [x1 * s, z0 * s], [x0 * s, z0 * s]]);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }

  get empty() { return this.idx.length === 0; }
}

// Junção gulosa de células iguais em retângulos (menos caixas, menos draw calls).
function greedyRects(pred) {
  const used = Array.from({ length: N }, () => new Array(N).fill(false));
  const rects = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (used[y][x] || !pred(x, y)) continue;
      let w = 1;
      while (x + w < N && !used[y][x + w] && pred(x + w, y)) w++;
      let h = 1;
      outer: while (y + h < N) {
        for (let k = 0; k < w; k++) if (used[y + h][x + k] || !pred(x + k, y + h)) break outer;
        h++;
      }
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) used[yy][xx] = true;
      rects.push({ x, y, w, h });
    }
  }
  return rects;
}

function nearInterior(x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (charAt(x + dx, y + dy) === ',') return true;
  return false;
}

function signTexture(text, sub) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(0,0,0,0)';
  ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = 'rgba(235,230,215,0.82)';
  ctx.font = 'bold 92px "Chakra Petch", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, 256, 100);
  if (sub) {
    ctx.font = 'bold 30px "Chakra Petch", sans-serif';
    ctx.fillStyle = 'rgba(217,165,20,0.9)';
    ctx.fillText(sub, 256, 145);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function floorLetter(letter, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.strokeStyle = color;
  ctx.lineWidth = 14;
  ctx.globalAlpha = 0.75;
  ctx.beginPath(); ctx.arc(128, 128, 110, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = color;
  ctx.font = 'bold 170px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 128, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Trechos de parede com duas células seguidas e espaço livre à frente (usados pela foto do
// professor, js/ordnance.js).
export function wallSpots(avoid = []) {
  const open = (x, y) => { const ch = charAt(x, y); return ch === '.' || ch === ',' || ch === 'A' || ch === 'Z'; };
  const spots = [];
  // [dx, dy] da frente; [ax, ay] do vizinho ao longo da parede
  const dirs = [[0, 1, 1, 0], [0, -1, 1, 0], [1, 0, 0, 1], [-1, 0, 0, 1]];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    for (const [dx, dy, ax, ay] of dirs) {
      if (charAt(x, y) !== '#' || charAt(x + ax, y + ay) !== '#') continue;
      let ok = true;
      for (const [cx, cy] of [[x, y], [x + ax, y + ay]]) {
        for (let d = 1; d <= 3; d++) if (!open(cx + dx * d, cy + dy * d)) ok = false;
      }
      if (!ok) continue;
      // centro da face entre as duas células
      const fx = dx ? (dx > 0 ? (x + 1) * CELL - HALF : x * CELL - HALF) : (x + 1) * CELL - HALF;
      const fz = dy ? (dy > 0 ? (y + 1) * CELL - HALF : y * CELL - HALF) : (y + 1) * CELL - HALF;
      if (avoid.some((a) => Math.hypot(a.x - fx, a.z - fz) < 4)) continue;
      spots.push({ x: fx, z: fz, nx: dx, nz: dy });
    }
  }
  return spots;
}

// ---------- adereços dos mapas gerados: a posição sai da planta ----------
// Placas nas fachadas: duas células seguidas de parede ou janela, com rua livre à frente.
function planSigns(buildings) {
  const out = [], solid = (x, y) => charAt(x, y) === '#' || charAt(x, y) === 'w';
  for (const b of buildings) {
    const spots = [];
    const add = (x, y, ax, ay, dx, dy) => {
      for (const k of [0, 1]) if (!solid(x + ax * k, y + ay * k) || charAt(x + ax * k + dx, y + ay * k + dy) !== '.') return;
      const px = dx ? (dx > 0 ? x + 1 : x) : x + 1, py = dy ? (dy > 0 ? y + 1 : y) : y + 1;
      const mid = Math.abs(x + ax / 2 - (b.x0 + b.x1) / 2) + Math.abs(y + ay / 2 - (b.y0 + b.y1) / 2);
      spots.push({ x: x0of(px) + dx * 0.03, z: x0of(py) + dy * 0.03, ry: Math.atan2(dx, dy), mid });
    };
    for (let x = b.x0; x < b.x1; x++) { add(x, b.y0, 1, 0, 0, -1); add(x, b.y1, 1, 0, 0, 1); }
    for (let y = b.y0; y < b.y1; y++) { add(b.x0, y, 0, 1, -1, 0); add(b.x1, y, 0, 1, 1, 0); }
    if (!spots.length) continue;
    spots.sort((p, q) => p.mid - q.mid);
    out.push({ text: b.kind === 'salas' ? 'ESCRITÓRIO' : 'DEPÓSITO', sub: b.y0 + b.y1 < N ? 'BLOCO NORTE' : 'BLOCO SUL', ...spots[0] });
  }
  return out;
}
// Maior trecho livre junto ao muro norte (canos).
function northRun() {
  let best = { a: 1, n: 0 }, a = 1;
  for (let x = 1; x < N; x++) {
    if (x < N - 1 && '.x'.includes(charAt(x, 1))) continue;
    if (x - a > best.n) best = { a, n: x - a };
    a = x + 1;
  }
  const n = Math.min(12, best.n);
  return { x: x0of(best.a) + best.n * CELL / 2, z: HALF - CELL, len: Math.max(2, n * CELL - 1) };
}
// Dois postes de luz no pátio central, encostados numa parede.
function yardPosts() {
  let best = null, bd = 1e9;
  for (let y = 10; y < N / 2; y++) for (let x = 10; x < N - 10; x++) {
    if (charAt(x, y) !== '.') continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const d = Math.hypot(x - 25, y - 19);
      if (charAt(x + dx, y + dy) === '#' && d < bd) { bd = d; best = [cellToWorld(x) + dx * 0.85, cellToWorld(y) + dy * 0.85]; }
    }
  }
  return best ? [best, [-best[0], -best[1]]] : [];
}

// ---------- temas ----------
const std = (o) => new THREE.MeshStandardMaterial(o);
const metalSet = (colors) => colors.map((c) => std({ color: new THREE.Color(c), roughness: 0.6, metalness: 0.2 }));

const THEMES = {
  city: () => ({
    wallOuter: std({ color: 0xa59c8c, roughness: 0.92 }),
    wallInner: std({ color: 0x8a4e38, roughness: 0.95 }),
    ground: std({ color: 0x857d6e, roughness: 1 }),
    floor: std({ color: 0x8c8a82, roughness: 0.75 }),
    roof: std({ color: 0x7d827f, roughness: 0.9 }),
    crate: std({ color: 0x8a6c48, roughness: 0.85 }),
    crate2: std({ color: 0x8a6c48, roughness: 0.85 }),
    blocks: metalSet(['#8a3a2e', '#2f6e6a', '#5e6b34', '#2e4a7a']),
    blockMat: 'metal', crateMat: 'wood', barrelMat: 'plastic',
    barrels: [0x2b62b8, 0x2b62b8],
    fog: [0xcfc8ba, 80, 290], sunDir: [0.55, 0.78, 0.32], sun: [0xffe7c4, 3.1], sunGlow: [1, 0.85, 0.6],
    hemi: [0xd6e8fc, 0x9a8468, 2.3], lamp: [0xffd9a0, 22, 6], lampGlow: 0xffe2a8,
    nevoa: { alcance: 34, po: 0.06, corAr: 0xcfc8ba, corSol: 0xffe7c4, corPo: 0x6e665c, corPoSol: 0xffdca0, corLamp: 0xffe0b0, cone: 1 },
    decor: 'city', stripes: true, exposure: 1, vmLight: 1, botView: 1, night: false,
    radar: { floor: '#24231f', inner: '#34332f' },
  }),
  range: () => ({
    ...THEMES.city(),
    fog: [0xd2c6ae, 170, 470], decor: 'range', stripes: false, botView: 1, nevoa: null,
  }),
  night: () => ({
    ...THEMES.city(),
    fog: [0x0a0e18, 30, 190], sunDir: [-0.45, 0.72, -0.5], sun: [0xa4bbe8, 1.7], sunGlow: [0.45, 0.55, 0.8],
    hemi: [0x5a72a8, 0x3a4052, 1.35], lamp: [0xffc27a, 34, 4], lampGlow: 0xffd08a,
    nevoa: { alcance: 34, po: 0.05, corAr: 0x0a0e18, corSol: 0x5a6b90, corPo: 0x1a1a20, corPoSol: 0x3c4c74, corLamp: 0xffb870, lamp: 0.9, cone: 1 },
    decor: 'night', chuva: true, exposure: 1, vmLight: 0.48, botView: 0.55, night: true,
    olhos: 2.1, contorno: [0x86a4e0, 0.34], // quanto o mapa ganhou de luz (óculos, miras e cenas descontam) e luz de contorno dos corpos
    radar: { floor: '#15161a', inner: '#22232a' },
  }),
  jungle: () => ({
    wallOuter: std({ color: 0x7a7a6a, roughness: 0.95 }),
    wallInner: std({ color: 0x9a8450, roughness: 0.85 }),
    ground: std({ color: 0x46482a, roughness: 1 }),
    floor: std({ color: 0x75593a, roughness: 0.8 }),
    roof: std({ color: 0x8c7548, roughness: 1 }),
    crate: std({ color: 0x8a867a, roughness: 0.95 }),
    crate2: std({ color: 0x8a867a, roughness: 0.95 }),
    blocks: [std({ color: 0x7a7a6a, roughness: 0.95 }), std({ color: 0x7a7a6a, roughness: 0.95 })],
    blockMat: 'concrete', crateMat: 'concrete', barrelMat: 'wood',
    barrels: [0x6a5230, 0x4a5a34],
    // amanhecer: sol baixo entre as árvores e neblina rasteira
    fog: [0xd8c8a4, 38, 175], sunDir: [0.62, 0.44, 0.5], sun: [0xffcf8a, 3.4], sunGlow: [1, 0.74, 0.48],
    hemi: [0xdcecea, 0x66704a, 2.35],
    nevoa: { alcance: 60, ar: 0.028, chao: 0.022, altura: 1.3, foco: 0.45, media: 0.45, po: 0.07, corAr: 0x7d9088, corSol: 0xffd6a6, corPo: 0x5a4e38, corPoSol: 0xf0b868, corLamp: 0xffa850 }, lamp: [0xffb060, 34, 4], lampGlow: 0xffb866,
    decor: 'jungle', stripes: false, exposure: 1, vmLight: 0.9, botView: 0.85, night: false,
    radar: { floor: '#1d2a18', inner: '#3a3222' },
  }),
  ruins: () => ({
    wallOuter: std({ color: 0x7a7a6a, roughness: 0.95 }),
    wallInner: std({ color: 0x7a7a6a, roughness: 0.95 }),
    ground: std({ color: 0x857d6e, roughness: 1 }),
    floor: std({ color: 0xa38b62, roughness: 0.85 }),
    roof: std({ color: 0xa38b62, roughness: 0.95 }),
    crate: std({ color: 0x8a867a, roughness: 0.95 }),
    crate2: std({ color: 0x8a867a, roughness: 0.95 }),
    blocks: [std({ color: 0x7a7a6a, roughness: 0.95 }), std({ color: 0x7a7a6a, roughness: 0.95 })],
    blockMat: 'concrete', crateMat: 'concrete', barrelMat: 'concrete', // urnas de barro param o projétil
    barrels: [0xa8643a, 0x8a4e2c],
    fog: [0xe4b88a, 75, 280], sunDir: [0.78, 0.4, 0.36], sun: [0xffc48a, 3.0], sunGlow: [1, 0.7, 0.4],
    hemi: [0xf6dcd0, 0xa8845c, 2.0], lamp: [0xff9a40, 18, 4], lampGlow: 0xff8a30,
    nevoa: { alcance: 34, po: 0.045, corAr: 0xe4b88a, corSol: 0xffd09a, corPo: 0x6a4c36, corPoSol: 0xffb874, corLamp: 0xff8a34, lamp: 0.8 },
    decor: 'ruins', stripes: false, exposure: 1, vmLight: 1, botView: 1, night: false,
    radar: { floor: '#2a2418', inner: '#3c3424' },
  }),
};

// ---------- montagem do mapa ----------
// Raia do estande: continua a partir da abertura norte do mapa (colunas 12 a 23) até 220 m da
// linha de tiro, com muros laterais, placas de distância e uma barreira de terra no fundo.
export const RANGE = { fireZ: -17, laneX0: -12, laneX1: 12, endZ: -246, distances: [25, 50, 100, 150, 200] };
function buildRangeLane(root, addCollider, T, std) {
  const { laneX0, laneX1, endZ, fireZ } = RANGE;
  const z0 = -HALF;
  const wallMat = std({ map: TX.concreteWall('#b3a58c', 41), roughness: 0.95 });
  const wg = new GeoBuilder();
  for (const [x0, x1] of [[laneX0 - 2, laneX0], [laneX1, laneX1 + 2]]) {
    wg.box(x0, 0, endZ, x1, 3.2, z0, { su: 1 / 4, sv: 1 / 3.2, st: 1 / 4, skip: { ny: true } });
    addCollider(x0, 0, endZ, x1, 3.2, z0, 'concrete');
  }
  root.add(new THREE.Mesh(wg.build(), wallMat));
  // mesas de tiro na linha de disparo (baixas, com vãos entre elas)
  const benchMat = std({ map: TX.crateWood(45, [150, 120, 85]), roughness: 0.8 });
  const bg = new GeoBuilder();
  for (const cx of [-8, 0, 8]) {
    const x0 = cx - 2.4, x1 = cx + 2.4, zA = fireZ - 1.75, zB = fireZ - 1.05;
    bg.box(x0, 0.78, zA, x1, 0.86, zB, { su: 1 / 2, sv: 1 / 2 });
    for (const lx of [x0 + 0.1, x1 - 0.2]) bg.box(lx, 0, zA + 0.05, lx + 0.1, 0.78, zB - 0.05, { su: 1, sv: 1 });
    addCollider(x0, 0, zA, x1, 0.86, zB, 'wood');
  }
  root.add(new THREE.Mesh(bg.build(), benchMat));

  // piso de cascalho da raia e faixas a cada 25 m
  const gravel = new THREE.Mesh(new THREE.PlaneGeometry(laneX1 - laneX0, z0 - endZ), std({ map: TX.groundSand(43), color: 0xb9ab92, roughness: 1 }));
  gravel.material.map.repeat.set((laneX1 - laneX0) / 4, (z0 - endZ) / 4);
  gravel.rotation.x = -Math.PI / 2;
  gravel.position.set(0, 0.01, (z0 + endZ) / 2);
  gravel.receiveShadow = true;
  root.add(gravel);
  const lineMat = std({ color: 0xe8e2d0, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 });
  for (let d = 25; d <= 200; d += 25) {
    const l = new THREE.Mesh(new THREE.PlaneGeometry(laneX1 - laneX0, 0.12), lineMat);
    l.rotation.x = -Math.PI / 2;
    l.position.set(0, 0.02, fireZ - d);
    root.add(l);
  }
  // barreira de terra (para-balas) no fundo
  const berm = new THREE.Mesh(new THREE.BoxGeometry(laneX1 - laneX0 + 8, 9, 6), std({ map: TX.groundSand(44), color: 0x9a8566, roughness: 1 }));
  berm.position.set(0, 4.5, endZ - 1);
  berm.receiveShadow = true;
  berm.userData.rangeBack = true; // a pista extrema esconde a barreira e os morros
  root.add(berm);
  addCollider(laneX0 - 4, 0, endZ - 4, laneX1 + 4, 9, endZ + 2, 'concrete');
  // placas de distância nos dois muros
  for (const d of RANGE.distances) {
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1), std({ map: signTexture(`${d} m`, ''), transparent: true, roughness: 0.9, depthWrite: false }));
      m.position.set(side < 0 ? laneX0 + 0.02 : laneX1 - 0.02, 2.4, fireZ - d + 1.6);
      m.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
      root.add(m);
    }
  }
  // as birutas da raia são criadas pela partida (js/wind.js), ligadas ao vento da física
  // morros ao longe
  const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0x8c9a6a, roughness: 1, flatShading: true }));
  for (const [x, z, sx, sy] of [[-90, -300, 90, 28], [70, -330, 120, 36], [0, -380, 160, 46], [-160, -150, 70, 22], [160, -200, 80, 26]]) {
    const h = hill.clone();
    h.scale.set(sx, sy, sx * 0.6);
    h.position.set(x, 0, z);
    h.userData.rangeBack = true;
    root.add(h);
  }
}

export function buildMap(scene, renderer, mapId = 'ferrugem', low = false, seed = 0) {
  const def = MAPS[mapId] || MAPS.ferrugem;
  // com semente a planta é gerada; sem ela vale o desenho fixo, de que as missões dependem
  const plan = def.ring && cleanSeed(seed) ? generate(seed, def.theme) : null;
  if (!plan) seed = 0;
  LAYOUT = plan ? plan.rows : makeLayout(def);
  N = LAYOUT.length;
  HALF = (N * CELL) / 2;
  PAD = (N - 36) / 2;
  TX.setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  const T = THEMES[def.theme]();
  setWorldEnvironment(renderer, def.theme, T);
  const rng = mulberry32(seed || 77);
  const boxes = []; // colisores {min,max,mat}
  const addCollider = (x0, y0, z0, x1, y1, z1, mat) => boxes.push({ min: [x0, y0, z0], max: [x1, y1, z1], mat });
  const root = new THREE.Group();
  root.name = `map-${def.id}`;
  const prov = new THREE.Group(); // volumes lisos, mostrados só enquanto o cenário do Blender carrega
  root.add(prov);
  const spec = { crates: [], stacks: [], blocks: [], barrels: null, trees: null, bushes: null, columns: null, tufts: [], plan };

  const metal = std({ map: TX.metalPlate(18), roughness: 0.55, metalness: 0.6 });
  const geo = { outer: new GeoBuilder(), inner: new GeoBuilder(), floor: new GeoBuilder(), crate: new GeoBuilder(), crate2: new GeoBuilder(), roof: new GeoBuilder(), metal: new GeoBuilder() };
  const blockGeo = T.blocks.map(() => new GeoBuilder());
  const wallUV = { su: 1 / 4, sv: 1 / WALL_H, st: 1 / 4 };
  const X0 = (cx) => cx * CELL - HALF;
  const Z0 = (cy) => cy * CELL - HALF;

  // paredes, janelas e portas (material conforme a vizinhança de áreas cobertas)
  for (const [ch, kind] of [['#', 'wall'], ['w', 'window'], ['d', 'door']]) {
    for (const which of ['outer', 'inner']) {
      const wantInner = which === 'inner';
      const rects = greedyRects((x, y) => charAt(x, y) === ch && nearInterior(x, y) === wantInner);
      for (const r of rects) {
        const x0 = X0(r.x), z0 = Z0(r.y), x1 = X0(r.x + r.w), z1 = Z0(r.y + r.h);
        const g = geo[which];
        if (kind === 'wall') {
          g.box(x0, 0, z0, x1, WALL_H, z1, { ...wallUV, skip: { ny: true } });
          addCollider(x0, 0, z0, x1, WALL_H, z1, 'concrete');
        } else if (kind === 'window') {
          g.box(x0, 0, z0, x1, 1.0, z1, { ...wallUV, skip: { ny: true } });
          g.box(x0, 2.3, z0, x1, WALL_H, z1, { ...wallUV });
          addCollider(x0, 0, z0, x1, 1.0, z1, 'concrete');
          addCollider(x0, 2.3, z0, x1, WALL_H, z1, 'concrete');
          if (T.decor === 'city' || T.decor === 'night') geo.metal.box(x0 - 0.04, 0.96, z0 - 0.04, x1 + 0.04, 1.04, z1 + 0.04, { su: 0.5, sv: 0.5 });
        } else {
          g.box(x0, 3.0, z0, x1, WALL_H, z1, { ...wallUV });
          addCollider(x0, 3.0, z0, x1, WALL_H, z1, 'concrete');
        }
      }
    }
  }

  // blocos grandes (contêineres, rochas, plataformas)
  greedyRects((x, y) => charAt(x, y) === 'K').forEach((r, i) => {
    const x0 = X0(r.x) + 0.1, z0 = Z0(r.y) + 0.1, x1 = X0(r.x + r.w) - 0.1, z1 = Z0(r.y + r.h) - 0.1;
    const k = i % blockGeo.length;
    spec.blocks.push({ x0, z0, x1, z1, w: r.w, h: r.h, i });
    blockGeo[k].box(x0, 0, z0, x1, 2.6, z1, { su: 1 / 3, sv: 1 / 2.6, st: 1 / 3, skip: { ny: true } });
    addCollider(x0, 0, z0, x1, 2.6, z1, T.blockMat);
  });

  // piso interno, cobertura e pontos de luz
  // nos mapas gerados a cobertura também passa por cima da mobília
  const indoor = plan && plan.buildings.some.bind(plan.buildings);
  const interiorRects = greedyRects((x, y) => charAt(x, y) === ',' || (indoor && !'#wd'.includes(charAt(x, y)) && indoor((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)));
  // tudo o que fica sob telhado: nas plantas fixas a mobília interna tem telhado desenhado, mas sem colisor
  const sobTeto = new Set(), fila = [];
  for (const r of interiorRects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { sobTeto.add(y * N + x); fila.push([x, y]); }
  while (fila.length) {
    const [x, y] = fila.pop();
    for (const [i, j] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) if (!'#wd.,AZ'.includes(charAt(i, j)) && !sobTeto.has(j * N + i)) { sobTeto.add(j * N + i); fila.push([i, j]); }
  }
  const tetos = greedyRects((x, y) => sobTeto.has(y * N + x)).map((r) => [X0(r.x), Z0(r.y), X0(r.x + r.w), Z0(r.y + r.h)]);
  const lampSpots = [];
  for (const r of interiorRects) {
    const x0 = X0(r.x), z0 = Z0(r.y), x1 = X0(r.x + r.w), z1 = Z0(r.y + r.h);
    geo.floor.plane(x0, z0, x1, z1, 0.005, 1 / 4);
    geo.roof.box(x0, WALL_H, z0, x1, WALL_H + 0.35, z1, { su: 0.5, sv: 0.5 });
    addCollider(x0, WALL_H, z0, x1, WALL_H + 0.35, z1, 'concrete');
    if (r.w * r.h >= 6) lampSpots.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, area: r.w * r.h, gira: r.h > r.w });
  }

  // obstáculos por célula
  const barrelSpots = [], trees = [], bushes = [], columns = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const ch = charAt(x, y);
      const x0 = X0(x), z0 = Z0(y);
      if (ch === 'x') {
        const g = (x + y) % 3 === 0 ? geo.crate2 : geo.crate;
        spec.crates.push({ x: x0 + 1, z: z0 + 1, k: (x + y) % 3 === 0 ? 1 : 0, r: (x * 7 + y * 3) % 4 });
        g.box(x0 + 0.1, 0, z0 + 0.1, x0 + 1.9, 1.0, z0 + 1.9, { uv: 'face', skip: { ny: true } });
        addCollider(x0 + 0.1, 0, z0 + 0.1, x0 + 1.9, 1.0, z0 + 1.9, T.crateMat);
      } else if (ch === 'X') {
        spec.stacks.push({ x: x0 + 1, z: z0 + 1, r: (x * 5 + y * 3) % 4 });
        geo.crate.box(x0 + 0.1, 0, z0 + 0.1, x0 + 1.9, 1.15, z0 + 1.9, { uv: 'face', skip: { ny: true } });
        geo.crate2.box(x0 + 0.25, 1.15, z0 + 0.25, x0 + 1.75, 2.3, z0 + 1.75, { uv: 'face' });
        addCollider(x0 + 0.1, 0, z0 + 0.1, x0 + 1.9, 1.15, z0 + 1.9, T.crateMat);
        addCollider(x0 + 0.25, 1.15, z0 + 0.25, x0 + 1.75, 2.3, z0 + 1.75, T.crateMat);
      } else if (ch === 'b') {
        barrelSpots.push([x0 + 0.6, z0 + 0.6], [x0 + 1.4, z0 + 0.7], [x0 + 0.9, z0 + 1.4]);
        addCollider(x0 + 0.2, 0, z0 + 0.2, x0 + 1.8, 1.2, z0 + 1.8, T.barrelMat);
      } else if (ch === 'T') {
        const cx = x0 + 1 + (rng() - 0.5) * 0.5, cz = z0 + 1 + (rng() - 0.5) * 0.5;
        trees.push({ x: cx, z: cz, h: 6.5 + rng() * 2.5, s: 0.85 + rng() * 0.4, r: rng() * 6.28 });
        addCollider(cx - 0.45, 0, cz - 0.45, cx + 0.45, 7, cz + 0.45, 'wood');
      } else if (ch === 'v') {
        bushes.push({ x: x0 + 1, z: z0 + 1 });
      } else if (ch === 'o') {
        const k = [0, 0, 0, 1, 2, 3][Math.floor(rng() * 6)];
        const h = [4.6, 3.1, 2.1, 1.5][k];
        columns.push({ x: x0 + 1, z: z0 + 1, h, k });
        addCollider(x0 + 0.5, 0, z0 + 0.5, x0 + 1.5, h, z0 + 1.5, 'concrete');
      }
    }
  }

  const addMesh = (g, m, shadow = true) => {
    if (g.empty) return null;
    const mesh = new THREE.Mesh(g.build(), m);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    prov.add(mesh);
    return mesh;
  };
  addMesh(geo.outer, T.wallOuter);
  addMesh(geo.inner, T.wallInner);
  addMesh(geo.floor, T.floor, false);
  addMesh(geo.crate, T.crate);
  addMesh(geo.crate2, T.crate2);
  addMesh(geo.roof, T.roof);
  addMesh(geo.metal, metal);
  blockGeo.forEach((g, i) => addMesh(g, T.blocks[i]));

  const instanced = (geometry, material, list, place, shadow = true) => {
    if (!list.length) return null;
    const inst = new THREE.InstancedMesh(geometry, material, list.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    list.forEach((it, i) => {
      const o = place(it, i);
      p.set(o.x, o.y || 0, o.z);
      q.setFromEuler(new THREE.Euler(0, o.ry || 0, 0));
      sc.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1);
      inst.setMatrixAt(i, m.compose(p, q, sc));
      if (o.color !== undefined) inst.setColorAt(i, col.setHex(o.color));
    });
    inst.castShadow = shadow;
    inst.receiveShadow = true;
    prov.add(inst);
    return inst;
  };

  // barris ou urnas
  const bg = T.decor === 'ruins' ? new THREE.CylinderGeometry(0.22, 0.34, 1.1, 14) : new THREE.CylinderGeometry(0.36, 0.36, 1.15, 14);
  bg.translate(0, 0.575, 0);
  instanced(bg, std({ color: 0xffffff, roughness: 0.6, metalness: 0 }), barrelSpots, ([x, z], i) => ({ x, z, ry: rng() * 6, color: T.barrels[i % 4 === 0 ? 1 : 0] }));

  // vegetação
  const trunkGeo = new THREE.CylinderGeometry(0.3, 0.46, 1, 10);
  trunkGeo.translate(0, 0.5, 0);
  const trunkMat = std({ color: 0x5a4630, roughness: 1 });
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  const leafMat = std({ color: 0xffffff, roughness: 0.95, flatShading: true });
  const greens = [0x2f6b2a, 0x3d7f33, 0x275a26, 0x4a8a3a];
  const allTrees = trees;
  instanced(trunkGeo, trunkMat, allTrees, (t) => ({ x: t.x, z: t.z, sy: t.h, sx: t.s, sz: t.s, ry: rng() * 6 }));
  const canopy = [];
  for (const t of allTrees) for (let k = 0; k < 3; k++) canopy.push({ x: t.x + (rng() - 0.5) * 2.4 * t.s, z: t.z + (rng() - 0.5) * 2.4 * t.s, y: t.h - 0.6 + rng() * 1.6, s: (2.3 + rng() * 1.3) * t.s });
  instanced(leafGeo, leafMat, canopy, (c, i) => ({ x: c.x, y: c.y, z: c.z, sx: c.s, sy: c.s * 0.62, sz: c.s, ry: rng() * 6, color: greens[i % greens.length] }));
  const bushList = [];
  for (const b of bushes) for (let k = 0; k < 3; k++) bushList.push({ x: b.x + (rng() - 0.5) * 1.1, z: b.z + (rng() - 0.5) * 1.1, s: 0.55 + rng() * 0.45 });
  instanced(leafGeo, leafMat, bushList, (b, i) => ({ x: b.x, y: b.s * 0.55, z: b.z, sx: b.s, sy: b.s * 0.8, sz: b.s, ry: rng() * 6, color: greens[(i + 1) % greens.length] }), false);

  if (columns.length) {
    const shaft = new THREE.CylinderGeometry(0.4, 0.46, 1, 10);
    shaft.translate(0, 0.5, 0);
    instanced(shaft, T.crate, columns, (c) => ({ x: c.x, z: c.z, sy: c.h }));
  }

  // chão externo
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), T.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  ground.receiveShadow = true;
  prov.add(ground);

  const brilho = { T, teto: WALL_H, salas: [], portas: [], postes: [], letreiros: [], bases: [] }; // o que emite luz (js/luzes.js)

  // marcações das bases no chão
  const decalMat = (tex) => std({ map: tex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  const hazardTex = T.stripes ? TX.hazardStripes() : null;
  const spawnCells = { A: [], B: [] };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ch = charAt(x, y);
    if (ch === 'A') spawnCells.A.push([x, y]);
    if (ch === 'Z') spawnCells.B.push([x, y]);
  }
  for (const [team, letter, color] of def.training ? [] : [['A', 'A', '#ff8a3d'], ['B', 'B', '#3db8ff']]) {
    const cells = spawnCells[team];
    let sx = 0, sz = 0;
    cells.forEach(([x, y]) => { sx += cellToWorld(x); sz += cellToWorld(y); });
    sx /= cells.length; sz /= cells.length;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 4.5), decalMat(floorLetter(letter, color)));
    m.rotation.x = -Math.PI / 2;
    m.position.set(sx, 0.02, sz);
    brilho.bases.push({ letra: letter, cor: color, x: sx, z: sz });
    m.receiveShadow = true;
    root.add(m);
    if (!hazardTex) continue;
    const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
    const minX = X0(Math.min(...xs)), maxX = X0(Math.max(...xs) + 1);
    for (const zz of [Z0(Math.min(...ys)) - 0.3, Z0(Math.max(...ys) + 1) + 0.3]) {
      const tex = hazardTex.clone();
      tex.repeat.set((maxX - minX) / 1.4, 1);
      tex.needsUpdate = true;
      const s = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX, 0.35), std({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
      s.rotation.x = -Math.PI / 2;
      s.position.set((minX + maxX) / 2, 0.015, zz);
      s.receiveShadow = true;
      root.add(s);
    }
  }

  // luminárias, lanternas ou tochas nas áreas cobertas; as maiores salas têm lâmpada do motor (js/luzes.js desenha as peças)
  const interiorLights = [];
  lampSpots.sort((a, b) => b.area - a.area);
  lampSpots.forEach((sp, i) => {
    const luz = i < T.lamp[2];
    brilho.salas.push({ x: sp.x, z: sp.z, gira: sp.gira, luz });
    if (!luz) return;
    const pl = new THREE.PointLight(T.lamp[0], T.lamp[1], 16, 1.6);
    pl.position.set(sp.x, WALL_H - 1.0, sp.z);
    root.add(pl);
    interiorLights.push(pl);
  });

  // ---------- entorno ----------
  if (T.decor === 'city' || T.decor === 'night') {
    const signs = plan ? planSigns(plan.buildings) : [
      { text: 'DEPÓSITO', sub: 'SETOR OESTE', x: -14 + 0.03, z: -11, ry: Math.PI / 2 },
      { text: 'DEPÓSITO', sub: 'SETOR LESTE', x: 14 - 0.03, z: 11, ry: -Math.PI / 2 },
      { text: 'ESCRITÓRIO', sub: 'BLOCO NORTE', x: 13, z: -18 + 0.03, ry: 0 },
      { text: 'ESCRITÓRIO', sub: 'BLOCO SUL', x: -13, z: 18 - 0.03, ry: Math.PI },
    ];
    // à noite o painel ocupa só o trecho livre da parede: encolhe e se centra se houver um canto ou uma porta ao lado
    brilho.letreiros = signs.map((s) => {
      const nx = Math.sin(s.ry), nz = Math.cos(s.ry), em = (x, z) => charAt(Math.floor((x + HALF) / CELL), Math.floor((z + HALF) / CELL));
      const cabe = (t) => em(s.x + nz * t + nx * 0.3, s.z - nx * t + nz * 0.3) !== '#' && '#w'.includes(em(s.x + nz * t - nx * 0.3, s.z - nx * t - nz * 0.3));
      let a = 0, b = 0;
      while (a > -2.1 && cabe(a - 0.1)) a -= 0.1;
      while (b < 2.1 && cabe(b + 0.1)) b += 0.1;
      const k = Math.min(1, (b - a - 0.15) / 4), m = b - a > 4.1 ? 0 : (a + b) / 2;
      return { ...s, x: s.x + nz * m, z: s.z - nx * m, k };
    });
    for (const s of T.night ? [] : signs) { // à noite eles são de néon
      const m = new THREE.Mesh(new THREE.PlaneGeometry(4, 1.25), std({ map: signTexture(s.text, s.sub), transparent: true, roughness: 0.9, depthWrite: false }));
      m.position.set(s.x, 3.3, s.z);
      m.rotation.y = s.ry;
      root.add(m);
    }
    const pipeGeo = new THREE.CylinderGeometry(0.12, 0.12, 1, 10);
    pipeGeo.rotateZ(Math.PI / 2);
    const run = plan ? northRun() : { x: 21, z: 34, len: 24 };
    for (const [z, off] of [[-run.z + 0.25, 1], [run.z - 0.25, -1]]) {
      const p = new THREE.Mesh(pipeGeo, metal);
      p.scale.set(run.len, 1, 1);
      p.position.set(z < 0 ? run.x : -run.x, 4.3, z);
      p.castShadow = true;
      root.add(p);
      const p2 = p.clone();
      p2.position.y = 4.0;
      p2.position.z = z + off * 0.05;
      p2.scale.y = 0.7; p2.scale.z = 0.7;
      root.add(p2);
    }
    const night = T.decor === 'night';
    if (night) {
      // postes de luz nas bases e nos pátios
      const poleGeo = new THREE.CylinderGeometry(0.07, 0.09, 4.4, 8);
      for (const [px, pz] of [[-43, -45], [43, 45], ...(plan ? yardPosts() : [[-3, -13], [3, 13]])]) {
        const pole = new THREE.Mesh(poleGeo, metal);
        pole.position.set(px, 2.2, pz);
        root.add(pole);
        brilho.postes.push([px, pz]);
        const pl = new THREE.PointLight(0xffd29a, 30, 20, 1.5);
        pl.position.set(px, 4.2, pz);
        root.add(pl);
        interiorLights.push(pl);
      }
    }
  }

  // portas: a face que dá para dentro e a que dá para fora
  const coberto = (x, y) => interiorRects.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  for (const r of greedyRects((x, y) => charAt(x, y) === 'd')) {
    const cx = X0(r.x) + r.w * CELL / 2, cz = Z0(r.y) + r.h * CELL / 2, livre = (x, y) => !'#w'.includes(charAt(x, y));
    const emZ = livre(r.x, r.y - 1) && livre(r.x, r.y + r.h);
    const lados = emZ ? [[r.x, r.y - 1, 0, -1, cx, Z0(r.y)], [r.x, r.y + r.h, 0, 1, cx, Z0(r.y + r.h)]] : [[r.x - 1, r.y, -1, 0, X0(r.x), cz], [r.x + r.w, r.y, 1, 0, X0(r.x + r.w), cz]];
    const dentro = lados.map(([x, y]) => coberto(x, y));
    if (dentro[0] === dentro[1]) continue; // passagem entre salas
    lados.forEach(([, , nx, nz, x, z], i) => brilho.portas.push({ x, z, nx, nz, fora: !dentro[i] }));
  }
  // bandeiras: mastro rente ao muro externo, perto de cada base e longe das copas (js/tecido.js)
  const bandeiras = brilho.bases.map(({ letra, cor, x, z }) => {
    let best = null, bd = 1e9;
    for (let cy = 1; cy < N - 1; cy++) for (let cx = 1; cx < N - 1; cx++) {
      const dx = cx === 1 ? -1 : cx === N - 2 ? 1 : 0, dy = cy === 1 ? -1 : cy === N - 2 ? 1 : 0;
      if (!dx === !dy || !'.AZ'.includes(charAt(cx, cy)) || charAt(cx + dx, cy + dy) !== '#') continue;
      let d = Math.hypot(cellToWorld(cx) - x, cellToWorld(cy) - z);
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (charAt(cx + i, cy + j) === 'T') d += 12;
      if (d < bd) { bd = d; best = [cellToWorld(cx) + dx * 0.78, cellToWorld(cy) + dy * 0.78]; }
    }
    return best && { x: best[0], z: best[1], letra, cor };
  }).filter(Boolean);
  // a placa de cada base vai no poste mais próximo dela
  for (const b of brilho.bases) {
    const p = brilho.postes.slice().sort((p, q) => Math.hypot(p[0] - b.x, p[1] - b.z) - Math.hypot(q[0] - b.x, q[1] - b.z))[0];
    if (p) [b.x, b.z] = p;
  }
  const luzes = montaLuzes(brilho);
  root.add(luzes.grupo);
  const mapaLuz = low ? null : mapaDeLuz(luzes.fontes, HALF, (x, z) => { const ch = charAt(Math.floor((x + HALF) / CELL), Math.floor((z + HALF) / CELL)); return ch === '#' ? 0 : ch === 'w' ? 0.45 : 1; });

  if (def.training) buildRangeLane(root, addCollider, T, std);

  scene.add(root);

  // ---------- iluminação e céu ----------
  const hemi = new THREE.HemisphereLight(T.hemi[0], T.hemi[1], T.hemi[2]);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(T.sun[0], T.sun[1]);
  const sunDir = new THREE.Vector3(...T.sunDir).normalize();
  sun.position.copy(sunDir).multiplyScalar(90);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.camera.layers.enable(SOMBRA);
  const sc = sun.shadow.camera;
  sc.left = -44; sc.right = 44; sc.top = 44; sc.bottom = -44; sc.near = 5; sc.far = 190;
  sun.shadow.bias = -0.00012; // folga pequena: a inclinação da superfície já é compensada em js/luz.js
  sun.shadow.normalBias = 0.03;
  root.add(sun);
  root.add(sun.target);
  // a área com sombra acompanha a câmera (mais nitidez com menos custo); no menu ela cobre o mapa todo
  // (com o cenário pronto, em passos de 2 m, para a sombra guardada valer por vários quadros)
  let sX = 1e9, sZ = 1e9;
  const sR = new THREE.Vector3(), sU = new THREE.Vector3(), sP = new THREE.Vector3();
  sR.crossVectors(new THREE.Vector3(0, 1, 0), sunDir).normalize();
  sU.crossVectors(sunDir, sR).normalize();
  const followSun = (cam, wide) => {
    const ext = wide ? HALF * 1.35 : 35;
    if (sc.right !== ext) { sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.updateProjectionMatrix(); }
    softness(sun);
    const tex = (ext * 2) / (sun.shadow.mapSize.x || 1024);
    if (wide) { sP.set(0, 0, 0); sX = 1e9; } else {
      if (Math.hypot(cam.position.x - sX, cam.position.z - sZ) > 2) { sX = cam.position.x; sZ = cam.position.z; }
      sP.set(sX, 0, sZ);
    }
    const a = Math.round(sP.dot(sR) / tex) * tex, b = Math.round(sP.dot(sU) / tex) * tex, c = sP.dot(sunDir);
    sun.target.position.set(0, 0, 0).addScaledVector(sR, a).addScaledVector(sU, b).addScaledVector(sunDir, c);
    sun.position.copy(sun.target.position).addScaledVector(sunDir, 90);
  };

  const fogColor = new THREE.Color(T.fog[0]);
  scene.fog = new THREE.Fog(fogColor, T.fog[1], T.fog[2]);
  scene.background = fogColor;

  const sky = buildSky(def.theme, T, sunDir, low, rng), skyDome = sky.dome;
  root.add(sky.group);

  // chuva: usa os colisores já prontos para saber onde há telhado (js/chuva.js)
  let chuva = null;
  if (T.chuva) {
    const longe = new THREE.Vector3(0, -99, 0), postes = [0, 1, 2, 3].map((i) => { const p = brilho.postes[i]; return p ? new THREE.Vector3(p[0], 4.2, p[1]) : longe; });
    chuva = montaChuva({ boxes, tetos, half: HALF, luzes: { grupo: luzes.grupo, postes }, fundo: fogColor, low });
    root.add(chuva.grupo);
  }

  // neblina e poeira iluminadas pelo sol e pelas lâmpadas (js/nevoa.js)
  let nevoa = null;
  if (T.nevoa && !low) {
    nevoa = montaNevoa({ n: T.nevoa, sun, sunDir, half: HALF, lampadas: brilho.salas.map((s) => ({ x: s.x, y: WALL_H - 0.6, z: s.z })), rects: tetos });
    root.add(nevoa.grupo);
  }

  // ---------- navegação ----------
  const walk = [];
  for (let y = 0; y < N; y++) {
    walk.push([]);
    for (let x = 0; x < N; x++) walk[y].push(WALKABLE.has(charAt(x, y)));
  }
  const ffaSpawns = [];
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    if (!walk[y][x]) continue;
    let open = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (walk[y + dy][x + dx]) open++;
    if (open >= 8) ffaSpawns.push({ x: cellToWorld(x), z: cellToWorld(y) });
  }
  const teamSpawns = {
    A: spawnCells.A.map(([x, y]) => ({ x: cellToWorld(x), z: cellToWorld(y), yaw: 0 })),
    B: spawnCells.B.map(([x, y]) => ({ x: cellToWorld(x), z: cellToWorld(y), yaw: Math.PI })),
  };

  // ---------- radar (imagem de cima) ----------
  const PPM = 4; // pixels por metro
  const radarImg = document.createElement('canvas');
  radarImg.width = radarImg.height = N * CELL * PPM;
  const rc = radarImg.getContext('2d');
  const nat = T.decor === 'jungle' || T.decor === 'ruins';
  const colors = {
    '#': nat ? '#a59f8c' : '#c9c4b8', w: '#8f8a80', d: '#4a4741', x: nat ? '#77735f' : '#8c6a43', X: nat ? '#8a8570' : '#a07a4c',
    K: nat ? '#7d7864' : '#7c5348', b: '#5c6b55', ',': T.radar.inner, '.': T.radar.floor, A: '#3a2a1f', Z: '#1f2c3a',
    T: '#3f7a35', v: '#2c4a26', o: '#cfc3a0',
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ch = charAt(x, y);
    rc.fillStyle = colors[ch] || T.radar.floor;
    rc.fillRect(x * CELL * PPM, y * CELL * PPM, CELL * PPM, CELL * PPM);
    if (ch === 'T' || ch === 'o' || ch === 'v') {
      rc.fillStyle = T.radar.floor;
      rc.fillRect(x * CELL * PPM, y * CELL * PPM, CELL * PPM, CELL * PPM);
      rc.fillStyle = colors[ch];
      rc.beginPath(); rc.arc((x + 0.5) * CELL * PPM, (y + 0.5) * CELL * PPM, ch === 'v' ? 3 : 2.6, 0, 7); rc.fill();
    }
  }

  // libera geometria, materiais e texturas ao trocar de mapa
  const dispose = () => {
    out.dead = true;
    scene.remove(root);
    if (mapaLuz) mapaLuz.dispose();
    if (chuva) chuva.dispose();
    if (nevoa) nevoa.dispose();
    soltaSombra(sun);
    const seen = new Set();
    root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (seen.has(m)) continue;
        seen.add(m);
        for (const k of ['map', 'normalMap', 'emissiveMap']) if (m[k]) m[k].dispose();
        m.dispose();
      }
      if (o.isLight && o.shadow && o.shadow.map) o.shadow.map.dispose();
    });
  };

  const out = {
    id: def.id, seed, plan, name: def.name, def, root, boxes, trees: [], walk, teamSpawns, ffaSpawns, sun, hemi, interiorLights, radarImg, radarPPM: PPM, skyDome,
    night: T.night, exposure: T.exposure, vmLight: T.vmLight, botView: T.botView, baseHemi: T.hemi[2], olhos: T.olhos || 1, contorno: T.contorno || [0x000000, 0], half: HALF, low: !!low, followSun, dispose, dead: false, scenery: false, luzes, mapaLuz, chuva, nevoa, bandeiras,
  };
  // cenário modelado no Blender (js/cenario.js): substitui os volumes provisórios quando termina de carregar
  Object.assign(spec, { barrels: barrelSpots, trees, bushes, columns });
  out.trees = trees;
  if (plan) {
    // birutas na cumeeira dos dois maiores prédios (um de cada lado)
    const area = (b) => (b.x1 - b.x0) * (b.y1 - b.y0), big = plan.buildings.slice().sort((a, b) => area(b) - area(a)).slice(0, 2);
    out.socks = big.map((b) => [(X0(b.x0) + X0(b.x1 + 1)) / 2, WALL_H + roofRise(b, def.theme), (Z0(b.y0) + Z0(b.y1 + 1)) / 2, 3]);
  }
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) if (charAt(x, y) === '.') spec.tufts.push([x0of(x), x0of(y), charAt(x - 1, y) === '#' || charAt(x + 1, y) === '#' || charAt(x, y - 1) === '#' || charAt(x, y + 1) === '#']);
  out.ready = loadScenery(def.theme, spec, HALF, low).then((g) => {
    if (out.dead) return;
    root.remove(prov);
    prov.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    root.add(g);
    sun.userData.parado = low ? null : g.userData.parado;
    out.lotes = g.userData.lotes;
    if (def.theme !== 'range') out.fina = new Malha(g, boxes, HALF); // o estande tem balística própria
    out.scenery = true;
  }).catch((e) => { console.warn('Cenário: usando volumes simples.', e.message); });
  return out;

}
