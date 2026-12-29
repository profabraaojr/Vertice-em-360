// Cenário dos mapas: arquitetura e peças modeladas no Blender (assets/mapas/), com sombra de contato
// guardada nos vértices. Peças repetidas são desenhadas em grupo, o que mantém o mapa leve no celular.
import * as THREE from 'three';
import { mulberry32 } from './utils.js';
import { buildArchitecture } from './arquitetura.js';
import { surface, worldEnvironment } from './materiais.js';
import { Lotes } from './desempenho.js';
import { janelasAcesas, JANELAS } from './luzes.js';

const BIN = {
  pecas: 'assets/mapas/pecas.bin', cidade: 'assets/mapas/cidade.bin', selva: 'assets/mapas/selva.bin',
  ruinas: 'assets/mapas/ruinas.bin', treino: 'assets/mapas/treino.bin',
};
// [cor, relevo]
const TEX = {
  concreto: ['assets/mapas/concreto.webp', 'assets/mapas/concreto_n.webp'], tijolo: ['assets/mapas/tijolo.webp', 'assets/mapas/tijolo_n.webp'],
  asfalto: ['assets/mapas/asfalto.webp', 'assets/mapas/asfalto_n.webp'], piso: ['assets/mapas/piso.webp', 'assets/mapas/piso_n.webp'],
  telha: ['assets/mapas/telha.webp', 'assets/mapas/telha_n.webp'], pedra: ['assets/mapas/pedra.webp', 'assets/mapas/pedra_n.webp'],
  bambu: ['assets/mapas/bambu.webp', 'assets/mapas/bambu_n.webp'], mata: ['assets/mapas/mata.webp', 'assets/mapas/mata_n.webp'],
  tabuas: ['assets/mapas/tabuas.webp', 'assets/mapas/tabuas_n.webp'], palha: ['assets/mapas/palha.webp', 'assets/mapas/palha_n.webp'],
  arenito: ['assets/mapas/arenito.webp', 'assets/mapas/arenito_n.webp'], areia: ['assets/mapas/areia.webp', 'assets/mapas/areia_n.webp'],
  laje: ['assets/mapas/laje.webp', 'assets/mapas/laje_n.webp'], metal: ['assets/mapas/metal.webp', 'assets/mapas/metal_n.webp'],
  rocha: ['assets/mapas/rocha.webp', 'assets/mapas/rocha_n.webp'], casca: ['assets/mapas/casca.webp', 'assets/mapas/casca_n.webp'],
  folhas: ['assets/mapas/folhas.webp'], fachada: ['assets/mapas/fachada.webp'],
};

// material de cada parte: [textura, metros por repetição, cor, superfície (quando não é a da textura)]
const CITY = {
  bin: 'cidade', fora: ['concreto', 4, 0xffffff], dentro: ['tijolo', 4, 0xffffff], chao: ['asfalto', 7, 0xffffff],
  piso: ['piso', 4, 0xffffff], teto: ['concreto', 4, 0xd8d4cc], remate: ['metal', 2.5, 0x6b7074, 'aco'], cobertura: ['telha', 3, 0xffffff],
};
const LOOK = {
  city: CITY, night: CITY, range: { ...CITY, bin: 'treino' },
  jungle: {
    bin: 'selva', fora: ['pedra', 4, 0xffffff], dentro: ['bambu', 4, 0xffffff], chao: ['mata', 6, 0xffffff],
    piso: ['tabuas', 3, 0xffffff, 'tabua'], teto: ['palha', 3, 0xb0a080], remate: ['tabuas', 2, 0xb8a080], cobertura: ['palha', 2.6, 0xffffff],
  },
  ruins: {
    bin: 'ruinas', fora: ['arenito', 4, 0xffffff], dentro: ['arenito', 4, 0xe2cfb0], chao: ['areia', 6, 0xffffff],
    piso: ['laje', 4, 0xffffff], teto: ['laje', 4, 0xe0d0b4], remate: ['arenito', 5, 0xf4e6cc], cobertura: ['laje', 5, 0xffffff],
  },
};
const PROP = { madeira: ['tabuas', 1.6], metal: ['metal', 2.4], rocha: ['rocha', 2.2], casca: ['casca', 1.4], arenito: ['arenito', 5] }; // [textura, metros por repetição]

const bins = {}, texs = {};
async function loadBin(k) {
  const r = await fetch(BIN[k]);
  if (!r.ok) throw new Error(`${k}: ${r.status}`);
  const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true);
  return { meta: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), b, o: 4 + n };
}
const getBin = (k) => { if (!bins[k]) { bins[k] = loadBin(k); bins[k].catch(() => { delete bins[k]; }); } return bins[k]; };
const loader = new THREE.TextureLoader();
function getTex(name, i) {
  const url = TEX[name][i], key = `${name}${i}`;
  if (!texs[key]) {
    texs[key] = loader.loadAsync(url).then((t) => {
      if (!i) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    });
    texs[key].catch(() => { delete texs[key]; });
  }
  return texs[key];
}

// Malha compactada -> geometria. tile = metros por repetição (projeção pela face); sem tile usa o UV gravado.
function geometry(bin, name, tile) {
  const m = bin.meta[name], { b, o } = bin, n = m.n;
  const q = new Uint16Array(b.slice(o + m.p, o + m.p + n * 6)), nr = new Int8Array(b, o + m.nr, n * 3), c = new Uint8Array(b, o + m.c, n * 3);
  const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n * 3; i++) pos[i] = q[i] * m.sc + m.lo[i % 3];
  if (m.uv !== undefined) {
    const u = new Uint16Array(b.slice(o + m.uv, o + m.uv + n * 4));
    // folhagem: 0 a 1; demais peças: metros, de -8 a 8, projetados face a face
    const leafy = m.mat === 'folhas';
    for (let i = 0; i < n * 2; i++) uv[i] = leafy ? u[i] / 65535 : (u[i] / 65535 * 16 - 8) / tile;
  } else {
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], ax = Math.abs(nr[i * 3]), ay = Math.abs(nr[i * 3 + 1]), az = Math.abs(nr[i * 3 + 2]);
      let u, v;
      if (ay >= ax && ay >= az) { if (ax > 25) { u = z; v = x; } else { u = x; v = z; } } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
      uv[i * 2] = u / tile; uv[i * 2 + 1] = v / tile;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(nr), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c), 3, true));
  const Ix = m.big ? Uint32Array : Uint16Array;
  g.setIndex(new THREE.BufferAttribute(new Ix(b.slice(o + m.ix, o + m.ix + m.i * Ix.BYTES_PER_ELEMENT)), 1));
  g.computeBoundingSphere();
  if (m.i2) { // versão leve (simplifica.mjs): os mesmos vértices, com menos triângulos
    const l = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) l.setAttribute(k, g.attributes[k]);
    l.setIndex(new THREE.BufferAttribute(new Uint16Array(b.slice(o + m.ix2, o + m.ix2 + m.i2 * 2)), 1));
    l.boundingSphere = g.boundingSphere;
    g.leve = l;
  }
  return g;
}

// Divide a malha em quatro quadrantes que compartilham os mesmos vértices.
function quarters(g) {
  const ix = g.index.array, p = g.attributes.position.array, L = [[], [], [], []];
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
    const q = (p[a] + p[b] + p[c] > 0 ? 1 : 0) + (p[a + 2] + p[b + 2] + p[c + 2] > 0 ? 2 : 0);
    L[q].push(ix[i], ix[i + 1], ix[i + 2]);
  }
  return L.filter((l) => l.length).map((l) => {
    const h = new THREE.BufferGeometry();
    for (const k of Object.keys(g.attributes)) h.setAttribute(k, g.attributes[k]);
    h.setIndex(new THREE.BufferAttribute(new ix.constructor(l), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of l) box.expandByPoint(v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]));
    h.boundingBox = box;
    h.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return h;
  });
}

export const foliageTime = { value: 0 };
export const foliageWind = { value: 0.4 };

export async function loadScenery(theme, spec, HALF, low) {
  const L = LOOK[theme] || CITY;
  const [arch, kit] = await Promise.all([spec.plan ? null : getBin(L.bin), getBin('pecas')]);
  const root = new THREE.Group();
  root.name = 'cenario';
  // o que projeta sombra fica à parte, sempre inteiro: a sombra é desenhada uma vez e guardada (js/desempenho.js)
  const parado = root.userData.parado = new THREE.Group(), lotes = root.userData.lotes = new Lotes();
  const rng = mulberry32(91);
  const mats = new Map();
  // kind: como a superfície responde à luz (js/materiais.js); por padrão, conforme a textura
  const mat = async (tex, color = 0xffffff, kind = tex) => {
    const key = [tex, JSON.stringify(color), kind].join();
    if (!mats.has(key)) {
      const [map, normalMap] = await Promise.all([getTex(tex, 0), !low && TEX[tex][1] ? getTex(tex, 1) : null]);
      // qualidade baixa: iluminação simples, bem mais barata por pixel
      mats.set(key, low ? new THREE.MeshLambertMaterial({ map, color, vertexColors: true })
        : surface(new THREE.MeshStandardMaterial({ map, normalMap, color, vertexColors: true }), kind));
    }
    return mats.get(key);
  };
  const still = (m) => {
    m.matrixAutoUpdate = false; m.updateMatrix(); root.add(m);
    if (m.castShadow && !m.isInstancedMesh) { const s = new THREE.Mesh(m.geometry, m.material); s.castShadow = true; parado.add(s); m.castShadow = false; }
    return m;
  };

  // ---------- arquitetura ----------
  // planta gerada: as malhas são erguidas aqui; planta fixa: vêm prontas do Blender
  const PARTS = ['fora', 'dentro', 'piso', 'teto', 'remate', 'chao', 'cobertura'];
  const built = spec.plan ? buildArchitecture(spec.plan, HALF, theme, Object.fromEntries(PARTS.map((k) => [k, L[k][1]]))) : null;
  await Promise.all(PARTS.filter((k) => (built ? built[k] : arch.meta[k])).map(async (k) => {
    const [tex, tile, color, kind] = L[k];
    const mt = await mat(tex, color, kind);
    for (const g of quarters(built ? built[k] : geometry(arch, k, tile))) {
      const m = new THREE.Mesh(g, mt);
      m.name = k;
      m.castShadow = k === 'fora' || k === 'dentro' || k === 'cobertura';
      m.receiveShadow = true;
      if (k === 'chao') m.renderOrder = 1; // depois das paredes: o que elas cobrem não é calculado
      still(m);
    }
  }));

  // ---------- peças repetidas ----------
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), SC = new THREE.Vector3(), C = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
  const put = async (name, list, shadow = true, tint = 0xffffff, material = null, previa = null) => {
    if (!list.length) return;
    const src = PROP[kit.meta[name].mat];
    const mt = material || await mat(src[0], tint);
    const g = geometry(kit, name, src ? src[1] : 1);
    // capim e moitas: um grupo por área de 24 m, e a placa de vídeo recebe só os grupos à vista
    if (name === 'tufo' || name === 'moita') {
      const areas = new Map();
      for (const o of list) { const k = `${Math.floor(o.x / 24)} ${Math.floor(o.z / 24)}`; if (!areas.has(k)) areas.set(k, []); areas.get(k).push(o); }
      for (const a of areas.values()) {
        const m = new THREE.InstancedMesh(g, mt, a.length);
        a.forEach((o, i) => m.setMatrixAt(i, M.compose(V.set(o.x, o.y || 0, o.z), Q.setFromAxisAngle(UP, o.r || 0), SC.setScalar(o.s ?? 1))));
        m.name = name; m.receiveShadow = true; still(m);
      }
      return;
    }
    const inst = new THREE.InstancedMesh(g, mt, list.length);
    inst.name = name;
    list.forEach((o, i) => {
      inst.setMatrixAt(i, M.compose(V.set(o.x, o.y || 0, o.z), Q.setFromAxisAngle(UP, o.r || 0), SC.set(o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1)));
      if (o.c !== undefined) inst.setColorAt(i, C.setHex(o.c).multiplyScalar(1.7));
    });
    if (shadow) {
      const s = new THREE.InstancedMesh(g, mt, list.length);
      s.instanceMatrix.copy(inst.instanceMatrix); s.castShadow = true; s.computeBoundingSphere();
      parado.add(s);
    }
    inst.receiveShadow = true;
    still(inst);
    lotes.junta(inst, g.leve, previa).forEach(still);
  };
  const jobs = [];
  const quarter = Math.PI / 2;
  const urban = theme === 'city' || theme === 'night' || theme === 'range';
  if (urban) {
    for (const k of [0, 1]) {
      jobs.push(put(k ? 'caixa2' : 'caixa', [
        ...spec.crates.filter((c) => c.k === k).map((c) => ({ x: c.x, z: c.z, r: c.r * quarter })),
        ...spec.stacks.map((c) => (k ? { x: c.x, z: c.z, y: 1.15, r: c.r * quarter, sx: 0.83, sy: 1.15, sz: 0.83 } : { x: c.x, z: c.z, r: c.r * quarter, sy: 1.15 })),
      ], true, new THREE.Color(1.75, 1.7, 1.6)));
    }
    const paint = [0x9a3c2c, 0x2f6e72, 0x6a7440, 0x35557f, 0xb07a2c, 0x7d8286];
    const list = [];
    spec.blocks.forEach((b, n) => {
      const alongX = b.w >= b.h, rows = Math.min(b.w, b.h), cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      const s = (Math.max(b.x1 - b.x0, b.z1 - b.z0)) / 7.8;
      for (let i = 0; i < rows; i++) {
        const off = (i - (rows - 1) / 2) * 2;
        list.push({ x: cx + (alongX ? 0 : off), z: cz + (alongX ? off : 0), r: (alongX ? 0 : quarter) + ((n + i) % 2 ? Math.PI : 0), sx: s, c: paint[(n * 2 + i) % paint.length] });
      }
    });
    jobs.push(put('conteiner', list));
    // na cidade os tambores são bombonas de plástico: a munição atravessa
    const plastic = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0, vertexColors: true, envMap: low ? null : worldEnvironment(), envMapIntensity: 0.4 });
    jobs.push(put('barril', spec.barrels.map(([x, z], i) => ({ x, z, r: rng() * 6, c: [0x1f5fbf, 0x2b74d0, 0x1a4f9e, 0x1f5fbf][i % 4] })), true, 0xffffff, plastic));
  } else if (theme === 'jungle') {
    jobs.push(put('rochaBaixa', spec.crates.map((c) => ({ x: c.x, z: c.z, r: c.r * quarter })), true, 0xa8a698));
    jobs.push(put('rochaAlta', spec.stacks.map((c) => ({ x: c.x, z: c.z, r: c.r * quarter })), true, 0xa8a698));
    jobs.push(put('penedo', spec.blocks.map((b) => ({ x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, sx: (b.x1 - b.x0) / 5.8, sz: (b.z1 - b.z0) / 3.8, r: b.i % 2 ? Math.PI : 0 })), true, 0xa8a698));
    jobs.push(put('barril', spec.barrels.map(([x, z], i) => ({ x, z, r: rng() * 6, c: i % 3 ? 0x5c6a40 : 0x7a5632 }))));
  } else {
    const blocks = spec.crates.map((c) => ({ x: c.x, z: c.z, r: c.r * quarter }));
    for (const b of spec.blocks) {
      for (let i = 0; i < b.w; i++) for (let j = 0; j < b.h; j++) for (const y of [0, 1.3]) {
        blocks.push({ x: b.x0 + 0.9 + i * 2, z: b.z0 + 0.9 + j * 2, y, r: ((i + j * 3 + (y ? 1 : 0)) % 4) * quarter, sx: 1.05, sz: 1.05, sy: 1.3 });
      }
    }
    jobs.push(put('blocoBaixo', blocks, true, 0xf4e6cc));
    jobs.push(put('blocoAlto', spec.stacks.map((c) => ({ x: c.x, z: c.z, r: c.r * quarter })), true, 0xf4e6cc));
    for (let k = 0; k < 4; k++) jobs.push(put(`coluna${k}`, spec.columns.filter((c) => c.k === k).map((c) => ({ x: c.x, z: c.z, r: Math.floor(rng() * 4) * quarter })), true, 0xe6cfa2));
    jobs.push(put('urna', spec.barrels.map(([x, z], i) => ({ x, z, r: rng() * 6, s: 0.9 + rng() * 0.15, c: i % 3 ? 0xa86a48 : 0x8c5638 }))));
  }

  // ---------- vegetação ----------
  const leafTex = await getTex('folhas', 0);
  const balanco = (sh, sway) => {
    sh.uniforms.uT = foliageTime; sh.uniforms.uW = foliageWind;
    sh.vertexShader = `uniform float uT; uniform float uW;\n${sh.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 wp = (instanceMatrix * vec4(position, 1.0)).xyz; float k = ${sway.toFixed(3)} * uW * position.y;
      transformed.x += sin(uT * 1.7 + wp.x * 0.7 + wp.z * 0.5) * k; transformed.z += cos(uT * 1.3 + wp.z * 0.8) * k * 0.7; }`);
  };
  const leaf = (color, sway) => {
    const m = new THREE.MeshStandardMaterial({ map: leafTex, color, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.85, vertexColors: true });
    m.onBeforeCompile = (sh) => {
      balanco(sh, sway);
      // a luz segue a normal da copa, e não a do cartão (folhagem macia dos dois lados)
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    m.customProgramCacheKey = () => `folha${sway}`;
    return m;
  };
  // antes de colorir a copa, só a profundidade: as folhas encobertas por outras deixam de ser calculadas
  const previa = (sway) => {
    const m = new THREE.MeshBasicMaterial({ map: leafTex, alphaTest: 0.42, side: THREE.DoubleSide, colorWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    m.onBeforeCompile = (sh) => balanco(sh, sway);
    m.customProgramCacheKey = () => `previa${sway}`;
    return m;
  };
  if (spec.trees.length) {
    const canopy = leaf(0xffffff, 0.012);
    for (const k of [0, 1]) {
      const list = spec.trees.filter((_, i) => i % 2 === k).map((t) => ({ x: t.x, z: t.z, r: t.r, s: t.s * 0.98, sy: t.h / 7.4 }));
      jobs.push(put(k ? 'arvoreB' : 'arvoreA', list));
      jobs.push(put(k ? 'arvoreBCopa' : 'arvoreACopa', list, true, 0, canopy, previa(0.012)));
    }
  }
  if (spec.bushes.length) jobs.push(put('moita', spec.bushes.flatMap((b) => [0, 1].map((i) => ({ x: b.x + (rng() - 0.5) * 0.7, z: b.z + (rng() - 0.5) * 0.7, r: rng() * 6, s: (i ? 0.8 : 1.1) + rng() * 0.25 }))), false, 0, leaf(0xffffff, 0.03)));
  const dens = (theme === 'jungle' ? 0.75 : theme === 'ruins' ? 0.09 : theme === 'range' ? 0 : 0.05) * (low ? 0.4 : 1);
  const tufts = [];
  for (const [x, z, wall] of spec.tufts) {
    const n = theme === 'jungle' ? 2 : 1;
    for (let i = 0; i < n; i++) if (rng() < dens * (wall ? 2 : 1)) tufts.push({ x: x + rng() * 2, z: z + rng() * 2, r: rng() * 6, s: 0.55 + rng() * 0.6 });
  }
  jobs.push(put('tufo', tufts, false, 0, leaf(theme === 'jungle' ? 0xffffff : new THREE.Color(5.2, 2.7, 4.4), 0.09)));

  // ---------- entorno (fora da área de jogo) ----------
  const far = [];
  const around = (min, span) => { // ponto fora do quadrado do mapa
    const a = rng() * Math.PI * 2, d = min + rng() * span, c = Math.cos(a), s = Math.sin(a), k = Math.max(Math.abs(c), Math.abs(s));
    return [c / k * d, s / k * d];
  };
  const [gt, gtile, gcol] = L.chao;
  const gm = (await getTex(gt, 0)).clone();
  gm.repeat.set(700 / gtile, 700 / gtile);
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: gm, color: new THREE.Color(gcol).multiplyScalar(0.78), roughness: 1 }));
  plane.rotation.x = -quarter;
  plane.position.y = -0.03;
  plane.renderOrder = 2;
  still(plane);
  if (theme === 'city' || theme === 'night') {
    // prédios: uma única malha, com fachada texturizada
    const pos = [], nor = [], uv = [], uv1 = [], idx = [], rj = mulberry32(577); // uv1: que janelas estão acesas
    const ft = await getTex('fachada', 0);
    for (let i = 0; i < 64; i++) {
      const [x, z] = around(HALF + 16, 95);
      const w = 9 + rng() * 14, d = 9 + rng() * 14, h = 7 + Math.floor(rng() * 8) * 3.5, u0 = Math.floor(rng() * 6) / 6;
      for (const [nx, nz, L2, ax, az, bx, bz] of [[1, 0, d, 1, 1, 1, -1], [-1, 0, d, -1, -1, -1, 1], [0, 1, w, -1, 1, 1, 1], [0, -1, w, 1, -1, -1, -1]]) {
        const k = pos.length / 3, U = Math.max(1, Math.round(L2 / 3)) / 6, c0 = Math.floor(rj() * JANELAS[0]), l0 = Math.floor(rj() * JANELAS[1]);
        for (const [px, pz, y, uu] of [[ax, az, 0, 0], [bx, bz, 0, U], [bx, bz, h, U], [ax, az, h, 0]]) { pos.push(x + px * w / 2, y, z + pz * d / 2); nor.push(nx, 0, nz); uv.push(u0 + uu, y / 14); uv1.push((c0 + uu * 6) / JANELAS[0], (l0 + y / 3.5) / JANELAS[1]); }
        idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      }
      const k = pos.length / 3;
      for (const [px, pz] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { pos.push(x + px * w / 2, h, z + pz * d / 2); nor.push(0, 1, 0); uv.push(0.002, 0.002); uv1.push(0, 0); }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const pm = new THREE.MeshStandardMaterial({ map: ft, color: theme === 'night' ? 0x9aa4b8 : 0xffffff, roughness: 0.9 });
    if (theme === 'night') { g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2)); pm.emissiveMap = janelasAcesas(); pm.emissive.setHex(0xffffff); pm.emissiveIntensity = 0.9; }
    still(new THREE.Mesh(g, pm));
  } else if (theme === 'jungle') {
    for (let i = 0; i < 130; i++) { const [x, z] = around(HALF + 3, 42); far.push({ x, z, r: rng() * 6, s: 1.1 + rng() * 0.7 }); }
    jobs.push(put('arvoreLonge', far, false));
    jobs.push(put('arvoreLongeCopa', far, false, 0, leaf(0xe4ecd8, 0.012), previa(0.012)));
  } else if (theme === 'ruins') {
    for (let i = 0; i < 34; i++) { const [x, z] = around(HALF + 14, 70); const s = 2 + rng() * 3.5; far.push({ x, z, r: rng() * 6, sx: s, sy: s * (0.6 + rng() * 0.7), sz: s * 1.3 }); }
    jobs.push(put('penedo', far, false, 0xe8c896));
    const pg = new THREE.ConeGeometry(1, 1, 4, 1);
    pg.translate(0, 0.5, 0); pg.rotateY(Math.PI / 4);
    const pt = (await getTex('arenito', 0)).clone();
    pt.repeat.set(40, 14);
    const pm = new THREE.MeshStandardMaterial({ map: pt, color: 0xe6cc9c, roughness: 1, flatShading: true });
    for (const [x, z, s, h] of [[-150, -95, 66, 66], [125, -160, 50, 50], [185, 55, 76, 78], [-85, 170, 44, 42], [40, 195, 34, 32]]) {
      const p = new THREE.Mesh(pg, pm); p.scale.set(s, h, s); p.position.set(x, 0, z); still(p);
    }
  }
  await Promise.all(jobs);
  parado.updateMatrixWorld(true);
  return root;
}

// Baixa com antecedência os arquivos do mapa escolhido no menu.
export function preloadScenery(theme) {
  const L = LOOK[theme];
  if (!L) return;
  getBin(L.bin).catch(() => {}); getBin('pecas').catch(() => {});
  for (const k of ['fora', 'dentro', 'piso', 'teto', 'remate', 'chao', 'cobertura']) for (const i of [0, 1]) getTex(L[k][0], i).catch(() => {});
}
