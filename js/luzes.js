// Luzes que emitem a própria luz: letreiros, luminárias, lanternas, tochas, placas de saída e janelas acesas.
// Cada peça tem um mapa emissivo (só o tubo, a letra ou o vidro brilha) e entra num mapa de luz do chão ao teto,
// calculado uma vez ao montar o mapa: a luz chega às paredes, ao piso e aos corpos sem criar lâmpadas novas no motor.
import * as THREE from 'three';
import { mulberry32 } from './utils.js';

// ---------- mapa de luz ----------
const CEL = 0.5, ALCANCE = 12, TOPO = 40; // metro por ponto · distância máxima de uma peça · luz que satura o ponto
const vazio = () => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; };
const APAGADO = [vazio(), vazio()];
// compartilhado por todas as superfícies e corpos; uLuzK: 1/largura do mapa e ligado/desligado
export const luzLocal = { uLuzCor: { value: APAGADO[0] }, uLuzDir: { value: APAGADO[1] }, uLuzK: { value: new THREE.Vector2(0, 0) } };
let atual = null;
// Só vale enquanto a cena do mapa é desenhada (os corpos também aparecem nas telas de perfil e arsenal).
export const acende = (on) => { luzLocal.uLuzK.value.y = on && atual ? 1 : 0; };

// Ponto do material em que a luz entra. O mapa guarda a cor somada e a posição média de quem ilumina ali.
export function recebeLuz(s) {
  Object.assign(s.uniforms, luzLocal);
  s.fragmentShader = `uniform sampler2D uLuzCor; uniform sampler2D uLuzDir; uniform vec2 uLuzK;\n${s.fragmentShader}`.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
    if (uLuzK.y > 0.5) {
      mat3 paraMundo = transpose(mat3(viewMatrix));
      vec3 pL = cameraPosition - paraMundo * vViewPosition, nL = paraMundo * normal;
      vec2 uvL = (pL.xz + normalize(nL + 1e-4).xz * 0.3) * uLuzK.x + 0.5;
      vec3 cL = texture2D(uLuzCor, uvL).rgb;
      vec3 vL = texture2D(uLuzDir, uvL).xyz * vec3(${(ALCANCE * 2).toFixed(1)}, 6.0, ${(ALCANCE * 2).toFixed(1)}) - vec3(${ALCANCE.toFixed(1)}, pL.y, ${ALCANCE.toFixed(1)});
      float hL = dot(vL.xz, vL.xz) + 1.0;
      cL *= cL * ${TOPO.toFixed(1)} * hL / (hL + vL.y * vL.y) * (0.2 + 0.8 * max(dot(nL, normalize(vL)), 0.0)) * (1.0 - smoothstep(5.05, 5.3, pL.y));
      reflectedLight.directDiffuse += cL * BRDF_Lambert(material.diffuseColor);
    }`);
}

// fontes: { x, y, z, cor, i (candelas), r (alcance) }; passa(x, z): quanto de luz atravessa aquele ponto da planta (0 a 1)
export function mapaDeLuz(fontes, half, passa) {
  const n = Math.round((half * 2) / CEL), cor = new Float32Array(n * n * 3), dir = new Float32Array(n * n * 4), c = new THREE.Color();
  for (const f of fontes) {
    c.set(f.cor);
    const R = Math.min(ALCANCE, f.r), i0 = Math.max(0, Math.floor((f.x - R + half) / CEL)), i1 = Math.min(n - 1, Math.floor((f.x + R + half) / CEL));
    const j0 = Math.max(0, Math.floor((f.z - R + half) / CEL)), j1 = Math.min(n - 1, Math.floor((f.z + R + half) / CEL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * CEL - half, z = (j + 0.5) * CEL - half, dx = f.x - x, dz = f.z - z, d2 = dx * dx + dz * dz, d = Math.sqrt(d2);
      if (d >= R) continue;
      let t = passa(x, z);
      for (let k = 1, m = Math.ceil(d / 0.5); k < m && t > 0; k++) t = Math.min(t, passa(x + (dx * k) / m, z + (dz * k) / m));
      if (t <= 0) continue;
      const w = 1 - (d / R) ** 4, e = (f.i * t * w * w) / (d2 + 1), o = j * n + i;
      cor[o * 3] += c.r * e; cor[o * 3 + 1] += c.g * e; cor[o * 3 + 2] += c.b * e;
      dir[o * 4] += dx * e; dir[o * 4 + 1] += f.y * e; dir[o * 4 + 2] += dz * e; dir[o * 4 + 3] += e;
    }
  }
  const a = new Uint8Array(n * n * 4), b = new Uint8Array(n * n * 4), byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i;
    let q = [o];
    // dentro da parede vale a média dos pontos vizinhos: a borda não escurece nem deixa a luz passar para o outro lado
    if (!dir[o * 4 + 3]) { q = []; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const I = i + x, J = j + y; if (I >= 0 && J >= 0 && I < n && J < n && dir[(J * n + I) * 4 + 3]) q.push(J * n + I); } }
    let e = 0; const s = [0, 0, 0], v = [0, 0, 0];
    for (const p of q) { e += dir[p * 4 + 3]; for (let k = 0; k < 3; k++) { s[k] += cor[p * 3 + k]; v[k] += dir[p * 4 + k]; } }
    if (!e) { b[o * 4] = b[o * 4 + 2] = 128; continue; }
    for (let k = 0; k < 3; k++) a[o * 4 + k] = byte(Math.sqrt(s[k] / q.length / TOPO));
    b[o * 4] = byte(v[0] / e / (ALCANCE * 2) + 0.5); b[o * 4 + 1] = byte(v[1] / e / 6); b[o * 4 + 2] = byte(v[2] / e / (ALCANCE * 2) + 0.5);
  }
  const tex = (d) => { const t = new THREE.DataTexture(d, n, n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const par = [tex(a), tex(b)];
  atual = par;
  luzLocal.uLuzCor.value = par[0]; luzLocal.uLuzDir.value = par[1]; luzLocal.uLuzK.value.set(1 / (half * 2), 1);
  return { cor: a, dir: b, n, dispose() {
    par.forEach((t) => t.dispose());
    if (atual !== par) return;
    atual = null; luzLocal.uLuzCor.value = APAGADO[0]; luzLocal.uLuzDir.value = APAGADO[1]; acende(false);
  } };
}

// ---------- desenhos ----------
const FONTE = '"Chakra Petch", "Arial Narrow", sans-serif';
function tela(w, h, pinta) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  pinta(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
// Uma textura para a peça apagada e outra só com o que brilha.
const material = (w, h, corpo, brilho, k, o = {}) => new THREE.MeshStandardMaterial({
  map: tela(w, h, corpo), emissiveMap: tela(w, h, (x) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); brilho(x, w, h); }),
  emissive: 0xffffff, emissiveIntensity: k, roughness: 0.55, ...o,
});
const hexa = (n) => `#${new THREE.Color(n).getHexString()}`;

// Letra de néon: tubo claro no miolo, cor em volta e um halo sobre o painel.
function neon(x, texto, cx, cy, px, cor, max) {
  x.font = `bold ${px}px ${FONTE}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.strokeStyle = cor; x.shadowColor = cor;
  for (const [b, w, a] of [[34, 7, 0.55], [14, 6, 1], [0, 5, 1]]) { x.shadowBlur = b; x.lineWidth = w * px / 92; x.globalAlpha = a; x.strokeText(texto, cx, cy, max); }
  x.shadowBlur = 0; x.lineWidth = 1.6 * px / 92; x.strokeStyle = 'rgba(255,255,255,0.75)'; x.strokeText(texto, cx, cy, max);
}
export function letreiro(texto, sub, cor) {
  const painel = (x, w, h) => {
    x.fillStyle = '#14161a'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#3a3e45'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8);
    x.fillStyle = '#4c5058'; for (const [a, b] of [[16, 16], [w - 16, 16], [16, h - 16], [w - 16, h - 16]]) { x.beginPath(); x.arc(a, b, 4, 0, 7); x.fill(); }
    x.font = `bold 92px ${FONTE}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeStyle = '#5b5f66'; x.lineWidth = 6; x.strokeText(texto, w / 2, 66, w - 50);
  };
  const m = new THREE.Mesh(faces(new THREE.BoxGeometry(4, 1.25, 0.12), [4]), material(512, 160, painel, (x, w) => {
    neon(x, texto, w / 2, 66, 92, cor, w - 50);
    if (sub) neon(x, sub, w / 2, 130, 30, '#ffd27a', w - 80);
  }, 1.9));
  m.name = 'letreiro';
  return m;
}
export function placaBase(letra, cor) {
  const m = new THREE.Mesh(faces(new THREE.BoxGeometry(0.95, 0.95, 0.16), [0, 1, 4, 5]), material(192, 192,
    (x, w, h) => { x.fillStyle = '#15171b'; x.fillRect(0, 0, w, h); x.strokeStyle = '#444952'; x.lineWidth = 8; x.strokeRect(4, 4, w - 8, h - 8); },
    (x, w, h) => { neon(x, letra, w / 2, h / 2 + 6, 132, cor, w); }, 1.9));
  m.name = 'placaBase';
  return m;
}

// Só as faces indicadas usam o desenho; as outras ficam com o canto escuro da textura. Ordem: +x -x +y -y +z -z.
function faces(g, acesas) {
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) if (!acesas.includes(f)) for (let i = 0; i < 4; i++) uv.setXY(f * 4 + i, 0.01, 0.01);
  return g;
}
function junta(lista) {
  const p = [], n = [], u = [], ix = [];
  for (const g of lista) {
    const b = p.length / 3;
    p.push(...g.attributes.position.array); n.push(...g.attributes.normal.array); u.push(...g.attributes.uv.array);
    for (const i of g.index.array) ix.push(i + b);
    g.dispose();
  }
  const r = new THREE.BufferGeometry();
  r.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); r.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
  r.setIndex(ix);
  return r;
}
const haste = (h, x, y, z) => faces(new THREE.BoxGeometry(0.02, h, 0.02), []).translate(x, y + h / 2, z);

// Luminária de dois tubos, pendurada por duas hastes. A origem é o fundo da calha.
const calha = (hastes = true) => junta([faces(new THREE.BoxGeometry(1.7, 0.1, 0.36), [3]).translate(0, 0.05, 0), ...(hastes ? [haste(0.42, -0.6, 0.1, 0), haste(0.42, 0.6, 0.1, 0)] : [])]);
const tubos = (brilho) => material(256, 64,
  (x, w, h) => { x.fillStyle = '#3c4046'; x.fillRect(0, 0, w, h); x.fillStyle = '#a9adb0'; x.fillRect(5, 5, w - 10, h - 10); x.fillStyle = '#f4f2ea'; for (const y of [15, 39]) x.fillRect(14, y, w - 28, 10); },
  (x, w, h) => {
    const c = hexa(brilho);
    x.globalAlpha = 0.3; x.fillStyle = c; x.fillRect(5, 5, w - 10, h - 10); x.globalAlpha = 1;
    for (const y of [15, 39]) { x.shadowColor = c; x.shadowBlur = 10; x.fillStyle = c; x.fillRect(14, y, w - 28, 10); x.shadowBlur = 0; x.fillStyle = '#fffaf0'; x.fillRect(20, y + 3, w - 40, 4); }
  }, 2.4);

// Lanterna de vidro com armação; pendurada na corda ou presa à parede por um braço. A origem é o meio do vidro.
const lanterna = (corda) => junta([
  faces(new THREE.BoxGeometry(0.24, 0.32, 0.24), [0, 1, 4, 5]),
  faces(new THREE.BoxGeometry(0.32, 0.05, 0.32), []).translate(0, 0.185, 0), faces(new THREE.BoxGeometry(0.18, 0.06, 0.18), []).translate(0, 0.24, 0), faces(new THREE.BoxGeometry(0.3, 0.05, 0.3), []).translate(0, -0.185, 0),
  corda ? haste(corda, 0, 0.26, 0) : faces(new THREE.BoxGeometry(0.05, 0.05, 0.34), []).translate(0, 0.28, -0.17),
]);
const vidro = (brilho) => material(64, 96,
  (x, w, h) => { x.fillStyle = '#2a2520'; x.fillRect(0, 0, w, h); x.fillStyle = '#c9b88f'; x.fillRect(6, 6, 24, h - 12); x.fillRect(34, 6, 24, h - 12); },
  (x, w, h) => {
    const g = x.createRadialGradient(w / 2, h * 0.58, 2, w / 2, h * 0.58, h * 0.55);
    g.addColorStop(0, '#fff4d8'); g.addColorStop(0.3, hexa(brilho)); g.addColorStop(1, `#${new THREE.Color(brilho).multiplyScalar(0.22).getHexString()}`);
    x.fillStyle = g; x.fillRect(6, 6, 24, h - 12); x.fillRect(34, 6, 24, h - 12);
  }, 2.3);

// Tocha das ruínas: tigela de bronze pendurada, com a chama em dois planos cruzados. A origem é a boca da tigela.
const tempo = { value: 0 };
const tocha = () => {
  const tigela = new THREE.CylinderGeometry(0.17, 0.08, 0.1, 10, 1), uv = tigela.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.02, 0.02);
  const plano = (r) => new THREE.PlaneGeometry(0.5, 0.72).translate(0, 0.33, 0).rotateY(r);
  return junta([tigela.translate(0, -0.05, 0), plano(0.4), plano(0.4 + Math.PI / 2), haste(0.93, 0.16, -0.02, 0), haste(0.93, -0.08, -0.02, 0.14), haste(0.93, -0.08, -0.02, -0.14)]);
};
const chama = (x, w, h, tons) => {
  for (const [k, c] of tons) {
    x.fillStyle = c; x.beginPath(); x.moveTo(w / 2, h * (1 - 0.97 * k));
    x.bezierCurveTo(w * (0.5 + 0.12 * k), h * (1 - 0.6 * k), w * (0.5 + 0.55 * k), h * (1 - 0.4 * k), w * (0.5 + 0.26 * k), h);
    x.lineTo(w * (0.5 - 0.26 * k), h); x.bezierCurveTo(w * (0.5 - 0.55 * k), h * (1 - 0.35 * k), w * (0.5 - 0.1 * k), h * (1 - 0.55 * k), w / 2, h * (1 - 0.97 * k)); x.fill();
  }
};
const fogo = () => {
  const m = material(96, 128,
    (x, w, h) => { x.clearRect(0, 0, w, h); chama(x, w, h, [[1, '#000']]); x.fillStyle = '#5b4426'; x.fillRect(0, h - 8, 8, 8); },
    (x, w, h) => chama(x, w, h, [[1, '#ff3a04'], [0.8, '#ff6a10'], [0.54, '#ff9a24'], [0.28, '#ffd678']]), 1.7, { alphaTest: 0.5, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uChama = tempo;
    s.vertexShader = `uniform float uChama;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (uv.y > 0.5) { float f = instanceMatrix[3][0] + instanceMatrix[3][2]; transformed.x += sin(uChama * 9.0 + f) * 0.035; transformed.z += cos(uChama * 7.3 + f) * 0.03; transformed.y += sin(uChama * 12.7 + f * 2.0) * 0.045; }`);
    // a chama é luz pura: a lâmpada que ela representa não a ilumina por fora
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (vMapUv.y > 0.1) { reflectedLight.directDiffuse *= 0.0; reflectedLight.directSpecular *= 0.0; }`);
  };
  m.customProgramCacheKey = () => 'chama';
  return m;
};

const placaSaida = () => material(256, 96,
  (x, w, h) => { x.fillStyle = '#1d2320'; x.fillRect(0, 0, w, h); x.fillStyle = '#0d5c33'; x.fillRect(6, 6, w - 12, h - 12); },
  (x, w, h) => {
    x.fillStyle = '#04843c'; x.fillRect(6, 6, w - 12, h - 12);
    x.fillStyle = '#eafff0'; x.font = `bold 58px ${FONTE}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('SAÍDA', w * 0.41, h / 2 + 4, 150);
    x.beginPath(); x.moveTo(w - 48, h - 22); x.lineTo(w - 66, h - 46); x.lineTo(w - 54, h - 46); x.lineTo(w - 54, 20); x.lineTo(w - 42, 20); x.lineTo(w - 42, h - 46); x.lineTo(w - 30, h - 46); x.fill();
  }, 1.35);

// Janelas acesas nos prédios do horizonte: 24 x 16 janelas, lidas pelo segundo conjunto de coordenadas.
export const JANELAS = [24, 16];
export function janelasAcesas() {
  const [cols, lins] = JANELAS, r = mulberry32(4071);
  const t = tela(cols * 20, lins * 30, (x, w, h) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, w, h);
    for (let j = 0; j < lins; j++) for (let i = 0; i < cols; i++) {
      if (r() > 0.24) continue;
      const c = ['#ffc873', '#ffb45a', '#ffdca0', '#bcd8ff'][Math.floor(r() * 4)], k = 0.45 + r() * 0.55, y0 = j * 30 + 7, corte = r() < 0.35 ? 6 : 0;
      x.globalAlpha = k; x.fillStyle = c;
      x.fillRect(i * 20 + 4, y0 + corte, 5.4, 15.5 - corte); x.fillRect(i * 20 + 10.4, y0 + corte, 5.4, 15.5 - corte);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.channel = 1;
  return t;
}

// ---------- halo no ar ----------
function halos(lista) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1), c = new THREE.Color();
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(lista.flatMap((h) => [h.x, h.y, h.z, h.s])), 4));
  g.setAttribute('aK', new THREE.InstancedBufferAttribute(new Float32Array(lista.flatMap((h) => { c.set(h.cor); return [c.r * h.k, c.g * h.k, c.b * h.k]; })), 3));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    // o quadro fica um palmo à frente da peça, para ela não cortar o próprio halo; some de perto e no fundo da névoa
    vertexShader: `attribute vec4 aC; attribute vec3 aK; varying vec2 vP; varying vec3 vK;
      void main(){ vP = position.xy * 2.0; vec4 p = viewMatrix * vec4(aC.xyz, 1.0); float d = length(p.xyz); p.xyz *= max(0.0, 1.0 - 0.3 / d);
        vK = aK * smoothstep(0.8, 3.0, d) * exp(-d * 0.012); p.xy += position.xy * aC.w; gl_Position = projectionMatrix * p; }`,
    fragmentShader: 'varying vec2 vP; varying vec3 vK; void main(){ float f = max(0.0, 1.0 - length(vP)); gl_FragColor = vec4(vK * f * f * f, 1.0); }',
  }));
  m.frustumCulled = false; m.renderOrder = 5; m.name = 'halos';
  return m;
}

// ---------- montagem ----------
/*
 * d: { T, half, teto, salas: [{x,z,luz}] , portas: [{x,z,nx,nz,fora}], postes: [[x,z]], letreiros: [{x,z,ry,text,sub,k}], bases: [{letra,cor,x,z}] }
 * k: tamanho do letreiro. luz: a sala tem lâmpada do motor. nx,nz: lado para o qual a face da parede aponta. Devolve { grupo, fontes, tick }.
 */
export function montaLuzes(d) {
  const { T } = d, noite = T.night, urbano = ['city', 'night', 'range'].includes(T.decor), ruina = T.decor === 'ruins';
  const grupo = new THREE.Group(), fontes = [], halo = [];
  grupo.name = 'luzes';
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), UM = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();
  const varias = (nome, g, m, lista) => {
    if (!lista.length) { g.dispose(); m.dispose(); return null; }
    const o = new THREE.InstancedMesh(g, m, lista.length);
    lista.forEach((p, i) => o.setMatrixAt(i, M.compose(P.set(p.x, p.y, p.z), Q.setFromAxisAngle(UP, p.r || 0), UM)));
    o.name = nome; o.computeBoundingSphere();
    grupo.add(o);
    return o;
  };
  // interior: calha nos prédios, lanterna nas cabanas, tocha nas ruínas
  const y = urbano ? d.teto - 0.52 : d.teto - 0.9;
  const pecas = d.salas.map((s) => ({ x: s.x, y, z: s.z, r: urbano && s.gira ? Math.PI / 2 : 0 }));
  const alta = urbano ? varias('calha', calha(), tubos(T.lampGlow), pecas) : ruina ? varias('tocha', tocha(), fogo(), pecas) : varias('lanterna', lanterna(0.64), vidro(T.lampGlow), pecas);
  for (const s of d.salas) {
    if (!s.luz) fontes.push({ x: s.x, y: y - 0.1, z: s.z, cor: T.lamp[0], i: T.lamp[1] * 0.62, r: 10 });
    halo.push({ x: s.x, y: y + (ruina ? 0.3 : 0), z: s.z, s: urbano || ruina ? 1.9 : 1.3, cor: T.lampGlow, k: noite || ruina ? 0.2 : 0.14 });
  }
  if (urbano) {
    // placa de saída na face interna da porta; lanterna na externa, à noite
    const dentro = d.portas.filter((p) => !p.fora), fora = noite ? d.portas.filter((p) => p.fora) : [];
    varias('saida', faces(new THREE.BoxGeometry(0.96, 0.36, 0.07), [4]), placaSaida(), dentro.map((p) => ({ x: p.x + p.nx * 0.09, y: 3.42, z: p.z + p.nz * 0.09, r: Math.atan2(p.nx, p.nz) })));
    for (const p of dentro) fontes.push({ x: p.x + p.nx * 0.6, y: 3.3, z: p.z + p.nz * 0.6, cor: 0x1dff7a, i: noite ? 1.8 : 1.3, r: 5 });
    varias('lanterna', lanterna(0), vidro(0xffa040), fora.map((p) => ({ x: p.x + p.nx * 0.36, y: 3.5, z: p.z + p.nz * 0.36, r: Math.atan2(p.nx, p.nz) })));
    for (const p of fora) {
      fontes.push({ x: p.x + p.nx * 0.7, y: 3.4, z: p.z + p.nz * 0.7, cor: 0xffa24a, i: 9, r: 9 });
      halo.push({ x: p.x + p.nx * 0.36, y: 3.5, z: p.z + p.nz * 0.36, s: 1.6, cor: 0xffa040, k: 0.3 });
    }
  }
  if (noite) {
    for (const s of d.letreiros) {
      const cor = s.text === 'DEPÓSITO' ? '#ff5a1f' : '#19c8ff', nx = Math.sin(s.ry), nz = Math.cos(s.ry), m = letreiro(s.text, s.sub, cor);
      m.position.set(s.x + nx * 0.05, 3.5, s.z + nz * 0.05); m.rotation.y = s.ry; m.scale.setScalar(s.k);
      grupo.add(m);
      for (const k of [-1.2 * s.k, 1.2 * s.k]) fontes.push({ x: s.x + nx * 0.75 + nz * k, y: 3.2, z: s.z + nz * 0.75 - nx * k, cor, i: 6.5 * Math.max(0.5, s.k), r: 9 });
    }
    varias('poste', calha(false), tubos(0xffd9a0), d.postes.map(([x, z]) => ({ x, y: 4.4, z })));
    for (const [x, z] of d.postes) halo.push({ x, y: 4.42, z, s: 2.6, cor: 0xffd29a, k: 0.32 });
    for (const b of d.bases) {
      const m = placaBase(b.letra, b.cor);
      m.position.set(b.x, 3.55, b.z);
      grupo.add(m);
      fontes.push({ x: b.x, y: 3.5, z: b.z, cor: b.cor, i: 5, r: 8 });
      halo.push({ x: b.x, y: 3.55, z: b.z, s: 2.2, cor: b.cor, k: 0.16 });
    }
  }
  if (halo.length) grupo.add(halos(halo));
  grupo.traverse((o) => { if (o !== grupo) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
  // a chama tremula; tubos, néon e lanternas ficam firmes
  const tick = (t, lampadas) => {
    if (!ruina || !alta) return;
    tempo.value = t;
    const k = 1 + 0.07 * Math.sin(t * 7.1) + 0.05 * Math.sin(t * 11.7 + 1) + 0.03 * Math.sin(t * 23);
    alta.material.emissiveIntensity = 1.7 * k;
    lampadas.forEach((l, i) => { l.intensity = T.lamp[1] * (1 + 0.07 * Math.sin(t * 7.1 + i * 2) + 0.05 * Math.sin(t * 11.7 + i)); });
  };
  return { grupo, fontes, tick };
}
