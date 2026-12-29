// Resposta de cada superfície à luz: reflexo do céu do mapa, aspereza e metal lidos da própria textura
// (tinta, mancha, ferrugem) e tecido sem brilho.
import * as THREE from 'three';
import { rim } from './luz.js';

// ---------- reflexo do ambiente ----------
const cache = new Map();   // um por tema de mapa
const followers = new Set(); // materiais de corpos e armas, que duram mais que um mapa
let current = null;

// Céu, horizonte e chão do tema, em um mapa de reflexo já filtrado por aspereza.
export function setWorldEnvironment(renderer, theme, { top, horizon, ground, glow, sunDir }) {
  if (!cache.has(theme)) {
    const scene = new THREE.Scene();
    const c = (v) => ({ value: new THREE.Color(v) });
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { top: c(top), horizon: c(horizon), ground: { value: new THREE.Color(ground[0]).multiplyScalar(ground[1]) }, glow: { value: new THREE.Vector3(...glow) }, sunDir: { value: sunDir.clone() } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top, horizon, ground, glow, sunDir; varying vec3 vDir;
        void main(){ vec3 d = normalize(vDir); vec3 sky = mix(horizon, top, pow(clamp(d.y, 0.0, 1.0), 0.55)) + glow * pow(max(dot(d, sunDir), 0.0), 24.0);
        gl_FragColor = vec4(mix(ground, sky, smoothstep(-0.06, 0.03, d.y)), 1.0); }`,
    });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), mat);
    scene.add(ball);
    const pmrem = new THREE.PMREMGenerator(renderer);
    cache.set(theme, pmrem.fromScene(scene, 0.02).texture);
    pmrem.dispose(); ball.geometry.dispose(); mat.dispose();
  }
  current = cache.get(theme);
  for (const m of followers) m.envMap = current;
}
export const worldEnvironment = () => current;

// ---------- superfícies do cenário ----------
/*
 * lisa/gasta: aspereza da parte limpa e da gasta · faixa: luminância em que a gasta começa e termina ·
 * ferrugem: 1 = a parte gasta é a colorida (ferrugem), 0 = a escura (mancha, junta, fresta) ·
 * metal: da parte limpa · brilho: força do reflexo direto das superfícies foscas · ceu: força do reflexo do ambiente
 */
const SURFACES = {
  tinta: { lisa: 0.3, gasta: 0.95, ferrugem: 1, ceu: 0.8 },
  zinco: { lisa: 0.4, gasta: 0.95, ferrugem: 1, metal: 0.7, ceu: 1.2 },
  aco: { lisa: 0.45, gasta: 0.95, ferrugem: 1, metal: 0.9, ceu: 0.8 },
  piso: { lisa: 0.34, gasta: 0.85, faixa: [0.09, 0.24], ceu: 0.4 },
  laje: { lisa: 0.72, gasta: 1, faixa: [0.1, 0.3], brilho: 0.8 },
  madeira: { lisa: 0.82, gasta: 1, faixa: [0.02, 0.12], brilho: 0.5 },
  tabua: { lisa: 0.62, gasta: 0.95, faixa: [0.02, 0.12], brilho: 0.8 },
  bambu: { lisa: 0.5, gasta: 0.9, faixa: [0.05, 0.2], brilho: 0.9 },
  fosco: { lisa: 0.92, gasta: 1, faixa: [0.05, 0.3], brilho: 0.4 },
};
const FROM_TEXTURE = { metal: 'tinta', telha: 'zinco', piso: 'piso', laje: 'laje', tabuas: 'madeira', bambu: 'bambu' };

export function surface(m, kind) {
  const S = SURFACES[kind] || SURFACES[FROM_TEXTURE[kind]] || SURFACES.fosco;
  if (S.ceu && current) { m.envMap = current; m.envMapIntensity = S.ceu; }
  m.roughness = 1; m.metalness = S.metal || 0;
  const u = {
    uGasto: { value: new THREE.Vector4(S.lisa, S.gasta, ...(S.faixa || [0, 1])) },
    uTipo: { value: new THREE.Vector3(S.ferrugem || 0, S.brilho ?? 1, kind === 'metal' ? 0 : 1) }, // z: a cor do vértice é só sombra de contato,
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.fragmentShader = `uniform vec4 uGasto; uniform vec3 uTipo;\n${s.fragmentShader}`
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        #ifdef USE_MAP
        { vec3 t = sampledDiffuseColor.rgb; float hi = max(t.r, max(t.g, t.b)), lo = min(t.r, min(t.g, t.b));
          float gasto = uTipo.x > 0.5 ? smoothstep(0.2, 0.55, (hi - lo) / max(hi, 0.001)) : 1.0 - smoothstep(uGasto.z, uGasto.w, (t.r + t.g + t.b) / 3.0);
          roughnessFactor = mix(uGasto.x, uGasto.y, gasto); metalnessFactor *= 1.0 - gasto; }
        #endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${DIM('uTipo.y')}`)
      // só o reflexo vem do céu: a luz difusa do mapa continua a mesma
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '')
        + '\n#if defined( USE_COLOR ) && defined( USE_ENVMAP )\nradiance *= mix(1.0, smoothstep(0.35, 1.0, vColor.g), uTipo.z);\n#endif');
  };
  m.customProgramCacheKey = () => 'superficie';
  return m;
}
const DIM = (k) => `material.specularColor *= ${k}; material.specularColorBlended *= ${k}; material.specularF90 *= ${k};`;

// Tecido: espalha a luz, sem ponto de brilho.
// corpo: roupa vista no mundo, que recebe a luz de contorno do mapa (js/luz.js)
export function fabric(m, corpo = false) {
  m.roughness = 1; m.metalness = 0;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n${DIM('0.12')}`);
    if (!corpo) return;
    s.uniforms.uContorno = rim.uContorno;
    s.fragmentShader = `uniform vec3 uContorno;\n${s.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float f = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition))); totalEmissiveRadiance += uContorno * (0.25 + f * f) * (0.35 + diffuseColor.rgb); }`);
  };
  m.customProgramCacheKey = () => (corpo ? 'tecido-corpo' : 'tecido');
  return m;
}

// ---------- corpos e armas vistos no mundo ----------
export function followWorld(m) {
  m.envMap = current;
  followers.add(m);
  return m;
}
const twins = new Map();
// A arma na mão dos outros reflete o mapa; a da primeira pessoa e a do arsenal, o estúdio.
export function worldGun(group) {
  group.traverse((o) => {
    const m = o.isMesh && o.material;
    if (!m || !m.isMeshStandardMaterial || !m.envMap || (m.userData.kind === 'glow')) return;
    if (!twins.has(m)) twins.set(m, followWorld(m.clone()));
    o.material = twins.get(m);
  });
  return group;
}
