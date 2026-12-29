// Chuva: riscos e respingos calculados na placa de vídeo, piso molhado com poças e o reflexo das luzes nele.
// Um mapa de alturas diz onde há telhado: ali não cai gota e o chão continua seco.
import * as THREE from 'three';
import { luzLocal } from './luzes.js';
import { noiseTexture } from './fumaca.js';

const CEL = 0.25, ALT = 8; // metro por ponto e altura que satura o mapa de alturas
const QUEDA = 9.5; // m/s
const ponto = (v) => { const t = new THREE.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1); t.needsUpdate = true; return t; };
const NADA = ponto(0);
// Compartilhado pelas superfícies molhadas. uAltK: 1/largura do mapa; uAgua: tempo, reflexo ligado, 1/largura e 1/altura da tela.
const agua = { uAltura: { value: NADA }, uAltK: { value: 1 }, uAgua: { value: new THREE.Vector4() }, uEspelho: { value: NADA }, uPocas: { value: NADA } };

const COBERTO = `uniform sampler2D uAltura; uniform float uAltK;
  float alturaEm(vec2 p) { vec2 u = p * uAltK + 0.5; return any(greaterThan(abs(u - 0.5), vec2(0.5))) ? 0.0 : texture2D(uAltura, u).r * ${ALT.toFixed(1)}; }`;

/*
 * Superfície na chuva. Só molha o que está sob céu aberto: a água escurece a cor, alisa e devolve luz.
 * No chão há poças (espelho com anéis de gota) e asfalto úmido (reflexo borrado, esticado na direção de quem olha).
 */
export function molha(s) {
  Object.assign(s.uniforms, agua);
  s.fragmentShader = `${COBERTO}
    uniform vec4 uAgua; uniform sampler2D uEspelho, uPocas;
    float sorte(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
    vec2 aneis(vec2 p) {
      vec2 g = vec2(0.0);
      for (int k = 0; k < 2; k++) {
        vec2 q = p * (k == 0 ? 2.1 : 3.3) + float(k) * 7.3, c = floor(q);
        float t = uAgua.x * 1.4 + sorte(c) * 9.0, f = fract(t), n = floor(t);
        vec2 d = fract(q) - 0.3 - 0.4 * vec2(sorte(c + n * 1.7), sorte(c.yx + n * 2.3 + 5.0));
        float r = length(d), w = r - f * 0.3;
        g += d / (r + 1e-3) * sin(w * 60.0) * exp(-w * w * 900.0) * (1.0 - f);
      }
      return g;
    }
    ${s.fragmentShader}`
    .replace('#include <normal_fragment_begin>', `
      mat3 mundoC = transpose(mat3(viewMatrix));
      vec3 pC = cameraPosition - mundoC * vViewPosition, nC = mundoC * normalize(vNormal);
      float molhado = nC.y < -0.3 ? 0.0 : 1.0 - smoothstep(0.15, 0.7, alturaEm(pC.xz + nC.xz * 0.4) - pC.y);
      float chaoC = smoothstep(0.75, 0.95, nC.y) * step(pC.y, 0.2), longeC = length(vViewPosition);
      float pocaC = texture2D(uPocas, pC.xz * 0.037).r * 0.72 + texture2D(uPocas, pC.xz * 0.19).r * 0.28;
      pocaC = smoothstep(0.52, 0.62, pocaC) * chaoC * molhado;
      diffuseColor.rgb *= 1.0 - molhado * (0.24 + 0.12 * chaoC + 0.14 * pocaC);
      roughnessFactor = mix(roughnessFactor, mix(min(roughnessFactor, 0.5), 0.08, pocaC), molhado);
      #include <normal_fragment_begin>`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec2 ondaC = vec2(0.0);
      if (pocaC > 0.0) {
        if (longeC < 16.0) ondaC = aneis(pC.xz) * (1.0 - smoothstep(8.0, 16.0, longeC));
        normal = normalize(mix(normal, (viewMatrix * vec4(-ondaC.x * 0.16, 1.0, -ondaC.y * 0.16, 0.0)).xyz, pocaC));
      }`)
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      if (uAgua.y > 0.5 && chaoC * molhado > 0.01) {
        vec2 tela = gl_FragCoord.xy * uAgua.zw;
        vec3 nR = mundoC * normal;
        tela.x += nR.x * mix(0.035, 0.05, pocaC); tela.y += nR.z * mix(0.02, 0.05, pocaC);
        float abre = mix(0.03, 0.0035, pocaC), jit = sorte(gl_FragCoord.xy) - 0.5;
        vec3 soma = vec3(0.0);
        for (int k = -2; k <= 2; k++) soma += texture2D(uEspelho, tela + vec2(0.0, (float(k) + jit) * abre)).rgb;
        float F = 0.06 + 0.94 * pow(1.0 - clamp(dot(normalize(vViewPosition), viewMatrix[1].xyz), 0.0, 1.0), 5.0);
        reflectedLight.indirectSpecular += soma * 0.2 * F * molhado * chaoC * mix(0.5, 1.0, pocaC);
      }`);
}

// Altura do que tapa o céu em cada ponto da planta.
function mapaDeAltura(boxes, half, tetos) {
  const n = Math.round((half * 2) / CEL), h = new Uint8Array(n * n);
  for (const { min, max, mat } of boxes) {
    if (mat === 'plastic') continue; // bombonas: a caixa é maior do que elas e deixaria um quadrado seco em volta
    const v = Math.min(255, Math.round((max[1] / ALT) * 255)), a = (x) => Math.max(0, Math.round((x + half) / CEL)), b = (x) => Math.min(n, Math.round((x + half) / CEL));
    for (let j = a(min[2]); j < b(max[2]); j++) for (let i = a(min[0]); i < b(max[0]); i++) if (h[j * n + i] < v) h[j * n + i] = v;
  }
  // vão do forro sobre a mobília: só há o telhado de zinco lá em cima, sem colisor
  const p = (x) => Math.max(0, Math.min(n, Math.round((x + half) / CEL)));
  for (const [x0, z0, x1, z1] of tetos) for (let j = p(z0); j < p(z1); j++) for (let i = p(x0); i < p(x1); i++) if (h[j * n + i] < 140) h[j * n + i] = 255;
  const t = new THREE.DataTexture(h, n, n, THREE.RedFormat);
  t.unpackAlignment = 1; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const LUZ_GOTA = `uniform sampler2D uLuzCor; uniform vec2 uLuzK; uniform vec3 uPostes[4]; uniform vec3 uCeuC;
  vec3 luzEm(vec3 p) { vec3 l = texture2D(uLuzCor, p.xz * uLuzK.x + 0.5).rgb; l *= l * 9.0 * (1.0 - smoothstep(4.0, 7.0, p.y));
    for (int i = 0; i < 4; i++) { vec3 d = uPostes[i] - p; l += vec3(1.0, 0.68, 0.36) * 7.0 / (1.5 + dot(d, d)); }
    return uCeuC + min(l, vec3(2.5)); }`;
const FRAG_FIM = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

function gotas(n, uniforms) {
  const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 4);
  for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `attribute vec4 aS; uniform vec3 uDesl, uVel; uniform float uPix; varying vec2 vP; varying vec3 vCor;
      ${COBERTO} ${LUZ_GOTA}
      void main() {
        // três caixas em volta da câmera: gotas perto, no meio e ao fundo
        float L = aS.w < 0.34 ? 11.0 : aS.w < 0.7 ? 24.0 : 46.0, r = fract(aS.w * 97.0);
        vec3 B = vec3(L, min(L, 20.0), L), q = mod(aS.xyz * B + uDesl * (0.85 + 0.3 * r) - cameraPosition, B) - 0.5 * B, p = q + cameraPosition;
        vec2 beira = abs(q.xz) / L; float d = length(q);
        float some = (1.0 - smoothstep(0.36, 0.5, max(beira.x, beira.y))) * smoothstep(0.5, 1.6, d);
        if (p.y < alturaEm(p.xz) || p.y < 0.0 || some <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 dir = normalize(uVel); float larg = 0.003, px = d * uPix * 0.7, w = max(larg, px);
        vP = position.xy; vCor = luzEm(p) * some * (0.4 + 0.6 * r) * 1.0 * pow(larg / w, 0.5);
        p += dir * position.y * (0.15 + 0.12 * r) + normalize(cross(dir, q)) * position.x * w;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `varying vec2 vP; varying vec3 vCor;
      void main() { gl_FragColor = vec4(vCor * (1.0 - vP.x * vP.x) * (1.0 - vP.y * vP.y), 1.0); ${FRAG_FIM.replace('#', '\n#')}
      }`,
  }));
  m.name = 'gotas';
  return m;
}

function respingos(n, uniforms) {
  const g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 2);
  for (let i = 0; i < a.length; i++) a[i] = Math.random();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(a, 2)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms,
    vertexShader: `attribute vec2 aS; uniform float uTempo; varying vec2 vP; varying vec3 vCor; varying float vF;
      ${COBERTO} ${LUZ_GOTA}
      void main() {
        float t = uTempo * 2.6 + aS.x * 50.0, ciclo = floor(t);
        vF = fract(t);
        vec2 q = mod(fract(aS * vec2(91.7, 57.3) + ciclo * vec2(0.6180, 0.7548)) * 20.0 - cameraPosition.xz, 20.0) - 10.0, p = q + cameraPosition.xz;
        float h = alturaEm(p), d = length(q);
        // na beira de caixa ou muro a altura é intermediária: ali não há onde a gota bater
        float beira = max(abs(alturaEm(p + 0.13) - h), abs(alturaEm(p - 0.13) - h));
        if (h > 2.8 || beira > 0.05 || d > 10.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
        vec3 c = vec3(p.x, h, p.y); float s = 0.04 + 0.04 * aS.y;
        vP = position.xy; vCor = luzEm(c + vec3(0.0, 0.1, 0.0)) * (1.0 - smoothstep(6.0, 10.0, d)) * smoothstep(0.6, 1.4, d);
        c += vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]) * position.x * s; c.y += position.y * s * 1.1;
        gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.0);
      }`,
    fragmentShader: `varying vec2 vP; varying vec3 vCor; varying float vF;
      void main() {
        float a = 0.0; // coroa: cinco gotículas que sobem abrindo e caem
        for (int i = 0; i < 5; i++) { float k = float(i) * 0.5 - 1.0; vec2 c = vec2(k * vF * 0.85, 0.12 + (1.0 - k * k * 0.45) * 3.0 * vF * (1.0 - vF)); a += 1.0 - smoothstep(0.04, 0.17, length(vP - c)); }
        gl_FragColor = vec4(vCor * a * (1.0 - vF) * 0.75, 1.0); ${FRAG_FIM.replace('#', '\n#')}
      }`,
  }));
  m.name = 'respingos';
  return m;
}

/*
 * Cena do reflexo: o mapa de cabeça para baixo, só com o que brilha e as paredes que o tapam. Desenhada com a
 * própria câmera do jogador, cada ponto do chão encontra o seu reflexo na mesma posição da tela.
 */
function espelho(luzes, boxes, fundo) {
  const cena = new THREE.Scene(), grupo = new THREE.Group(), meus = [];
  cena.background = fundo; cena.matrixAutoUpdate = false;
  grupo.scale.y = -1; grupo.updateMatrix(); grupo.matrixAutoUpdate = false; cena.add(grupo);
  const p = [], nr = [], ix = [];
  for (const { min, max } of boxes) {
    if (max[1] < 0.5) continue;
    for (let e = 0; e < 3; e++) for (const l of [0, 1]) {
      const b = p.length / 3, u = (e + 1) % 3, v = (e + 2) % 3;
      for (const [i, j] of l ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]]) {
        const c = [0, 0, 0], n = [0, 0, 0];
        c[e] = l ? max[e] : min[e]; c[u] = i ? max[u] : min[u]; c[v] = j ? max[v] : min[v]; n[e] = l ? 1 : -1;
        p.push(...c); nr.push(...n);
      }
      ix.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nr, 3)); g.setIndex(ix);
  const parede = new THREE.ShaderMaterial({
    uniforms: { uLuzCor: luzLocal.uLuzCor, uLuzDir: luzLocal.uLuzDir, uLuzK: luzLocal.uLuzK, uPostes: { value: luzes.postes }, uFundo: { value: fundo } },
    vertexShader: 'varying vec3 vW, vN; void main() { vW = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D uLuzCor, uLuzDir; uniform vec2 uLuzK; uniform vec3 uPostes[4], uFundo; varying vec3 vW, vN;
      void main() {
        vec2 u = (vW.xz + vN.xz * 0.35) * uLuzK.x + 0.5; vec3 l = texture2D(uLuzCor, u).rgb; l *= l * 40.0;
        vec3 v = texture2D(uLuzDir, u).xyz * vec3(24.0, 6.0, 24.0) - vec3(12.0, vW.y, 12.0); float h = dot(v.xz, v.xz) + 1.0;
        l *= h / (h + v.y * v.y) * (0.2 + 0.8 * max(dot(vN, normalize(v)), 0.0));
        for (int i = 0; i < 4; i++) { vec3 d = uPostes[i] - vW; float r = length(d); l += vec3(1.0, 0.66, 0.34) * 30.0 * max(dot(vN, d) / r, 0.0) / pow(max(r, 0.6), 1.5) * pow(max(0.0, 1.0 - pow(r / 20.0, 4.0)), 2.0); }
        gl_FragColor = vec4(uFundo * 0.6 + l * 0.11, 1.0);
      }`,
  });
  const muro = new THREE.Mesh(g, parede);
  muro.frustumCulled = false; muro.matrixAutoUpdate = false; meus.push(g, parede); grupo.add(muro);
  luzes.grupo.updateMatrixWorld(true);
  luzes.grupo.traverse((o) => {
    if (!o.isMesh || !o.material.emissiveMap) return;
    const m = new THREE.MeshBasicMaterial({ map: o.material.emissiveMap, color: new THREE.Color().setScalar(o.material.emissiveIntensity * 2.6), fog: false });
    const c = o.isInstancedMesh ? new THREE.InstancedMesh(o.geometry, m, 0) : new THREE.Mesh(o.geometry, m);
    if (o.isInstancedMesh) { c.instanceMatrix = o.instanceMatrix; c.count = o.count; c.boundingSphere = o.boundingSphere; }
    c.matrix.copy(o.matrixWorld); c.matrixAutoUpdate = false; meus.push(m); grupo.add(c);
  });
  cena.updateMatrixWorld(true);
  return { cena, dispose() { meus.forEach((x) => x.dispose()); } };
}

// d: { boxes, tetos: [[x0,z0,x1,z1]], half, luzes: { grupo, postes: [Vector3 x4] }, fundo: THREE.Color, low }
export function montaChuva(d) {
  const altura = mapaDeAltura(d.boxes, d.half, d.tetos), pocas = noiseTexture(), mapa = { uAltura: { value: altura }, uAltK: { value: 1 / (d.half * 2) } };
  const u = { ...mapa, uLuzCor: luzLocal.uLuzCor, uLuzK: { value: new THREE.Vector2(1 / (d.half * 2), 1) }, uPostes: { value: d.luzes.postes }, uCeuC: { value: new THREE.Color(0.1, 0.125, 0.17) },
    uDesl: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3(0, -QUEDA, 0) }, uPix: { value: 0.002 }, uTempo: { value: 0 } };
  const grupo = new THREE.Group(), a = gotas(d.low ? 1800 : 5200, u), b = respingos(d.low ? 160 : 460, u);
  grupo.name = 'chuva';
  for (const m of [a, b]) { m.frustumCulled = false; m.renderOrder = 4; m.userData.semCalor = true; grupo.add(m); }
  agua.uAltura.value = altura; agua.uAltK.value = mapa.uAltK.value; agua.uPocas.value = pocas; agua.uAgua.value.set(0, 0, 1, 1);
  const E = d.low ? null : espelho(d.luzes, d.boxes, d.fundo), tam = new THREE.Vector2();
  let alvo = null;
  return {
    grupo, altura, u, get alvo() { return alvo; },
    // vento: {x, z} em m/s; escala: tamanho do reflexo em relação à tela
    tick(dt, renderer, camera, vento, escala = 0.5) {
      const v = u.uVel.value;
      v.set(vento.x * 0.7, -QUEDA, vento.z * 0.7);
      u.uDesl.value.addScaledVector(v, dt);
      u.uTempo.value = agua.uAgua.value.x = (u.uTempo.value + dt) % 600;
      renderer.getDrawingBufferSize(tam);
      u.uPix.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / tam.y;
      if (!E || camera.position.y < 0) { agua.uAgua.value.y = 0; return; }
      const w = Math.max(64, Math.round(tam.x * escala)), h = Math.max(64, Math.round(tam.y * escala));
      if (!alvo) alvo = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType }); else if (alvo.width !== w || alvo.height !== h) alvo.setSize(w, h);
      agua.uEspelho.value = NADA;
      renderer.setRenderTarget(alvo); renderer.render(E.cena, camera); renderer.setRenderTarget(null);
      agua.uEspelho.value = alvo.texture;
      agua.uAgua.value.set(u.uTempo.value, 1, 1 / tam.x, 1 / tam.y);
    },
    dispose() {
      altura.dispose(); pocas.dispose(); if (E) E.dispose(); if (alvo) alvo.dispose();
      if (agua.uAltura.value !== altura) return;
      agua.uAltura.value = agua.uEspelho.value = agua.uPocas.value = NADA; agua.uAgua.value.y = 0;
    },
  };
}
