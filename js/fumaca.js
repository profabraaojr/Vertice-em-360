// Nuvens de poeira e fumaça: crescem, são levadas pelo vento, recebem a luz do mapa e se desfazem em fiapos.
// Uma única chamada de desenho para todas; as mortas saem da lista e não custam nada.
import * as THREE from 'three';

const MAX = 320, STRIDE = 13;

// Ruído em nuvem que se repete sem emenda.
export function noiseTexture(n = 128) {
  const data = new Uint8Array(n * n * 4), val = new Float32Array(n * n);
  let amp = 1, sum = 0;
  for (let f = 4; f <= 32; f *= 2) {
    const g = Array.from({ length: f * f }, () => Math.random()), at = (x, y) => g[(y % f) * f + (x % f)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * f, v = (y / n) * f, i = Math.floor(u), j = Math.floor(v);
      const a = (u - i) ** 2 * (3 - 2 * (u - i)), b = (v - j) ** 2 * (3 - 2 * (v - j));
      val[y * n + x] += amp * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
    sum += amp; amp *= 0.55;
  }
  for (let i = 0; i < n * n; i++) { const c = Math.max(0, Math.min(1, (val[i] / sum - 0.5) * 1.9 + 0.5)) * 255; data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = c; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// Luz do mapa para os materiais próprios (os mesmos objetos servem às nuvens e às lascas).
export const worldLight = {
  uSol: { value: new THREE.Color() }, uSolDir: { value: new THREE.Vector3(0, 1, 0) },
  uCeu: { value: new THREE.Color() }, uChao: { value: new THREE.Color() },
};
export function setWorldLight(map) {
  worldLight.uSol.value.copy(map.sun.color).multiplyScalar(map.sun.intensity);
  worldLight.uCeu.value.copy(map.hemi.color).multiplyScalar(map.hemi.intensity);
  worldLight.uChao.value.copy(map.hemi.groundColor).multiplyScalar(map.hemi.intensity);
}

// Luz e teto num ponto: sol direto ou sombra, lâmpada mais próxima e altura livre.
export function probe(world, map, p, out, ceiling = false) {
  out.sun = 1; out.lamp = 0; out.cap = 1e9;
  if (!world || !map) return out;
  const s = worldLight.uSolDir.value.copy(map.sun.position).sub(map.sun.target.position).normalize();
  if (world.raycast(p.x, p.y + 0.02, p.z, s.x, s.y, s.z, 60)) out.sun = 0;
  for (const l of map.interiorLights) {
    if (!l.visible) continue;
    const d = Math.hypot(l.position.x - p.x, l.position.y - p.y, l.position.z - p.z);
    if (d < 14) out.lamp = Math.max(out.lamp, Math.min(4, l.intensity / Math.pow(Math.max(1.6, d), 1.5)) * (1 - d / 14));
  }
  if (ceiling) { const h = world.raycast(p.x, p.y + 0.05, p.z, 0, 1, 0, 14); if (h) out.cap = h.y; }
  return out;
}

export class Smoke {
  constructor(scene) {
    this.max = MAX;
    this.list = []; this.free = Array.from({ length: MAX }, () => ({}));
    this.wind = { x: 0, z: 0 };
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.buf = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * STRIDE), STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
    const at = (n, o) => new THREE.InterleavedBufferAttribute(this.buf, n, o);
    g.setAttribute('aPos', at(4, 0)); // centro e raio
    g.setAttribute('aCor', at(4, 4)); // cor e opacidade
    g.setAttribute('aForma', at(3, 8)); // giro, semente, idade
    g.setAttribute('aLuz', at(2, 11)); // sol, lâmpada
    g.instanceCount = 0;
    this.lights = [new THREE.Vector4(), new THREE.Vector4()]; // clarões de tiro e explosão
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...worldLight, uRuido: { value: noiseTexture() }, uClarao: { value: this.lights } },
      vertexShader: `attribute vec4 aPos, aCor; attribute vec3 aForma; attribute vec2 aLuz; uniform vec4 uClarao[2]; uniform vec3 uSolDir;
        varying vec3 vClarao; varying vec2 vC, vUv2; varying vec4 vCor; varying vec3 vForma, vLuz, vSolV;
        #include <fog_pars_vertex>
        void main(){
          vC = position.xy; vForma = aForma; vCor = aCor;
          float c = cos(aForma.x), s = sin(aForma.x);
          vec4 mvPosition = viewMatrix * vec4(aPos.xyz, 1.0);
          float d = length(mvPosition.xyz);
         
          mvPosition.xy += position.xy * aPos.w;
          vUv2 = mat2(c, s, -s, c) * position.xy * 0.24 + vec2(fract(aForma.y * 7.13), fract(aForma.y * 3.71));
          vCor.a *= smoothstep(0.3, 1.1, d); // não tapa a visão de quem está dentro
          vec3 cl = vec3(0.0);
          for (int i = 0; i < 2; i++) { float q = distance(uClarao[i].xyz, aPos.xyz); cl += vec3(1.0, 0.45, 0.14) * uClarao[i].w / (1.0 + q * q); }
          vLuz = vec3(aLuz.x, aLuz.y, 0.0); vSolV = (viewMatrix * vec4(uSolDir, 0.0)).xyz;
          vClarao = cl;
          // desenhada um pouco à frente do próprio centro: não aparece o corte reto na parede ou no chão
          mvPosition.xyz *= 1.0 - min(0.5, aPos.w * 0.7 / max(d, 0.01));
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uRuido; uniform vec3 uSol, uCeu, uChao;
        varying vec3 vClarao; varying vec2 vC, vUv2; varying vec4 vCor; varying vec3 vForma, vLuz, vSolV;
        #include <common>
        #include <fog_pars_fragment>
        void main(){
          float r2 = dot(vC, vC); if (r2 > 1.0) discard;
          float n = texture2D(uRuido, vUv2).r * 0.65 + texture2D(uRuido, vUv2 * 2.3 + vForma.z * 0.12).r * 0.35;
          float corpo = 1.5 * (1.0 - sqrt(r2)) + (n - 0.5) * 1.25 * (1.0 - r2) * (0.6 + 0.4 * r2); // mais densa no meio, contorno rasgado
          float corte = 0.05 + vForma.z * vForma.z * 0.6;   // ao envelhecer, some primeiro onde é rala
          float a = vCor.a * smoothstep(corte, corte + 0.7, corpo);
          if (a < 0.004) discard;
          vec3 N = normalize(vec3(vC * 0.7 + (n - 0.5) * 1.5, sqrt(max(0.05, 1.0 - r2))));
          float sol = 0.35 + 0.65 * clamp(dot(N, vSolV) * 0.5 + 0.5, 0.0, 1.0);
          vec3 luz = mix(uChao, uCeu, 0.62 + N.y * 0.3) + uSol * vLuz.x * sol + vec3(1.0, 0.65, 0.33) * min(vLuz.y, 4.0) * (vLuz.y > 4.0 ? 0.4 : 1.0)
            + vec3(1.0, 0.24, 0.035) * max(vLuz.y - 4.0, 0.0) * n * n * n * 2.2 + vClarao * 0.2; // acima disso é fogo dentro da nuvem
          gl_FragColor = vec4(vCor.rgb * luz * RECIPROCAL_PI, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  /*
   * cor: THREE.Color · s0/s1: raio inicial e final (m) · a: opacidade máxima · drag: freio do ar ·
   * rise: aceleração vertical (fumaça quente sobe, poeira assenta) · L: luz do local, de probe()
   */
  emit(x, y, z, vx, vy, vz, life, s0, s1, cor, a, drag, rise, L, sopro = 1) {
    if (this.list.length >= this.max) this.free.push(this.list.shift()); // sai a mais antiga
    const p = this.free.pop();
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz;
    p.life = life; p.t = 0; p.s0 = s0; p.s1 = s1; p.r = cor.r; p.g = cor.g; p.b = cor.b; p.a = a;
    p.drag = drag; p.rise = rise; p.heat = 0; p.hold = false; // hold: cortina, sustenta a densidade até perto do fim
    // brasa: a nuvem nasce acesa e esfria
    p.sun = L.sun; p.lamp = L.lamp; p.cap = L.cap;
    p.sopro = L.sun ? sopro : sopro * 0.25; // dentro dos prédios quase não venta
    p.rot = Math.random() * 6.283; p.spin = (Math.random() - 0.5) * 0.7; p.seed = Math.random();
    this.list.push(p);
    return p;
  }

  clear() {
    this.free.push(...this.list.splice(0));
    this.mesh.geometry.instanceCount = 0; this.mesh.visible = false;
  }

  update(dt) {
    const L = this.list, b = this.buf.array;
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i];
      p.t += dt;
      if (p.t >= p.life) { this.free.push(p); continue; }
      const k0 = p.t / p.life, k = p.hold ? Math.max(0, (k0 - 0.82) / 0.18) : k0, dr = Math.exp(-p.drag * dt), w = Math.min(1, p.t * 1.2) * p.sopro * 0.35;
      p.vx *= dr; p.vy = p.vy * dr + p.rise * dt; p.vz *= dr;
      p.x += (p.vx + this.wind.x * w) * dt; p.y += p.vy * dt; p.z += (p.vz + this.wind.z * w) * dt;
      const s = p.s0 + (p.s1 - p.s0) * (1 - Math.exp(-3.2 * (p.hold ? Math.min(1, k0 * 5) : k))) * 1.04; // abre rápido e depois devagar
      p.y = Math.max(s * 0.3, Math.min(p.y, p.cap - s * 0.45));
      p.rot += p.spin * dt;
      const o = n * STRIDE;
      b[o] = p.x; b[o + 1] = p.y; b[o + 2] = p.z; b[o + 3] = s;
      b[o + 4] = p.r; b[o + 5] = p.g; b[o + 6] = p.b; b[o + 7] = p.a * Math.min(1, p.t / (p.hold ? 0.5 : 0.05)) * Math.pow(1 - k, 0.8);
      b[o + 8] = p.rot; b[o + 9] = p.seed; b[o + 10] = k; b[o + 11] = p.sun; b[o + 12] = p.lamp + (p.heat && p.heat * Math.exp(-p.t * 5.5));
      L[n++] = p;
    }
    L.length = n;
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0;
    if (n) { this.buf.clearUpdateRanges(); this.buf.addUpdateRange(0, n * STRIDE); this.buf.needsUpdate = true; }
  }
}
