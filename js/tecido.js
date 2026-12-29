// Tecido simulado: bandeiras das bases e partes soltas do uniforme (lenço no cinto, pontas no ombro, lenço no bolso).
// Cada pano é uma grade de pontos ligados por distâncias fixas. O vento empurra cada pedaço conforme a face
// que ele oferece, o peso o faz cair e o corpo (pernas, tronco, mochila) o desvia.
import * as THREE from 'three';
import { fabric } from './materiais.js';

const H = 1 / 60, G = 9.8;

export class Pano {
  // nx por ny pontos, largura e altura em metros; dobra: resistência a dobrar (0 a 1); voltas: ajustes por passo
  constructor(nx, ny, larg, alt, { dobra = 0.08, voltas = 5, ar = 3.2 } = {}) {
    Object.assign(this, { nx, ny, larg, alt, voltas, ar, n: nx * ny, fase: Math.random() * 20 });
    this.p = new Float32Array(this.n * 3); this.q = new Float32Array(this.n * 3); this.nor = new Float32Array(this.n * 3);
    this.presos = []; this.alvo = null; this.de = null; // pontos presos: índice, destino e de onde vêm
    const L = [], dx = larg / (nx - 1), dy = alt / (ny - 1), dd = Math.hypot(dx, dy);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = j * nx + i;
      if (i + 1 < nx) L.push([o, o + 1, dx, 1]);
      if (j + 1 < ny) L.push([o, o + nx, dy, 1]);
      if (i + 1 < nx && j + 1 < ny) L.push([o, o + nx + 1, dd, 0.35], [o + 1, o + nx, dd, 0.35]);
      if (i + 2 < nx) L.push([o, o + 2, dx * 2, dobra]);
      if (j + 2 < ny) L.push([o, o + nx * 2, dy * 2, dobra]);
    }
    this.la = Uint16Array.from(L, (l) => l[0]); this.lb = Uint16Array.from(L, (l) => l[1]);
    this.ld = Float32Array.from(L, (l) => l[2]); this.lk = Float32Array.from(L, (l) => l[3]);
  }

  // prende os pontos dados; os destinos (x, y, z de cada um, no mundo) entram a cada quadro em `mexe`
  prende(ids) {
    this.presos = ids; this.solto = new Float32Array(this.n).fill(1);
    for (const i of ids) this.solto[i] = 0;
    // ponto preso da mesma linha ou coluna e distância até ele: nenhum ponto se afasta mais do que o pano permite
    const coluna = ids.length === this.ny && ids[1] === this.nx;
    this.dono = Uint16Array.from({ length: this.n }, (_, i) => (coluna ? i - (i % this.nx) : i % this.nx));
    this.corda = Float32Array.from({ length: this.n }, (_, i) => (coluna ? (i % this.nx) / (this.nx - 1) * this.larg : Math.floor(i / this.nx) / (this.ny - 1) * this.alt));
    this.alvo = new Float32Array(ids.length * 3); this.de = new Float32Array(ids.length * 3); this.novo = true;
  }

  // pano reto, caindo dos pontos presos na direção dada; também usado depois de um salto de posição
  estende(x, y, z, ux, uz, abaixo) {
    for (let j = 0; j < this.ny; j++) for (let i = 0; i < this.nx; i++) {
      const o = (j * this.nx + i) * 3, a = i / (this.nx - 1) * this.larg, b = j / (this.ny - 1) * this.alt * abaixo;
      this.p[o] = this.q[o] = x + ux * a; this.p[o + 1] = this.q[o + 1] = y - b; this.p[o + 2] = this.q[o + 2] = z + uz * a;
    }
    this.normais();
    this.novo = false;
    this.de.set(this.alvo);
  }

  // vento: { x, z } em m/s; corpos: cápsulas [ax, ay, az, bx, by, bz, r]; chao: altura mínima
  mexe(dt, vento, corpos = null, chao = -1e9) {
    const m = Math.min(6, Math.max(1, Math.round(dt / H)));
    for (let s = 1; s <= m; s++) {
      for (let k = 0; k < this.presos.length; k++) for (let e = 0; e < 3; e++) {
        const o = this.presos[k] * 3 + e, v = this.de[k * 3 + e] + (this.alvo[k * 3 + e] - this.de[k * 3 + e]) * (s / m);
        this.p[o] = this.q[o] = v;
      }
      this.passo(Math.min(H, dt / m), vento, corpos, chao);
    }
    this.de.set(this.alvo);
    this.normais();
  }

  passo(h, vento, corpos, chao) {
    const { p, q, nor, solto, n } = this, vel = Math.hypot(vento.x, vento.z), lx = vel > 0.01 ? -vento.z / vel : 0, lz = vel > 0.01 ? vento.x / vel : 0;
    this.fase += h;
    const t = this.fase;
    for (let i = 0; i < n; i++) {
      if (!solto[i]) continue;
      const o = i * 3, x = p[o], y = p[o + 1], z = p[o + 2];
      const vx = (x - q[o]) / h, vy = (y - q[o + 1]) / h, vz = (z - q[o + 2]) / h;
      // redemoinhos que correm com o vento: é o que faz o pano tremular
      const s = (x * vento.x + z * vento.z) / (vel + 0.01), f = Math.sin(s * 3.1 - t * (2 + vel * 1.9) + y * 1.3), g = Math.sin(s * 1.3 - t * (1.1 + vel * 0.8) + y * 2.1);
      const wx = vento.x * (1 + 0.18 * g) + lx * vel * 0.34 * f, wz = vento.z * (1 + 0.18 * g) + lz * vel * 0.34 * f, wy = vel * 0.1 * g;
      const rx = wx - vx, ry = wy - vy, rz = wz - vz, R = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const a = (rx * nor[o] + ry * nor[o + 1] + rz * nor[o + 2]) * Math.min(this.ar * R, 0.5 / h), c = Math.min(0.12 * R + 0.35, 0.3 / h); // de frente e raspando
      const ax = nor[o] * a + rx * c, ay = nor[o + 1] * a + ry * c - G, az = nor[o + 2] * a + rz * c;
      q[o] = x; q[o + 1] = y; q[o + 2] = z;
      p[o] = x + (vx + ax * h) * h; p[o + 1] = y + (vy + ay * h) * h; p[o + 2] = z + (vz + az * h) * h;
    }
    const { la, lb, ld, lk } = this;
    this.limita();
    for (let v = 0; v < this.voltas; v++) {
      for (let i = 0; i < la.length; i++) {
        const k = v % 2 ? la.length - 1 - i : i; // ida e volta: a correção chega às duas pontas
        const a = la[k] * 3, b = lb[k] * 3, sa = solto[la[k]], sb = solto[lb[k]];
        if (!(sa + sb)) continue;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        const e = ((d - ld[k]) / d) * lk[k] / (sa + sb);
        p[a] += dx * e * sa; p[a + 1] += dy * e * sa; p[a + 2] += dz * e * sa;
        p[b] -= dx * e * sb; p[b + 1] -= dy * e * sb; p[b + 2] -= dz * e * sb;
      }
      if (corpos && (v === this.voltas - 1 || v % 5 === 1)) this.desvia(corpos);
    }
    for (let i = 0; i < n; i++) if (solto[i] && p[i * 3 + 1] < chao) { const o = i * 3; p[o + 1] = chao; q[o] = p[o]; q[o + 2] = p[o + 2]; }
  }

  limita() {
    const { p, solto, dono, corda, n } = this;
    for (let i = 0; i < n; i++) {
      if (!solto[i]) continue;
      const o = i * 3, a = dono[i] * 3, dx = p[o] - p[a], dy = p[o + 1] - p[a + 1], dz = p[o + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d <= corda[i]) continue;
      const k = corda[i] / d;
      p[o] = p[a] + dx * k; p[o + 1] = p[a + 1] + dy * k; p[o + 2] = p[a + 2] + dz * k;
    }
  }

  desvia(corpos) {
    const { p, q, solto, n } = this;
    for (const c of corpos) {
      const bx = c[3] - c[0], by = c[4] - c[1], bz = c[5] - c[2], bb = bx * bx + by * by + bz * bz || 1e-6, r = c[6];
      for (let i = 0; i < n; i++) {
        if (!solto[i]) continue;
        const o = i * 3, k = Math.max(0, Math.min(1, ((p[o] - c[0]) * bx + (p[o + 1] - c[1]) * by + (p[o + 2] - c[2]) * bz) / bb));
        const dx = p[o] - c[0] - bx * k, dy = p[o + 1] - c[1] - by * k, dz = p[o + 2] - c[2] - bz * k, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= r * r || d2 < 1e-9) continue;
        const e = r / Math.sqrt(d2) - 1;
        p[o] += dx * e; p[o + 1] += dy * e; p[o + 2] += dz * e;
        q[o] += (p[o] - q[o]) * 0.25; q[o + 1] += (p[o + 1] - q[o + 1]) * 0.25; q[o + 2] += (p[o + 2] - q[o + 2]) * 0.25; // atrito
      }
    }
  }

  normais() {
    const { nx, ny, p, nor } = this;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = (j * nx + i) * 3, l = (j * nx + Math.max(0, i - 1)) * 3, r = (j * nx + Math.min(nx - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * nx + i) * 3, d = (Math.min(ny - 1, j + 1) * nx + i) * 3;
      const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[u] - p[d], by = p[u + 1] - p[d + 1], bz = p[u + 2] - p[d + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, L = Math.sqrt(x * x + y * y + z * z) || 1;
      nor[o] = x / L; nor[o + 1] = y / L; nor[o + 2] = z / L;
    }
  }
}

// Uma malha só para vários panos do mesmo dono; os vértices ficam em relação a `origem`.
class Malha extends THREE.Mesh {
  constructor(panos, material, raio) {
    const g = new THREE.BufferGeometry(), n = panos.reduce((s, c) => s + c.n, 0), uv = [], ix = [];
    let b = 0;
    for (const c of panos) {
      for (let j = 0; j < c.ny; j++) for (let i = 0; i < c.nx; i++) uv.push(c.uv ? c.uv[0] + c.uv[2] * i / (c.nx - 1) : i / (c.nx - 1), c.uv ? c.uv[1] + c.uv[3] * (1 - j / (c.ny - 1)) : 1 - j / (c.ny - 1));
      for (let j = 0; j < c.ny - 1; j++) for (let i = 0; i < c.nx - 1; i++) { const o = b + j * c.nx + i; ix.push(o, o + c.nx, o + 1, o + 1, o + c.nx, o + c.nx + 1); }
      b += c.n;
    }
    for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(ix);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), raio);
    super(g, material);
    this.panos = panos; this.castShadow = this.receiveShadow = true;
    this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
  }

  copia(x, y, z) {
    const P = this.geometry.attributes.position, N = this.geometry.attributes.normal;
    let o = 0;
    for (const c of this.panos) {
      for (let i = 0; i < c.p.length; i += 3, o += 3) { P.array[o] = c.p[i] - x; P.array[o + 1] = c.p[i + 1] - y; P.array[o + 2] = c.p[i + 2] - z; }
      N.array.set(c.nor, o - c.p.length);
    }
    P.needsUpdate = N.needsUpdate = true;
    this.matrixWorld.makeTranslation(x, y, z);
  }
}

const texturas = new Map();
function tela(chave, w, h, pinta) {
  if (texturas.has(chave)) return texturas.get(chave);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  pinta(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texturas.set(chave, t);
  return t;
}
const materiais = new Map();
const tecido = (chave, w, h, pinta) => {
  if (!materiais.has(chave)) materiais.set(chave, fabric(new THREE.MeshStandardMaterial({ map: tela(chave, w, h, pinta), side: THREE.DoubleSide }), true));
  return materiais.get(chave);
};

// ---------- bandeiras das bases ----------
const MASTRO = 8.4, B_LARG = 2.7, B_ALT = 1.75;
function pintaBandeira(letra, cor) {
  return (x, w, h) => {
    x.fillStyle = cor; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(0,0,0,0.78)'; x.beginPath(); x.moveTo(0, 0); x.lineTo(w * 0.4, h / 2); x.lineTo(0, h); x.fill(); // triângulo junto ao mastro
    x.fillStyle = '#fff'; x.beginPath(); x.moveTo(w * 0.4, h / 2); x.lineTo(0, 0); x.lineTo(w * 0.05, 0); x.lineTo(w * 0.45, h / 2); x.lineTo(w * 0.05, h); x.lineTo(0, h); x.fill();
    x.font = `bold ${h * 0.72}px "Chakra Petch", "Arial Narrow", sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(letra, w * 0.71, h * 0.54);
    x.globalAlpha = 0.07; x.fillStyle = '#000'; for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h); for (let i = 0; i < h; i += 4) x.fillRect(0, i, w, 1); // trama
  };
}
// Mesma interface da biruta (js/wind.js): a partida a atualiza com o vento que desvia os tiros.
export class Bandeira {
  constructor(scene, { x, z, letra, cor }) {
    this.root = new THREE.Group(); this.root.position.set(x, 0, z);
    const metal = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.45, metalness: 0.7 });
    const mastro = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, MASTRO, 10).translate(0, MASTRO / 2, 0), metal);
    mastro.castShadow = true;
    this.root.add(mastro, new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8).translate(0, MASTRO + 0.05, 0), metal));
    const c = this.pano = new Pano(17, 11, B_LARG, B_ALT, { dobra: 0.12, voltas: 9, ar: 2 });
    // costurada no mastro pela borda inteira
    c.prende(Array.from({ length: c.ny }, (_, j) => j * c.nx));
    c.alvo.set(Array.from({ length: c.ny }, (_, j) => [x, MASTRO - 0.12 - j / (c.ny - 1) * B_ALT, z]).flat());
    c.estende(x, MASTRO - 0.12, z, 0.8, 0.6, 1);
    this.malha = new Malha([c], tecido(`bandeira${letra}${cor}`, 384, 256, pintaBandeira(letra, cor)), 3);
    this.malha.name = 'bandeira';
    this.root.add(this.malha);
    this.v = { x: 0, z: 0 };
    scene.add(this.root);
  }

  update(dt, wind) {
    if (!(dt > 0)) return;
    const { x, z } = this.root.position;
    wind.vector(this.v);
    const k = 1.25 * Math.min(1, 14 / (wind.speed + 0.01)); this.v.x *= k; this.v.z *= k; // no alto do mastro venta mais que no chão
    this.pano.mexe(dt, this.v);
    this.malha.copia(x, MASTRO - 1, z);
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.root.children[0].material.dispose();
  }
}

// ---------- partes soltas do uniforme ----------
const lenco = (cor, traco) => tecido(`lenco${cor}`, 64, 128, (x, w, h) => {
  x.fillStyle = cor; x.fillRect(0, 0, w, h);
  x.fillStyle = traco;
  for (let j = 0; j < 16; j++) for (let i = 0; i < 8; i++) if ((i + j) % 2) x.fillRect(i * 8 + 2, j * 8 + 2, 5, 5);
  x.fillRect(0, h - 10, w, 3); x.fillRect(0, h - 5, w, 2);
});
// osso, ponto de amarração no corpo em repouso, largura, comprimento, colunas, linhas, inclinação da borda presa
const PECAS = {
  farda: { cor: ['#c9a96a', '#5a3b22'], panos: [['pel', -0.035, 0.965, 0.262, 0.2, 0.4, 4, 8, 0.3], ['upp', 0.045, 1.475, 0.175, 0.07, 0.4, 2, 8, 0.1], ['upp', 0.105, 1.475, 0.15, 0.06, 0.31, 2, 7, -0.2]] },
  crim: { cor: ['#c1271c', '#f2e6d0'], panos: [['pel', 0.075, 0.9, 0.215, 0.15, 0.36, 3, 8, 0.2]] },
};
const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _M = new THREE.Matrix4();

// Vento que chega aos corpos; `coberto` diz se há teto acima do ponto (preenchidos pela partida).
export const ar = { x: 0, z: 0, coberto: null };

export class Solto {
  constructor(m) {
    const kit = PECAS[m.kind === 'crim' ? 'crim' : 'farda'], [cor, traco] = m.kind === 'swat' ? ['#2b3038', '#8b949e'] : kit.cor;
    this.m = m;
    this.itens = kit.panos.map(([osso, x, y, z, w, h, nx, ny, giro], k) => {
      const c = new Pano(nx, ny, w, h, { dobra: 0.1, voltas: 7, ar: 1.5 });
      c.uv = [0.13 * k, 0, Math.min(1, w / 0.2), Math.min(1, h / 0.4)];
      c.prende(Array.from({ length: nx }, (_, i) => i));
      const pts = Array.from({ length: nx }, (_, i) => new THREE.Vector3(x + (i / (nx - 1) - 0.5) * w * Math.cos(giro), y, z - (i / (nx - 1) - 0.5) * w * Math.sin(giro)));
      return { osso, pts, c };
    });
    // o corpo que desvia o pano: tronco, quadril, coxas e canelas, com folga da roupa; e a mochila
    this.zonas = m.zones.filter((z) => z[1] !== 'head' && !z[1].startsWith('ft')).map((z) => [...z.slice(1, 4), z[4] + (z[1] === 'upp' ? 0.012 : 0.022)]);
    if (m.kind === 'soldado' && !(m.look.swat && !m.hero)) this.zonas.push(['upp', new THREE.Vector3(-0.15, 1.24, 0.17), new THREE.Vector3(-0.15, 1.43, 0.16), 0.145]);
    this.corpos = this.zonas.map(() => new Float32Array(7));
    this.malha = new Malha(this.itens.map((i) => i.c), lenco(cor, traco), 1.1);
    this.malha.name = 'solto';
    m.root.add(this.malha);
    this.v = { x: 0, z: 0 }; this.abrigo = 0; this.olha = Math.random() * 0.4;
  }

  leva(osso, p, out) {
    const { b, rest } = this.m;
    return out.copy(p).sub(rest[osso]).applyQuaternion(b[osso].quaternion).add(b[osso].position).applyMatrix4(_M);
  }

  step(dt, c, longe) {
    const m = this.m, L = this.malha;
    L.visible = longe < 34; L.castShadow = longe < 14;
    if (!L.visible) { this.itens.forEach((i) => { i.c.novo = true; }); return; }
    if (!c.alive && this.parado > 3) return; // no chão, depois de assentar
    this.parado = c.alive ? 0 : (this.parado || 0) + dt;
    if (!(dt > 0)) dt = this.itens[0].c.novo ? H : 0;
    if (!dt) return;
    m.root.updateMatrix(); m.body.updateMatrix();
    _M.copy(m.root.matrix); if (m.root.parent) { m.root.parent.updateWorldMatrix(true, false); _M.premultiply(m.root.parent.matrixWorld); }
    _M.multiply(m.body.matrix);
    this.zonas.forEach(([osso, a, b, r], k) => { this.leva(osso, a, _a); this.leva(osso, b, _b); this.corpos[k].set([_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, r]); });
    this.olha -= dt;
    if (this.olha < 0) { this.olha = 0.4; this.teto = ar.coberto && ar.coberto(c.pos.x, c.pos.y + 1.9, c.pos.z) ? 1 : 0; }
    this.abrigo += ((this.teto || 0) - this.abrigo) * Math.min(1, dt * 3);
    const k = 0.75 * (1 - 0.9 * this.abrigo); // dentro das salas quase não venta
    this.v.x = ar.x * k; this.v.z = ar.z * k;
    for (const { osso, pts, c: pano } of this.itens) {
      pts.forEach((p, i) => { this.leva(osso, p, _p); pano.alvo[i * 3] = _p.x; pano.alvo[i * 3 + 1] = Math.max(_p.y, c.pos.y + 0.02); pano.alvo[i * 3 + 2] = _p.z; });
      const A = pano.alvo, D = pano.de, e = A.length - 3;
      if (pano.novo || Math.hypot(A[0] - D[0], A[1] - D[1], A[2] - D[2]) > 1.2) { // nasceu, voltou à vista ou mudou de lugar
        const l = Math.hypot(A[e] - A[0], A[e + 2] - A[2]) || 1;
        pano.estende(A[0], A[1], A[2], (A[e] - A[0]) / l, (A[e + 2] - A[2]) / l, 1);
        for (let i = 0; i < 12; i++) pano.passo(H, this.v, this.corpos, c.pos.y + 0.015);
      }
      pano.mexe(dt, this.v, this.corpos, c.pos.y + 0.015);
    }
    L.copia(c.pos.x, c.pos.y + 1, c.pos.z);
  }
}
