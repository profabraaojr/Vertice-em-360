// Efeitos de mundo: partículas, traçantes, marcas de bala e clarões dos bots.
import * as THREE from 'three';
import { bulletHole, muzzleFlash } from './textures.js';
import { DeathFx } from './mortes.js';
import { Smoke, probe, setWorldLight, worldLight } from './fumaca.js';
import { rand } from './utils.js';

const MAX_P = 900;
const c = (h) => new THREE.Color(h);
// cor da poeira que cada mapa solta: chão de fora, piso coberto e parede
const PALETTE = {
  city: { chao: c(0xb9a886), piso: c(0xb5b0a4), parede: c(0xc2b29e) },
  jungle: { chao: c(0x5a4a34), piso: c(0x7d6a4c), parede: c(0x8c8f7c) },
  ruins: { chao: c(0xdcb676), piso: c(0xcfae7c), parede: c(0xd8b480) },
  range: { chao: c(0xc2aa7c), piso: c(0xb5b0a4), parede: c(0xb5aea0) },
};
PALETTE.night = { ...PALETTE.city, chao: c(0x7d848c) }; // chão molhado: borrifo de água, não poeira
const C = { plastico: c(0x5a86c0), madeira: c(0xa98256), metal: c(0x8f9094), polvora: c(0xc9c9c6), fuligem: c(0x4a4744) };
// força do disparo para o tamanho das nuvens (1 = fuzil comum); chumbo e submetralhadora contam menos
const power = (def) => (def ? Math.max(0.45, Math.min(2.4, (def.pellets > 1 ? def.damage * 1.6 : def.damage) / 34)) : 1);
export { power };

class Particles {
  constructor(scene, blending) {
    this.count = MAX_P;
    this.pos = new Float32Array(MAX_P * 3);
    this.col = new Float32Array(MAX_P * 4);
    this.size = new Float32Array(MAX_P);
    this.vel = new Float32Array(MAX_P * 3);
    this.life = new Float32Array(MAX_P);
    this.max = new Float32Array(MAX_P);
    this.grav = new Float32Array(MAX_P);
    this.drag = new Float32Array(MAX_P);
    this.grow = new Float32Array(MAX_P);
    this.alpha0 = new Float32Array(MAX_P);
    this.next = 0;
    const g = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.posAttr);
    g.setAttribute('pcolor', this.colAttr);
    g.setAttribute('psize', this.sizeAttr);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending,
      uniforms: { uScale: { value: 500 }, ...worldLight },
      // brasas brilham sozinhas; lascas e gotas recebem a luz do mapa
      defines: blending === THREE.NormalBlending ? { ILUMINADA: 1 } : {},
      vertexShader: `attribute vec4 pcolor; attribute float psize; uniform float uScale; varying vec4 vColor;
        void main(){ vColor = pcolor; vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = psize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uSol, uCeu; varying vec4 vColor; void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
        if (d > 0.5) discard; float a = vColor.a * smoothstep(0.5, 0.15, d); gl_FragColor = vec4(vColor.rgb, a);
        #ifdef ILUMINADA
        gl_FragColor.rgb *= (uCeu + uSol * 0.6) * 0.3183 + 0.06;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #endif
        }`,
    });
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, size, r, g, b, a, grav = 0, drag = 0, grow = 0) {
    const i = this.next;
    this.next = (this.next + 1) % MAX_P;
    const i3 = i * 3, i4 = i * 4;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i4] = r; this.col[i4 + 1] = g; this.col[i4 + 2] = b; this.col[i4 + 3] = a;
    this.alpha0[i] = a;
    this.size[i] = size;
    this.life[i] = life; this.max[i] = life;
    this.grav[i] = grav; this.drag[i] = drag; this.grow[i] = grow;
  }

  update(dt) {
    for (let i = 0; i < MAX_P; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0) {
        this.col[i * 4 + 3] = 0;
        this.size[i] = 0;
        continue;
      }
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i3] *= dr; this.vel[i3 + 1] = this.vel[i3 + 1] * dr - this.grav[i] * dt; this.vel[i3 + 2] *= dr;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      if (this.pos[i3 + 1] < 0.01) { this.pos[i3 + 1] = 0.01; this.vel[i3 + 1] *= -0.3; }
      this.size[i] += this.grow[i] * dt;
      this.col[i * 4 + 3] = this.alpha0[i] * (this.life[i] / this.max[i]);
    }
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.density = 1;
    this.gore = 'completo'; // 'completo' | 'leve' | 'sem'
    this.deaths = new DeathFx(this);
    this.soft = new Particles(scene, THREE.NormalBlending);
    this.glow = new Particles(scene, THREE.AdditiveBlending);
    this.smoke = new Smoke(scene);
    this.tan = 0.7; // abertura da câmera: a luneta aproxima
    this.eye = this.world = this.map = this.wind = null; // preenchidos pelo jogo
    this._L = { sun: 1, lamp: 0, cap: 1e9 };
    this._sol = { sun: 1, lamp: 0, cap: 1e9 };
    this._p = new THREE.Vector3();

    // traçantes
    const tg = new THREE.BoxGeometry(0.018, 0.018, 1);
    tg.translate(0, 0, -0.5);
    this.tracers = [];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ mesh: m, active: false, o: new THREE.Vector3(), d: new THREE.Vector3(), dist: 0, head: 0, len: 4 });
    }
    this.tIdx = 0;

    // marcas de bala
    this.maxDecals = 160;
    const dg = new THREE.PlaneGeometry(0.13, 0.13);
    const dm = new THREE.MeshStandardMaterial({ map: bulletHole(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 });
    this.decals = new THREE.InstancedMesh(dg, dm, this.maxDecals);
    this.decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxDecals; i++) this.decals.setMatrixAt(i, zero);
    this.decals.frustumCulled = false;
    scene.add(this.decals);
    this.dIdx = 0;

    // clarões de disparo no mundo
    const fm = new THREE.SpriteMaterial({ map: muzzleFlash(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: 0xffcf8a, fog: false });
    this.flashMat = fm;
    this.beamFlashMat = fm.clone();
    this.beamFlashMat.color.setHex(0x8ff6ff);
    this.flashes = [];
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(fm);
      s.visible = false;
      scene.add(s);
      this.flashes.push({ s, t: 0 });
    }
    this.fIdx = 0;
    // luzes de clarão fixas na cena (mudar a contagem de luzes forçaria recompilar shaders)
    this.lights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 9, 2);
      scene.add(l);
      this.lights.push({ l, t: 0 });
    }
    this.lIdx = 0;

    // feixes de energia (núcleo claro + halo)
    const bg = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    bg.rotateX(Math.PI / 2);
    this.beams = [];
    for (let i = 0; i < 24; i++) {
      const core = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0x7ff0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      const halo = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0x0090ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      for (const m of [core, halo]) { m.visible = false; m.frustumCulled = false; scene.add(m); }
      this.beams.push({ core, halo, t: 0, life: 0.14 });
    }
    this.bIdx = 0;

    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._v = new THREE.Vector3();
    this._s = new THREE.Vector3(1, 1, 1);
    this._z = new THREE.Vector3(0, 0, 1);
  }

  setScale(height, fov) {
    const s = height / (2 * Math.tan((fov * Math.PI) / 360));
    this.tan = Math.tan((fov * Math.PI) / 360);
    this.soft.material.uniforms.uScale.value = s;
    this.glow.material.uniforms.uScale.value = s;
  }

  clear() {
    this.deaths.clear();
    for (const t of this.tracers) { t.active = false; t.mesh.visible = false; }
    for (const b of this.beams) { b.t = 0; b.core.visible = b.halo.visible = false; }
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.maxDecals; i++) this.decals.setMatrixAt(i, zero);
    this.decals.instanceMatrix.needsUpdate = true;
    for (const p of [this.soft, this.glow]) { p.life.fill(0); p.size.fill(0); }
    this.smoke.clear();
  }

  tracer(o, end, speed = 260) {
    const t = this.tracers[this.tIdx];
    this.tIdx = (this.tIdx + 1) % this.tracers.length;
    t.o.copy(o);
    t.d.subVectors(end, o);
    t.dist = t.d.length();
    if (t.dist < 1) return;
    t.d.divideScalar(t.dist);
    t.head = Math.min(2, t.dist);
    t.len = Math.min(5, t.dist * 0.5);
    t.speed = speed;
    t.active = true;
    t.mesh.visible = true;
  }

  decal(p, n) {
    this._v.set(p.x + n.x * 0.01, p.y + n.y * 0.01, p.z + n.z * 0.01);
    this._q.setFromUnitVectors(this._z, n);
    const r = new THREE.Quaternion().setFromAxisAngle(n, Math.random() * 6.28);
    this._q.premultiply(r);
    const sc = 0.7 + Math.random() * 0.6;
    this._s.set(sc, sc, sc);
    this._m.compose(this._v, this._q, this._s);
    this.decals.setMatrixAt(this.dIdx, this._m);
    this.dIdx = (this.dIdx + 1) % this.maxDecals;
    this.decals.instanceMatrix.needsUpdate = true;
  }

  // Quanto detalhe vale a pena num ponto: perto (ou aumentado pela luneta) tudo, longe só o essencial.
  detail(p) {
    if (!this.eye) return 1;
    const d = this.eye.distanceTo(p) * this.tan / 0.7;
    return d < 25 ? 1 : d < 60 ? 0.6 : d < 120 ? 0.35 : 0.2;
  }

  probe(p, ceiling) { return probe(this.world, this.map, p, this._L, ceiling); }

  // Impacto de projétil. pw: força do tiro (1 = fuzil comum).
  impact(p, n, mat, pw = 1) {
    this.decal(p, n);
    const lod = this.detail(p), k = this.density * lod, S = this.smoke, up = n.y > 0.5;
    const at = this._p.set(p.x + n.x * 0.04, p.y + n.y * 0.04, p.z + n.z * 0.04), L = this.probe(at);
    const floor = up && p.y < 0.2 && mat !== 'metal' && mat !== 'wood' && mat !== 'plastic';
    const pal = PALETTE[this.map && this.map.def.theme] || PALETTE.city;
    const cor = mat === 'plastic' ? C.plastico : mat === 'wood' ? C.madeira : mat === 'metal' ? C.metal : floor ? (L.sun || !this.roofed(at) ? pal.chao : pal.piso) : pal.parede;
    const num = (q) => Math.max(1, Math.round(q * k)), sz = 0.8 + 0.35 * pw;
    const jet = (q, v0, v1, spread, life, s0, s1, a, drag, rise) => {
      for (let i = 0; i < q; i++) {
        const v = rand(v0, v1);
        S.emit(at.x, at.y, at.z, n.x * v + rand(-spread, spread), n.y * v + rand(-spread, spread) * (up ? 0.2 : 1), n.z * v + rand(-spread, spread), life * rand(0.7, 1.25), s0, s1 * sz * rand(0.75, 1.25), cor, a, drag, rise, L);
      }
    };
    if (floor) {
      // coluna que sobe e tomba com o vento, mais a poeira rasteira que se abre em volta
      const terra = L.sun || !this.roofed(at);
      jet(num(terra ? 4 : 2), 1.2, 4.2 * (0.7 + 0.3 * pw), 0.45, 1.5, 0.05, terra ? 0.55 : 0.3, terra ? 0.85 : 0.5, 3, -0.25);
      for (let i = 0, q = num(terra ? 4 : 2); i < q; i++) { const a = rand(0, 6.28), v = rand(0.7, 1.7); S.emit(at.x, at.y, at.z, Math.cos(a) * v, 0.15, Math.sin(a) * v, rand(1.1, 2), 0.06, rand(0.32, 0.55) * sz, cor, 0.55, 2.4, 0, L); }
    } else if (mat === 'metal') {
      jet(1, 0.3, 0.8, 0.15, 0.7, 0.03, 0.16, 0.28, 2.5, 0.3);
    } else {
      const leve = mat === 'wood' || mat === 'plastic';
      jet(num(leve ? 2 : 4), 0.8, 2.8, 0.55, leve ? 0.7 : 1.2, 0.04, leve ? 0.2 : 0.34, leve ? 0.4 : 0.6, 3.2, -0.35);
      if (!leve) jet(1, 0.2, 0.5, 0.15, 2.4, 0.1, 0.45, 0.24, 1.2, -0.12); // véu que fica no ar e assenta
    }
    // lascas de reboco, terra ou madeira: caem, quicam e param
    if (mat !== 'metal') for (let i = 0, q = Math.round((floor ? 9 : 8) * k); i < q; i++) {
      const v = rand(1, floor ? 4.6 : 3.6), e = rand(0.45, 0.9);
      this.soft.emit(at.x, at.y, at.z, n.x * v + rand(-1.5, 1.5), n.y * v + rand(0.4, 2.2), n.z * v + rand(-1.5, 1.5), rand(0.6, 1.3), rand(0.014, mat === 'wood' ? 0.05 : 0.038), cor.r * e, cor.g * e, cor.b * e, 1, 9.8, 0.3, 0);
    }
    for (let i = 0, q = Math.round((mat === 'metal' ? 14 : floor || mat === 'wood' || mat === 'plastic' ? 1 : 4) * k); i < q; i++) {
      this.glow.emit(at.x, at.y, at.z,
        n.x * rand(2, 6) + rand(-2.8, 2.8), n.y * rand(2, 6) + rand(0, 3), n.z * rand(2, 6) + rand(-2.8, 2.8),
        rand(0.12, mat === 'metal' ? 0.5 : 0.28), rand(0.014, 0.03), 1, 0.7, 0.3, 1, 9, 0.5);
    }
  }

  // coberto por laje ou telhado (e não só na sombra de um muro)
  roofed(p) { return !!(this.world && this.world.raycast(p.x, p.y, p.z, 0, 1, 0, 14)); }

  // Gases do disparo na boca do cano e poeira que o sopro levanta quando o cano está perto do chão.
  gunSmoke(p, d, def, own = false) {
    if (def.beam) return;
    const lod = this.detail(p), pw = power(def), quiet = (def.flash ?? 1) < 0.3, S = this.smoke;
    if (lod < 0.3 && Math.random() > 0.4) return;
    const L = this.probe(p), q = own || lod < 0.6 ? 1 : 2, a = (own ? 0.15 : 0.24) * (quiet ? 0.6 : 1) * Math.min(1.7, 0.6 + pw * 0.4);
    for (let i = 0; i < q; i++) {
      const v = rand(1.6, 3.4);
      S.emit(p.x + d.x * 0.08, p.y + d.y * 0.08, p.z + d.z * 0.08, d.x * v + rand(-0.25, 0.25), d.y * v + rand(0, 0.35), d.z * v + rand(-0.25, 0.25),
        rand(0.8, 1.5), 0.03, rand(0.24, 0.4) * (0.7 + 0.4 * pw), C.polvora, a, 3.2, 0.35, L);
    }
    const w = this.world, reach = 1.15 + 0.2 * pw, h = w && !quiet && w.raycast(p.x, p.y, p.z, 0, -1, 0, reach);
    if (!h || (h.box && h.box.mat && h.box.mat !== 'concrete')) return;
    const f = (1.15 - h.t / reach) * pw * this.density;
    if (f < 0.15) return;
    const y = h.y + 0.05, pal = PALETTE[this.map && this.map.def.theme] || PALETTE.city, cor = h.ground ? pal.chao : pal.parede;
    for (let i = 0, m = Math.max(1, Math.round(Math.min(8, f * 8) * lod)); i < m; i++) {
      const g = rand(0, 6.28), v = rand(0.6, 1.8), e = rand(0.4, 2.6), x = p.x + d.x * e, z = p.z + d.z * e;
      S.emit(x, y, z, Math.cos(g) * v + d.x * 1.2, rand(0.1, 0.5), Math.sin(g) * v + d.z * 1.2, rand(1.1, 2.2), 0.1, rand(0.35, 0.65), cor, Math.min(0.5, 0.22 + f * 0.25), 2.2, 0.02, L);
    }
  }

  // Poeira do chão em volta de um corpo que cai.
  thud(p) {
    const L = this.probe(this._p.set(p.x, p.y + 0.1, p.z)), pal = PALETTE[this.map && this.map.def.theme] || PALETTE.city, cor = this.roofed(this._p) ? pal.piso : pal.chao;
    for (let i = 0, q = Math.max(2, Math.round(8 * this.density * this.detail(p))); i < q; i++) {
      const a = rand(0, 6.28), v = rand(0.5, 1.5);
      this.smoke.emit(p.x + Math.cos(a) * 0.35, p.y + 0.08, p.z + Math.sin(a) * 0.35, Math.cos(a) * v, rand(0.1, 0.4), Math.sin(a) * v, rand(0.9, 1.7), 0.1, rand(0.3, 0.55), cor, 0.3, 2.4, 0, L);
    }
  }

  // Explosão: bola de fumaça iluminada pelo clarão, anel de poeira rente ao chão e torrões.
  explosion(p, n) {
    const at = this._p.set(p.x + n.x * 0.3, p.y + n.y * 0.3 + 0.1, p.z + n.z * 0.3), L = this.probe(at, true), S = this.smoke, k = this.density, w = this.world;
    const pal = PALETTE[this.map && this.map.def.theme] || PALETTE.city, x = at.x, y = at.y, z = at.z, cap = L.cap;
    const free = (dx, dy, dz, far) => { const h = w && w.raycast(x, y, z, dx, dy, dz, far); return h ? h.t / far : 1; }; // freia antes da parede
    for (let i = 0, q = Math.round(20 * k); i < q; i++) {
      const a = rand(0, 6.28), e = rand(0.05, 1.2), c = Math.cos(e), dx = Math.cos(a) * c, dy = Math.sin(e), dz = Math.sin(a) * c, v = rand(2.5, 8) * free(dx, dy, dz, 3);
      const u = S.emit(x, y, z, dx * v, dy * v, dz * v, rand(3.5, 6.5), 0.75, rand(1.7, 3), i % 3 ? C.fuligem : pal.parede, 0.85, 2.2, 0.3, L);
      u.heat = i % 3 ? rand(60, 170) : 25;
    }
    if (y < 1.5) for (let i = 0, q = Math.round(14 * k); i < q; i++) {
      const a = (i / q) * 6.28 + rand(-0.2, 0.2), dx = Math.cos(a), dz = Math.sin(a), v = rand(6, 10) * free(dx, 0, dz, 4);
      S.emit(x, y - 0.1, z, dx * v, rand(0.2, 0.8), dz * v, rand(2.6, 4.6), 0.4, rand(1.1, 1.9), cap < 14 ? pal.piso : pal.chao, 0.5, 2.6, 0.02, L);
    }
    for (let i = 0; i < Math.round(26 * k); i++) this.soft.emit(x, y, z, rand(-6, 6) + n.x * 3, rand(2, 9), rand(-6, 6) + n.z * 3, rand(0.9, 1.8), rand(0.03, 0.08), pal.chao.r * 0.5, pal.chao.g * 0.5, pal.chao.b * 0.5, 1, 9.8, 0.3, 0);
  }

  // Poeira de um tiro longo, grande o bastante para ser vista pela luneta.
  dustCloud(p, k) {
    const cor = PALETTE.range.chao, L = this._sol;
    for (let i = 0; i < 6; i++) this.smoke.emit(p.x + rand(-0.3, 0.3) * k, p.y + 0.2 * k, p.z, rand(-1, 1) * k, rand(1, 3.4) * k, rand(-1, 1) * k, rand(1.6, 2.8), 0.4 * k, rand(1, 1.7) * k, cor, 0.7, 2, -0.1, L);
  }

  // Rastro do foguete e sopro traseiro da bazuca.
  trail(x, y, z) { this.smoke.emit(x, y, z, rand(-0.2, 0.2), rand(0, 0.3), rand(-0.2, 0.2), rand(1.4, 2.6), 0.08, rand(0.35, 0.6), C.polvora, 0.42, 1.4, 0.08, this._sol); }
  backblast(p, d) {
    const L = this.probe(p);
    for (let i = 0; i < Math.round(12 * this.density); i++) {
      const v = rand(2, 7);
      this.smoke.emit(p.x, p.y, p.z, -d.x * v + rand(-1, 1), -d.y * v + rand(-0.3, 0.8), -d.z * v + rand(-1, 1), rand(1.2, 2.4), 0.15, rand(0.5, 0.95), C.polvora, 0.4, 2.8, 0.15, L);
    }
  }

  blood(p, dir, head = false) {
    const n = Math.round((head ? 16 : 9) * this.density);
    if (this.gore === 'sem') { // sem sangue: só poeira da roupa
      for (let i = 0; i < n / 2; i++) this.soft.emit(p.x, p.y, p.z, rand(-0.8, 0.8) - dir.x * 0.5, rand(0, 0.9), rand(-0.8, 0.8) - dir.z * 0.5, rand(0.3, 0.6), rand(0.06, 0.12), 0.5, 0.47, 0.42, 0.45, 0.4, 2.5, 0.3);
      return;
    }
    for (let i = 0; i < n; i++) {
      this.soft.emit(p.x, p.y, p.z,
        dir.x * rand(0.5, 2.5) + rand(-1, 1), dir.y * rand(0.5, 2) + rand(-0.4, 1.4), dir.z * rand(0.5, 2.5) + rand(-1, 1),
        rand(0.3, 0.7), rand(0.05, 0.1), 0.42, 0.012, 0.012, 0.85, 7, 1.5, 0.08);
    }
  }

  beam(o, end) {
    const b = this.beams[this.bIdx];
    this.bIdx = (this.bIdx + 1) % this.beams.length;
    const len = o.distanceTo(end);
    if (len < 0.2) return;
    for (const m of [b.core, b.halo]) {
      m.position.copy(o).lerp(end, 0.5);
      m.lookAt(end);
      m.visible = true;
    }
    b.len = len;
    b.t = b.life;
    this.updateBeam(b);
  }

  updateBeam(b) {
    const k = b.t / b.life;
    b.core.scale.set(0.018 + 0.014 * k, 0.018 + 0.014 * k, b.len);
    b.halo.scale.set(0.085 * (0.4 + k), 0.085 * (0.4 + k), b.len);
    b.core.material.opacity = k;
    b.halo.material.opacity = 0.6 * k;
  }

  energyImpact(p, n) {
    const k = this.density;
    for (let i = 0; i < Math.round(12 * k); i++) {
      this.glow.emit(p.x, p.y, p.z,
        n.x * rand(1, 4) + rand(-2, 2), n.y * rand(1, 4) + rand(-1, 2.5), n.z * rand(1, 4) + rand(-2, 2),
        rand(0.15, 0.4), rand(0.02, 0.05), 0.35, 0.95, 1, 1, 4, 1.5);
    }
    this.glow.emit(p.x, p.y, p.z, 0, 0, 0, 0.12, 0.35, 0.5, 0.95, 1, 0.9, 0, 0, -1);
    this.soft.emit(p.x, p.y, p.z, n.x * 0.4, 0.5, n.z * 0.4, 0.8, 0.12, 0.06, 0.06, 0.07, 0.4, -0.3, 1, 0.4);
    this.decal(p, n);
  }

  energyHit(p, dir) {
    for (let i = 0; i < Math.round(10 * this.density); i++) {
      this.glow.emit(p.x, p.y, p.z, dir.x * rand(0.5, 2) + rand(-1.5, 1.5), rand(-0.5, 2), dir.z * rand(0.5, 2) + rand(-1.5, 1.5),
        rand(0.15, 0.35), rand(0.03, 0.06), 0.5, 1, 1, 1, 2, 2);
    }
    this.blood(p, dir, false);
  }

  // rastro luminoso de um corte de espada
  slash(p, dir) {
    const rx = -dir.z, rz = dir.x;
    for (let i = 0; i < 14; i++) {
      const t = (i / 13 - 0.5) * 0.9;
      this.glow.emit(p.x + rx * t, p.y + t * 0.5, p.z + rz * t, dir.x * 0.5, 0.1, dir.z * 0.5,
        0.18, 0.06, 1, 0.95, 0.9, 0.9, 0, 3);
    }
  }

  muzzle(p, dir, beam = false) {
    const f = this.flashes[this.fIdx];
    this.fIdx = (this.fIdx + 1) % this.flashes.length;
    f.s.position.copy(p);
    f.s.scale.setScalar(rand(0.35, 0.55));
    f.s.material.rotation = Math.random() * 6;
    f.s.visible = true;
    f.t = 0.05;
    const l = this.lights[this.lIdx];
    this.lIdx = (this.lIdx + 1) % this.lights.length;
    l.l.position.copy(p);
    l.l.color.setHex(beam ? 0x40d8ff : 0xffb060);
    l.l.intensity = 8;
    l.t = 0.05;
    f.s.material = beam ? this.beamFlashMat : this.flashMat;
  }

  playerMuzzleLight(p, beam = false) {
    const l = this.lights[this.lIdx];
    this.lIdx = (this.lIdx + 1) % this.lights.length;
    l.l.color.setHex(beam ? 0x40d8ff : 0xffb060);
    l.l.position.copy(p);
    l.l.intensity = 6;
    l.t = 0.04;
  }

  update(dt) {
    this.deaths.update(dt);
    if (this.map) setWorldLight(this.map);
    if (this.wind) this.wind.vector(this.smoke.wind);
    this.lights.forEach((l, i) => this.smoke.lights[i].set(l.l.position.x, l.l.position.y, l.l.position.z, l.l.intensity));
    this.smoke.max = this.density < 0.7 ? 120 : 320;
    this.smoke.update(dt);
    this.soft.update(dt);
    this.glow.update(dt);
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.head += t.speed * dt;
      const tail = t.head - t.len;
      if (tail >= t.dist) { t.active = false; t.mesh.visible = false; continue; }
      const h = Math.min(t.head, t.dist);
      const ta = Math.max(0, tail);
      const m = t.mesh;
      m.position.copy(t.o).addScaledVector(t.d, h);
      this._v.copy(m.position).sub(t.d);
      m.lookAt(this._v.x, this._v.y, this._v.z);
      m.rotateY(Math.PI);
      m.scale.set(1, 1, Math.max(0.01, h - ta));
    }
    for (const b of this.beams) {
      if (b.t <= 0) continue;
      b.t -= dt;
      if (b.t <= 0) { b.core.visible = b.halo.visible = false; continue; }
      this.updateBeam(b);
    }
    for (const f of this.flashes) {
      if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.s.visible = false; }
    }
    for (const l of this.lights) {
      if (l.t > 0) { l.t -= dt; if (l.t <= 0) l.l.intensity = 0; }
    }
  }
}
