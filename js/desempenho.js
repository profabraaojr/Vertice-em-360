// Desempenho sem perda de aparência: sombra do cenário guardada, peças repetidas desenhadas só quando
// a câmera as vê (e em versão leve de longe) e folhagem que não pinta o que ficará coberto.
import * as THREE from 'three';
import { followWorld } from './materiais.js';

export const SOMBRA = 6; // camada do que só projeta sombra e não aparece na tela

/*
 * O cenário não se mexe, então a sombra dele só precisa ser desenhada quando a área coberta muda de lugar.
 * Ela fica guardada num segundo mapa; nos outros quadros, é copiada e só o que se move entra por cima.
 * O resultado é o mesmo mapa de sombras de antes. sun.userData.parado: grupo com o que fica parado.
 */
export function guardaSombra(r) {
  const S = r.shadowMap, desenha = S.render, gl = r.getContext(), quadro = (t) => r.properties.get(t).__webglFramebuffer;
  S.render = (luzes, cena, cam) => {
    if (!S.needsUpdate && !S.autoUpdate) return;
    const sol = luzes.length === 1 ? luzes[0] : null, parado = sol && sol.userData.parado;
    if (!parado) { desenha.call(S, luzes, cena, cam); return; }
    const sh = sol.shadow, c = sh.camera, p = sol.position, n = sh.mapSize.x, g = sol.userData.guardado ||= { mapa: null, chave: '' };
    const chave = `${p.x.toFixed(4)} ${p.y.toFixed(4)} ${p.z.toFixed(4)} ${c.right} ${n} ${parado.uuid}`;
    const vivo = sh.map;
    if (g.chave !== chave || !g.mapa) {
      if (g.mapa && g.mapa.width !== n) { g.mapa.dispose(); g.mapa = null; }
      sh.map = g.mapa;
      desenha.call(S, luzes, parado, cam);
      g.mapa = sh.map; sh.map = vivo; g.chave = chave;
      S.needsUpdate = true;
    }
    const limpa = r.clear;
    r.clear = () => {
      // o mapa da vez já está aberto para escrita; a leitura volta a ele no fim, como o three.js espera
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, quadro(g.mapa));
      gl.blitFramebuffer(0, 0, n, n, 0, 0, n, n, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, quadro(sh.map));
    };
    try { desenha.call(S, luzes, cena, cam); } finally { r.clear = limpa; }
  };
}
export function soltaSombra(sol) {
  const g = sol.userData.guardado;
  if (g && g.mapa) g.mapa.dispose();
  sol.userData.guardado = sol.userData.parado = null;
}

// Um corpo tem de 6 a 12 peças, e cada uma era desenhada de novo no mapa de sombras. Aqui elas viram uma
// malha só (na versão leve), que apenas projeta sombra. partes: geometrias com os mesmos ossos.
const vultos = new Map(), semCor = new THREE.MeshStandardMaterial();
export function vulto(partes) {
  const chave = partes.map((g) => g.uuid).join();
  if (vultos.has(chave)) return vultos.get(chave);
  let nv = 0, ni = 0;
  for (const g of partes) { nv += g.attributes.position.count; ni += g.index.count; }
  const g = new THREE.BufferGeometry(), I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni);
  const A = { position: new Float32Array(nv * 3), normal: new Int8Array(nv * 3), skinIndex: new Uint8Array(nv * 4), skinWeight: new Uint8Array(nv * 4) };
  let v = 0, i = 0;
  for (const p of partes) {
    for (const k of Object.keys(A)) A[k].set(p.attributes[k].array, v * p.attributes[k].itemSize);
    for (const x of p.index.array) I[i++] = x + v;
    v += p.attributes.position.count;
  }
  for (const k of Object.keys(A)) g.setAttribute(k, new THREE.BufferAttribute(A[k], k === 'position' || k === 'normal' ? 3 : 4, k === 'normal' || k === 'skinWeight'));
  g.setIndex(new THREE.BufferAttribute(I, 1));
  g.boundingSphere = partes[0].boundingSphere;
  vultos.set(chave, g);
  return g;
}
export function malhaVulto(partes, esqueleto) {
  const s = new THREE.SkinnedMesh(vulto(partes), semCor);
  s.boundingSphere = s.geometry.boundingSphere;
  s.bind(esqueleto, new THREE.Matrix4());
  s.castShadow = true; s.name = 'vulto'; s.userData.semCalor = true;
  s.layers.set(SOMBRA);
  return s;
}

// A arma na mão dos outros tem perto de dez peças, uma por material. De longe vale uma malha só: a cor, a
// aspereza e o brilho de cada peça vão nos vértices. As partes com desenho (pinturas, fitas) seguem à parte.
const armas = new Map();
let liga = null;
function ligaMat() {
  if (liga) return liga;
  liga = followWorld(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }));
  liga.onBeforeCompile = (s) => {
    s.vertexShader = `attribute vec4 liga; varying vec4 vLiga;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiga = liga;');
    s.fragmentShader = `varying vec4 vLiga;\n${s.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vLiga.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLiga.y;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vLiga.w; diffuseColor.rgb *= step(vLiga.w, 0.0);')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n#ifdef USE_ENVMAP\nradiance *= vLiga.z; iblIrradiance *= vLiga.z;\n#endif');
  };
  liga.customProgramCacheKey = () => 'liga';
  return liga;
}
// arma: o que buildGun devolve; chave: identifica modelo e acessórios. Devolve { malha, pecas } ou null.
export function armaLeve(arma, chave) {
  const g = arma.group, pecas = [], sombra = [];
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    if (!o.isMesh) return;
    for (let q = o; q !== g; q = q.parent) if (q === arma.rocket) return;
    const m = o.material;
    if (m.transparent) return;
    sombra.push(o);
    if (m.isMeshBasicMaterial || (m.isMeshStandardMaterial && !m.map && !m.emissiveMap && m.side === THREE.FrontSide && (m.onBeforeCompile === THREE.Material.prototype.onBeforeCompile))) pecas.push(o);
  });
  if (pecas.length < 2) return null;
  if (!armas.has(chave)) {
    let n = 0;
    for (const o of pecas) n += o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), L = new Float32Array(n * 4), inv = g.matrixWorld.clone().invert(), v = new THREE.Vector3(), M = new THREE.Matrix4(), R = new THREE.Matrix3();
    let k = 0;
    for (const o of pecas) {
      const s = o.geometry, m = o.material, t = s.index ? s.index.array : null, qt = t ? t.length : s.attributes.position.count, brilha = m.emissive && m.emissive.getHex() ? m.emissiveIntensity : 0;
      R.getNormalMatrix(M.multiplyMatrices(inv, o.matrixWorld));
      const cor = brilha ? m.emissive : m.color, dados = m.isMeshBasicMaterial ? [1, 0, 0, 0] : [m.roughness * (m.roughnessMap ? 0.58 : 1), m.metalness, m.envMapIntensity, brilha];
      for (let i = 0; i < qt; i++, k++) {
        const a = t ? t[i] : i;
        v.fromBufferAttribute(s.attributes.position, a).applyMatrix4(M).toArray(P, k * 3);
        v.fromBufferAttribute(s.attributes.normal, a).applyMatrix3(R).normalize().toArray(N, k * 3);
        cor.toArray(C, k * 3); L.set(dados, k * 4);
      }
    }
    const h = new THREE.BufferGeometry();
    for (const [nome, d, t] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['liga', L, 4]]) h.setAttribute(nome, new THREE.BufferAttribute(d, t));
    h.computeBoundingSphere();
    armas.set(chave, h);
  }
  const malha = new THREE.Mesh(armas.get(chave), ligaMat());
  malha.name = 'armaLeve'; malha.castShadow = true;
  malha.layers.set(SOMBRA); // de perto só faz a sombra; de longe também aparece
  for (const o of pecas) o.castShadow = false;
  g.add(malha);
  return { malha, pecas };
}

const LEVE = 15; // metros a partir dos quais a versão leve basta (a luneta aproxima e conta como distância menor)
const _f = new THREE.Frustum(), _m = new THREE.Matrix4(), _v = new THREE.Vector3();

/*
 * Peças repetidas. A lista do que aparece é refeita quando a câmera anda ou gira um pouco, com folga
 * nas bordas para nada sumir no meio-tempo; as mais próximas vão primeiro e escondem as de trás.
 */
export class Lotes {
  constructor() { this.itens = []; this.pos = new THREE.Vector3(1e9, 0, 0); this.dir = new THREE.Vector3(); this.fov = this.asp = 0; this.total = this.vistos = this.refeitas = 0; this.leve = LEVE; }

  // inst: InstancedMesh com todas as peças; leve: geometria de longe; previa: material que só marca a profundidade
  junta(inst, leve = null, previa = null) {
    const n = inst.count, M = inst.instanceMatrix.array.slice(), C = inst.instanceColor ? inst.instanceColor.array.slice() : null;
    inst.geometry.computeBoundingSphere();
    const e = inst.geometry.boundingSphere, B = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      _m.fromArray(M, i * 16);
      _v.copy(e.center).applyMatrix4(_m).toArray(B, i * 4);
      B[i * 4 + 3] = e.radius * _m.getMaxScaleOnAxis();
    }
    const alvo = (o) => { o.frustumCulled = false; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (o.instanceColor) o.instanceColor.setUsage(THREE.DynamicDrawUsage); return { o, n: 0 }; };
    const perto = alvo(inst), extras = [];
    let longe = null;
    if (leve) {
      const o = new THREE.InstancedMesh(leve, inst.material, n);
      if (C) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      o.count = 0; o.name = inst.name; o.receiveShadow = inst.receiveShadow;
      longe = alvo(o); extras.push(o);
    }
    let antes = null;
    if (previa) {
      antes = new THREE.InstancedMesh(inst.geometry, previa, n);
      antes.count = 0; antes.instanceMatrix = inst.instanceMatrix; antes.frustumCulled = false; antes.renderOrder = -1; antes.name = `${inst.name}Previa`;
      extras.push(antes);
    }
    this.itens.push({ n, M, C, B, perto, longe, antes, D: new Float32Array(n), ord: [] });
    this.total += n;
    return extras;
  }

  tick(cam) {
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements, p = _v.setFromMatrixPosition(cam.matrixWorld), dx = -e[8], dy = -e[9], dz = -e[10];
    if (p.distanceToSquared(this.pos) < 0.49 && dx * this.dir.x + dy * this.dir.y + dz * this.dir.z > 0.9962 && Math.abs(cam.fov / this.fov - 1) < 0.02 && cam.aspect === this.asp) return;
    this.pos.copy(p); this.dir.set(dx, dy, dz); this.fov = cam.fov; this.asp = cam.aspect;
    _f.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
    const zoom = Math.tan((cam.fov * Math.PI) / 360) / 0.7, P = _f.planes;
    this.vistos = 0; this.refeitas++;
    for (const t of this.itens) {
      const { B, D, M, C, ord, perto, longe } = t;
      ord.length = 0;
      for (let i = 0; i < t.n; i++) {
        const x = B[i * 4], y = B[i * 4 + 1], z = B[i * 4 + 2], d = Math.sqrt((x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2);
        const folga = -(B[i * 4 + 3] + 0.75 + d * 0.11); // 0,7 m e 5 graus de câmera, mais o zoom
        let k = 0;
        while (k < 6 && P[k].normal.x * x + P[k].normal.y * y + P[k].normal.z * z + P[k].constant >= folga) k++;
        if (k < 6) continue;
        D[i] = d; ord.push(i);
      }
      ord.sort((a, b) => D[a] - D[b]);
      perto.n = 0; if (longe) longe.n = 0;
      for (const i of ord) {
        const a = longe && D[i] * zoom > this.leve ? longe : perto, k = a.n++, X = a.o.instanceMatrix.array;
        for (let j = 0; j < 16; j++) X[k * 16 + j] = M[i * 16 + j];
        if (C) { const Y = a.o.instanceColor.array; for (let j = 0; j < 3; j++) Y[k * 3 + j] = C[i * 3 + j]; }
      }
      for (const a of longe ? [perto, longe] : [perto]) {
        a.o.count = a.n; a.o.visible = a.n > 0; this.vistos += a.n;
        if (!a.n) continue;
        for (const [b, s] of [[a.o.instanceMatrix, 16], [a.o.instanceColor, 3]]) if (b) { b.clearUpdateRanges(); b.addUpdateRange(0, a.n * s); b.needsUpdate = true; }
      }
      if (t.antes) { t.antes.count = perto.n; t.antes.visible = perto.n > 0; }
    }
  }
}
