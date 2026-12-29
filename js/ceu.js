// Céu de cada mapa: cor conforme o horário, nuvens que andam com o vento, sol ou lua, estrelas e serras ao longe.
// É desenhado por último e no infinito: só paga por ele a parte da tela que nada cobre.
import * as THREE from 'three';
import { mulberry32 } from './utils.js';
import { GRADE_GLSL, gradeUniforms } from './cor.js';
import { NEVOA_GLSL, nevoaUniforms } from './nevoa.js';

/*
 * topo/meio: cor do alto e da faixa média (o horizonte é a cor da névoa do mapa) · cobertura: 0 a 1 ·
 * luz/sombra: cor da nuvem do lado do sol e por baixo · veu: nuvens altas e finas · disco: raio do sol ou da lua (rad) ·
 * serra: cor e altura das silhuetas no horizonte · escala: tamanho das nuvens (maior = nuvens menores) · rumo: deriva
 */
const SKIES = {
  city: { topo: 0x2f6db8, meio: 0x86b2dc, cobertura: 0.44, luz: 0xffffff, sombra: 0x9fadc0, veu: 0.3, disco: 0.02, serra: [0xb0b2b4, 0.05], escala: 1, rumo: [0.002, 0.0008333] },
  range: { topo: 0x2f6db8, meio: 0x8db6dc, cobertura: 0.4, luz: 0xffffff, sombra: 0xa7b2c2, veu: 0.4, disco: 0.02, serra: [0xb3a994, 0.075], escala: 0.9, rumo: [0.002, 0.0008333] },
  jungle: { topo: 0x4a7fb4, meio: 0xe0b48c, cobertura: 0.44, luz: 0xffe0b0, sombra: 0x9a8c98, veu: 0.55, disco: 0.028, serra: [0x8c9478, 0.1], escala: 0.85, rumo: [0.001333, 0.001] },
  ruins: { topo: 0x3c5088, meio: 0xc58a86, cobertura: 0.46, luz: 0xffc98e, sombra: 0x86637c, veu: 0.75, disco: 0.034, serra: [0xb98264, 0.05], escala: 0.8, rumo: [0.001, 0.0005] },
  night: { topo: 0x050812, meio: 0x0d1526, cobertura: 0.72, luz: 0x5a6b90, sombra: 0x0d131f, veu: 0.25, disco: 0.026, serra: [0x070a12, 0.05], escala: 0.9, rumo: [0.001667, 0.0006667] },
};
export const skyOf = (theme) => SKIES[theme] || SKIES.city;

// Ruído que se repete sem emenda: r = manchas largas, g = gomos arredondados, b = fiapos.
let tex = null;
function cloudNoise() {
  if (tex) return tex;
  const n = 256, rnd = mulberry32(77), out = new Uint8Array(n * n * 4);
  const fbm = (f0, oct) => {
    const v = new Float32Array(n * n);
    for (let o = 0, f = f0, a = 1; o < oct; o++, f *= 2, a *= 0.52) {
      const g = Float32Array.from({ length: f * f }, () => rnd());
      for (let y = 0; y < n; y++) {
        const q = (y / n) * f, j = Math.floor(q), t = q - j, b = t * t * (3 - 2 * t), j1 = (j + 1) % f;
        for (let x = 0; x < n; x++) {
          const p = (x / n) * f, i = Math.floor(p), u = p - i, c = u * u * (3 - 2 * u), i1 = (i + 1) % f;
          v[y * n + x] += a * ((g[j * f + i] * (1 - c) + g[j * f + i1] * c) * (1 - b) + (g[j1 * f + i] * (1 - c) + g[j1 * f + i1] * c) * b);
        }
      }
    }
    return v;
  };
  const cells = () => {
    const v = new Float32Array(n * n);
    for (const [f, a] of [[7, 0.6], [15, 0.3], [31, 0.15]]) {
      const px = Float32Array.from({ length: f * f }, () => rnd()), py = Float32Array.from({ length: f * f }, () => rnd());
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const p = (x / n) * f, q = (y / n) * f, i = Math.floor(p), j = Math.floor(q);
        let m = 9;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const k = ((j + dj + f) % f) * f + ((i + di + f) % f), dx = i + di + px[k] - p, dy = j + dj + py[k] - q, d = dx * dx + dy * dy;
          if (d < m) m = d;
        }
        v[y * n + x] += a * (1 - Math.min(1, Math.sqrt(m)));
      }
    }
    return v;
  };
  [fbm(4, 6), cells(), fbm(16, 4)].forEach((v, c) => {
    let lo = 9, hi = -9;
    for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
    for (let i = 0; i < n * n; i++) out[i * 4 + c] = ((v[i] - lo) / (hi - lo)) * 255;
  });
  for (let i = 0; i < n * n; i++) out[i * 4 + 3] = 255;
  tex = new THREE.DataTexture(out, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const CLOUDS = `uniform sampler2D uRuido; uniform float uT; uniform vec4 uNuvem; uniform vec2 uRumo; // cobertura, escala, véu, noite
  vec2 plano(vec3 d) { return d.xz / (max(d.y, 0.0) + 0.16) * uNuvem.y; }
  float gomo; // relevo fino do último ponto lido
  float nuvem(vec2 p) {
    vec2 w = uRumo * uT;
    vec3 a = texture2D(uRuido, p * 0.085 + w).rgb, b = texture2D(uRuido, p * 0.27 + w * 2.6 + 0.37).rgb;
    gomo = b.g;
    return a.r * 0.62 + a.g * 0.2 + b.g * 0.2 + b.r * 0.12 - (1.14 - uNuvem.x) * 0.72;
  }`;

const FRAG = `uniform vec3 uTopo, uMeio, uHorizonte, uLuz, uSombra, uBrilho, uSol, uChao; uniform vec4 uSerra; uniform float uDisco;
  varying vec3 vDir;
  ${CLOUDS}
  #ifndef REFLEXO
  ${NEVOA_GLSL}
  #endif
  #if !defined(REFLEXO) && !defined(TONE_MAPPING)
  ${GRADE_GLSL}
  #endif
  void main() {
    vec3 d = normalize(vDir);
    float h = max(d.y, 0.0), s = max(dot(d, uSol), 0.0), perto = pow(s, 7.0);
    vec3 cor = mix(mix(uHorizonte, uMeio, smoothstep(0.0, 0.26, h)), uTopo, smoothstep(0.1, 0.85, h));
    cor += uBrilho * (perto * 0.16 + pow(s, 60.0) * 0.22) * (1.0 - 0.75 * uNuvem.w);
    // nuvens altas, em fios
    vec2 p = plano(d);
    float fio = texture2D(uRuido, vec2(p.x * 0.05 + p.y * 0.03, p.y * 0.19 - p.x * 0.06) + uRumo * uT * 0.4).r * texture2D(uRuido, p * vec2(0.13, 0.31)).b;
    float veu = smoothstep(0.2, 0.62, fio) * uNuvem.z * smoothstep(0.05, 0.3, h);
    cor = mix(cor, uLuz * (1.0 + perto * 0.25), veu * 0.62);
    // sol ou lua, atrás das nuvens baixas
    float ang = acos(clamp(dot(d, uSol), -1.0, 1.0)), disco = 1.0 - smoothstep(uDisco * 0.9, uDisco, ang);
    #ifdef LUA
      vec3 ex = normalize(cross(uSol, vec3(0.0, 1.0, 0.0))), ey = cross(ex, uSol);
      vec2 q = vec2(dot(d, ex), dot(d, ey)) / uDisco;
      float mare = texture2D(uRuido, q * 0.11 + 0.2).r;
      vec3 lua = vec3(0.86, 0.89, 0.94) * (0.5 + 0.55 * smoothstep(0.35, 0.62, mare)) * (0.75 + 0.25 * sqrt(max(0.0, 1.0 - dot(q, q))));
      cor = mix(cor, lua, disco) + uBrilho * (exp(-ang * 26.0) * 0.12 + exp(-ang * 6.0) * 0.04) * (1.0 - disco);
    #else
      cor += uBrilho * (disco * 6.0 + exp(-max(0.0, ang - uDisco) * 42.0) * 0.9);
    #endif
    // nuvens baixas: contorno em gomos, claras do lado do sol e escuras por baixo; abrem em volta do sol, que faz sombra no chão
    float n = nuvem(p) - 0.3 * smoothstep(0.8, 0.98, s), a = smoothstep(0.0, 0.11, n) * smoothstep(0.015, 0.13, h), relevo = gomo;
    if (a > 0.002) {
      vec2 l = uSol.xz / (uSol.y + 0.35) * 0.55 * uNuvem.y;
      #ifdef LEVE
        float tapa = max(0.0, n + (texture2D(uRuido, (p + l * 0.7) * 0.085 + uRumo * uT).r - texture2D(uRuido, p * 0.085 + uRumo * uT).r) * 0.62) * 1.6;
      #else
        float tapa = max(0.0, nuvem(p + l * 0.35)) + max(0.0, nuvem(p + l)) * 0.8;
      #endif
      float claro = exp(-tapa * 6.5) * (1.0 - 0.35 * smoothstep(0.08, 0.34, n));
      claro = clamp(claro + (relevo - 0.42) * 0.75, 0.0, 1.0); // relevo no miolo
      vec3 c = mix(uSombra, uLuz, claro) + uBrilho * perto * (1.0 - smoothstep(0.0, 0.16, n)) * (0.55 - 0.3 * uNuvem.w); // borda acesa contra o sol
      c = mix(uHorizonte, c, smoothstep(0.02, 0.36, h) * 0.55 + 0.45); // ao longe, o ar toma a cor da nuvem
      cor = mix(cor, c, a * 0.96);
    }
    // serras no horizonte, em dois planos
    if (h < uSerra.w * 1.6) {
      vec2 r = normalize(d.xz + 1e-5);
      float alto = texture2D(uRuido, r * 0.21 + 0.13).r, baixo = texture2D(uRuido, r * 0.37 + 0.61).r + texture2D(uRuido, r * 2.1).b * 0.12;
      float px = 0.0022;
      cor = mix(cor, mix(uHorizonte, uSerra.rgb, 0.45), 1.0 - smoothstep(-px, px, h - uSerra.w * (alto * 1.7 - 0.25)));
      cor = mix(cor, mix(uHorizonte, uSerra.rgb, 0.85), 1.0 - smoothstep(-px, px, h - uSerra.w * (baixo - 0.2)));
    }
    cor = mix(uHorizonte, cor, smoothstep(-0.005, 0.03, h));
    #ifdef REFLEXO
      gl_FragColor = vec4(mix(uChao, min(cor, vec3(4.0)), smoothstep(-0.06, 0.03, d.y)), 1.0);
    #else
      gl_FragColor = vec4(corrigir(min(cor, vec3(1.0))), 1.0);
      #include <colorspace_fragment>
      if (uNevoaK.z > 0.0) { vec4 ar = nevoaAte(1e4); gl_FragColor.rgb = gl_FragColor.rgb * ar.a + ar.rgb; }
      gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0; // sem faixas no degradê
    #endif
  }`;

function uniforms(theme, T, sunDir) {
  const S = skyOf(theme), c = (v) => ({ value: new THREE.Color(v) }), serra = new THREE.Color(S.serra[0]);
  return {
    uTopo: c(S.topo), uMeio: c(S.meio), uHorizonte: c(T.fog[0]), uLuz: c(S.luz), uSombra: c(S.sombra),
    uBrilho: { value: new THREE.Vector3(...T.sunGlow) }, uSol: { value: sunDir.clone().normalize() }, uChao: { value: new THREE.Color() },
    uSerra: { value: new THREE.Vector4(serra.r, serra.g, serra.b, S.serra[1]) }, uDisco: { value: S.disco },
    uRuido: { value: cloudNoise() }, uT: { value: 40 }, uNuvem: { value: new THREE.Vector4(S.cobertura, S.escala, S.veu, T.night ? 1 : 0) }, uRumo: { value: new THREE.Vector2(...S.rumo) },
  };
}
const now = (u) => { u.uT.value = 40 + (performance.now() / 1000) % 36000; };

// Esfera que os reflexos dos materiais enxergam (js/materiais.js).
export function skyForReflection(theme, T, sunDir, ground) {
  const u = uniforms(theme, T, sunDir);
  u.uChao.value.copy(ground);
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: u, defines: { REFLEXO: 1, LEVE: 1, ...(T.night ? { LUA: 1 } : {}) }, fragmentShader: FRAG,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  });
}

export function buildSky(theme, T, sunDir, low, rng) {
  const g = new THREE.Group(), u = { ...uniforms(theme, T, sunDir), ...gradeUniforms, ...nevoaUniforms };
  // sempre em volta da câmera, na profundidade máxima
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, defines: { PIVO: T.night ? '0.46' : '0.66', ...(low ? { LEVE: 1 } : {}), ...(T.night ? { LUA: 1 } : {}) }, fragmentShader: FRAG,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0)).xyww; }',
  }));
  dome.renderOrder = 5; dome.frustumCulled = false;
  dome.onBeforeRender = () => now(u);
  g.add(dome);
  if (T.night) {
    const n = 1100, pos = new Float32Array(n * 3), b = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const a = rng() * Math.PI * 2, e = Math.asin(0.04 + rng() * 0.96);
      pos.set([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], i * 3);
      b[i * 2] = rng() ** 5; b[i * 2 + 1] = rng();
    }
    const ge = new THREE.BufferGeometry();
    ge.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    ge.setAttribute('aB', new THREE.BufferAttribute(b, 2));
    const stars = new THREE.Points(ge, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { ...u, uPx: { value: Math.min(2, window.devicePixelRatio || 1) } },
      // a nuvem que passa na frente apaga a estrela
      vertexShader: `attribute vec2 aB; uniform float uPx; uniform vec3 uSol; varying vec4 vC;
        ${CLOUDS}
        void main() {
          float some = (1.0 - smoothstep(0.0, 0.1, nuvem(plano(position)))) * smoothstep(0.04, 0.3, position.y) * smoothstep(0.03, 0.12, distance(position, uSol));
          vC = vec4(mix(vec3(1.0, 0.86, 0.72), vec3(0.76, 0.86, 1.0), aB.y), some * (0.3 + 0.7 * aB.x) * (0.85 + 0.15 * sin(uT * (1.5 + aB.y * 3.0) + aB.y * 60.0)));
          gl_PointSize = (1.3 + 2.0 * aB.x) * uPx;
          gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position * 10.0, 1.0)).xyww;
        }`,
      fragmentShader: 'varying vec4 vC; void main(){ float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vC.rgb, vC.a * smoothstep(0.5, 0.15, r)); }',
    }));
    stars.frustumCulled = false; stars.renderOrder = -1;
    g.add(stars);
  }
  return { group: g, dome };
}
