// Granadas de mão: fragmentação (Pinha) e fumaça (Neblina).
// O voo é calculado em passos fixos, então a trajetória mostrada na mira é a mesma da granada lançada e,
// no multijogador, os convidados veem o mesmo caminho. Quem decide dano e fumaça é o anfitrião.
import * as THREE from 'three';
import { gunMat } from './guns.js';
import { WEAPONS, NADE_IDS } from './config.js';
import { Smoke, probe } from './fumaca.js';
import { clamp, rand, gauss } from './utils.js';

const H = 1 / 60, G = 9.8, R = 0.04; // passo (s), gravidade (m/s²) e raio (m)
const THROW = 15.5; // m/s, braço de quem lança
const ALIVE = 15, CLOUD = 3.7; // duração (s) e raio (m) da cortina de fumaça
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V(), _v = V(), _o = V(), _d = V();
const GREY = new THREE.Color(0xc4c8c6);

// ---------------------------------------------------------------- modelos
let geo = null;
function parts() {
  if (geo) return geo;
  // corpo em gomos: uma esfera alongada com sulcos em grade
  const U = 64, W = 44, pos = [], ix = [];
  const ridge = (x) => { const f = Math.abs((x % 1) - 0.5) * 2; return 1 - clamp((f - 0.72) / 0.2, 0, 1); };
  for (let j = 0; j <= W; j++) for (let i = 0; i <= U; i++) {
    const t = j / W, a = (i / U) * Math.PI * 2, ph = t * Math.PI;
    const belt = clamp(Math.min(t - 0.1, 0.9 - t) / 0.05, 0, 1);
    const r = 0.0275 * Math.pow(Math.sin(ph), 0.72) + 0.0042 * belt * ridge((i / U) * 8) * ridge((t - 0.1) / 0.8 * 5);
    pos.push(Math.cos(a) * r, Math.cos(ph) * 0.041, Math.sin(a) * r);
    if (i < U && j < W) { const k = j * (U + 1) + i; ix.push(k, k + 1, k + U + 1, k + 1, k + U + 2, k + U + 1); }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((v, i) => (i % 3 === 0 ? [pos[i] * 9, pos[i + 1] * 9] : [])), 2));
  body.setIndex(ix); body.computeVertexNormals();
  const lathe = (pts) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 28);
  const bar = (pts, w) => { // alavanca: lâmina dobrada que acompanha o corpo
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: 0.0006, bevelThickness: 0.0006, bevelSegments: 1 }).translate(0, 0, -w / 2);
  };
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#5d6660'; x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#d9d6c4'; x.fillRect(0, 168, 512, 22);
  x.font = 'bold 60px "Chakra Petch", "Arial Narrow", sans-serif'; x.textAlign = 'center';
  for (const u of [128, 384]) { x.fillText('NEBLINA', u, 92); x.font = 'bold 34px "Chakra Petch", "Arial Narrow", sans-serif'; x.fillText('FUMAÇA', u, 138); x.font = 'bold 60px "Chakra Petch", "Arial Narrow", sans-serif'; }
  for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${Math.random() < 0.5 ? '20,22,20' : '200,205,200'},${Math.random() * 0.16})`; x.fillRect(Math.random() * 512, Math.random() * 256, 1 + Math.random() * 14, 1 + Math.random() * 2); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  geo = {
    body, map,
    can: new THREE.CylinderGeometry(0.0285, 0.0285, 0.088, 32, 1, true),
    rims: lathe([[0, -0.047], [0.027, -0.047], [0.0302, -0.0455], [0.0302, -0.0425], [0.0285, -0.0415]]),
    lid: lathe([[0.0285, 0.0415], [0.0302, 0.0425], [0.0302, 0.0455], [0.027, 0.047], [0.024, 0.0445], [0.011, 0.0445], [0.011, 0.05], [0, 0.05]]),
    neck: lathe([[0.0135, 0.036], [0.0135, 0.043], [0.0115, 0.0435], [0.0115, 0.047], [0.0145, 0.0475], [0.0145, 0.063], [0.0125, 0.0655], [0, 0.0655]]),
    lever: bar([[-0.013, 0.0665], [0.014, 0.0665], [0.024, 0.0585], [0.0365, 0.012], [0.0375, -0.022], [0.0353, -0.022], [0.0342, 0.0115], [0.0225, 0.0565], [0.0132, 0.0642], [-0.013, 0.0642]], 0.0125),
    ring: new THREE.TorusGeometry(0.0145, 0.0012, 8, 30).rotateY(Math.PI / 2).translate(-0.0165, 0.046, 0.002),
    pin: new THREE.CylinderGeometry(0.0013, 0.0013, 0.036, 8).rotateX(Math.PI / 2).translate(-0.004, 0.0585, 0),
  };
  return geo;
}
let canMat = null;
// live: já lançada (sem argola nem alavanca)
export function buildGrenade(id, live = false) {
  const p = parts(), g = new THREE.Group();
  const add = (ge, m, y = 0) => { const o = new THREE.Mesh(ge, m); o.position.y = y; o.castShadow = true; g.add(o); return o; };
  const metal = gunMat('steel', 0x9a9c98), olive = gunMat('polymer', 0x2f4220);
  if (id === 'neblina') {
    canMat = canMat || new THREE.MeshStandardMaterial({ map: p.map, roughness: 0.6, metalness: 0.25 });
    add(p.can, canMat); add(p.rims, gunMat('polymer', 0x3c443f)); add(p.lid, gunMat('polymer', 0x3c443f)); add(p.neck, metal, 0.006);
  } else { add(p.body, olive); add(p.neck, metal); }
  const y = id === 'neblina' ? 0.006 : 0;
  if (!live) { add(p.lever, gunMat('polymer', id === 'neblina' ? 0x59615c : 0x3b5029), y); add(p.ring, metal, y); add(p.pin, metal, y); }
  return g;
}

// ---------------------------------------------------------------- voo
// Cada superfície: [quanto devolve, atrito, freio ao rolar em m/s²]
const QUIQUE = {
  terra: [0.3, 0.62, 7], areia: [0.1, 0.85, 14], grama: [0.2, 0.72, 10], concreto: [0.42, 0.5, 5.5], pedra: [0.45, 0.48, 5.2],
  madeira: [0.36, 0.45, 5.5], metal: [0.5, 0.34, 4.8], plastico: [0.46, 0.4, 5.2],
};
const MAT = { wood: 'madeira', metal: 'metal', plastic: 'plastico', concrete: 'concreto' };
const _w = V(), _n = V(), _u = V(), _q = new THREE.Quaternion();

// Um passo de H segundos. Devolve 1 ao quicar, 2 ao parar e 0 em voo livre ou rolando.
// No contato valem o choque de uma esfera rígida e o atrito de Coulomb: parte da velocidade vira giro.
// s: p, v, w (giro, rad/s), n (última normal), mat, vn (força da batida), solo (rolando)
export function flyStep(world, s) {
  if (s.rest) return 2;
  const { p, v } = s;
  if (!s.w) { s.w = V(); s.n = V(0, 1, 0); }
  v.y -= G * H;
  let left = H, out = 0;
  s.solo = false;
  for (let k = 0; k < 5 && left > 1e-5; k++) {
    const sp = v.length();
    if (sp < 1e-6) break;
    const h = world.sweep(p, v.x / sp, v.y / sp, v.z / sp, sp * left, R);
    if (!h) { p.addScaledVector(v, left); break; }
    p.addScaledVector(v, h.t / sp);
    left -= h.t / sp;
    const n = _n.set(h.nx, h.ny, h.nz);
    s.n.copy(n);
    s.mat = h.mat === 'chao' ? 'concrete' : h.mat;
    const piso = h.ground ? (world.raycast(p.x, p.y + 0.3, p.z, 0, 1, 0, 14) ? world.dentro : world.chao) : MAT[h.mat] || 'concreto';
    const [e0, mu, freio] = QUIQUE[piso] || QUIQUE.concreto;
    const vn = v.dot(n), slow = -vn < 0.55 && n.y > 0.6;
    const e = slow ? 0 : e0 * (1 - 0.25 * clamp((-vn - 3) / 12, 0, 1)); // batida forte amassa mais e devolve menos
    // atrito no ponto de contato: velocidade da superfície da esfera sobre o obstáculo
    v.addScaledVector(n, -vn);
    _u.copy(n).multiplyScalar(-R); _w.crossVectors(s.w, _u).add(v);
    const u = _w.length();
    if (u > 1e-6) {
      const j = Math.min(mu * (1 + e) * -vn, (2 / 7) * u); // agarra ou desliza
      _w.multiplyScalar(-j / u);
      v.add(_w);
      s.w.add(_u.cross(_w).multiplyScalar(5 / (2 * R * R)));
    }
    v.addScaledVector(n, -vn * e);
    p.addScaledVector(n, 2e-4);
    if (slow) { // sem força para quicar: rola e perde velocidade conforme o piso
      s.solo = true;
      const q = v.length(), f = Math.max(0, q - freio * H);
      if (f < 0.06 && n.y > 0.9) { v.set(0, 0, 0); s.w.set(0, 0, 0); s.rest = true; return 2; }
      const k = q > 1e-6 ? f / q : 0;
      v.multiplyScalar(k); s.w.multiplyScalar(k);
    } else { out = 1; s.vn = -vn; }
  }
  return out;
}

export class Grenades {
  constructor(game) {
    this.game = game;
    this.list = []; this.clouds = [];
    this.smoke = null; this.acc = 0; this.botCD = 0;
    this.seq = 1;
  }

  get allowed() { const c = this.game.config; return !!c && c.mode !== 'range'; }

  clear() {
    for (const n of this.list) n.mesh.removeFromParent();
    this.list = []; this.clouds = []; this.acc = 0; this.botCD = 0;
    if (this.smoke) this.smoke.clear();
    this.preview(null);
  }

  // ---------- lançamento ----------
  // ponto de saída e velocidade de quem lança olhando para (yaw, pitch)
  aim(p) {
    const g = this.game, pt = Math.min(1.45, p.pitch + 0.14);
    p.eyePos(_o);
    const c = Math.cos(pt);
    _d.set(-Math.sin(p.yaw) * c, Math.sin(pt), -Math.cos(p.yaw) * c);
    const o = _p.copy(_o); o.x += Math.cos(p.yaw) * 0.16 + _d.x * 0.35; o.y += _d.y * 0.35 - 0.06; o.z += -Math.sin(p.yaw) * 0.16 + _d.z * 0.35;
    // colado na parede ou na quina, sai do olho
    if (!g.world.clear(_o.x, _o.y, _o.z, o.x, o.y, o.z) || g.world.overlapsAny(o.x - R, o.y - R, o.z - R, o.x + R, o.y + R, o.z + R)) o.copy(_o);
    const v = _v.copy(_d).multiplyScalar(THROW);
    v.x += p.vel.x * 0.5; v.z += p.vel.z * 0.5;
    return { o, v };
  }

  // Jogador local solta a granada.
  playerThrow(p, id) {
    const g = this.game;
    if (!p.nades || !(p.nades[id] > 0)) return false;
    const { o, v } = this.aim(p);
    p.nades[id]--;
    p.spawnProtect = 0;
    g.audio.swing(false);
    if (g.isClient) g.net.toHost({ t: 'nade', k: id, o: [o.x, o.y, o.z], v: [v.x, v.y, v.z] });
    else this.launch(p, id, o, v);
    return true;
  }

  launch(shooter, id, o, v, visual = false, rid = 0, w = null) {
    const g = this.game, def = WEAPONS[id], mesh = buildGrenade(id, true);
    mesh.position.copy(o); g.scene.add(mesh);
    const n = { id: rid || this.seq++, kind: id, def, shooter, p: o.clone(), v: v.clone(), fuse: def.fuse, age: 0, mesh, visual, w: w || V(rand(-9, 9), rand(-4, 4), rand(-9, 9)), n: V(0, 1, 0), rest: false };
    this.list.push(n);
    if (!visual) {
      g.fxPush({ k: 'gr', id: -1, rid: n.id, g: id, p: [n.p.x, n.p.y, n.p.z], v: [n.v.x, n.v.y, n.v.z], w: [n.w.x, n.w.y, n.w.z] }); // o giro também decide o quique
      if (shooter && shooter.model && shooter.model.toss) shooter.model.toss();
    }
    if (id === 'pinha' && !mesh.userData.alert) { mesh.userData.alert = this.alertSprite(); g.scene.add(mesh.userData.alert); }
    return n;
  }

  drop(n) {
    n.mesh.removeFromParent();
    if (n.mesh.userData.alert) { n.mesh.userData.alert.material.dispose(); n.mesh.userData.alert.removeFromParent(); }
    const i = this.list.indexOf(n);
    if (i >= 0) this.list.splice(i, 1);
  }

  // Triângulo de aviso sobre a granada de fragmentação que caiu perto do jogador.
  alertSprite() {
    if (!this.alertTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const x = c.getContext('2d');
      x.fillStyle = '#ff4a3a'; x.strokeStyle = '#1a0a08'; x.lineWidth = 5; x.lineJoin = 'round';
      x.beginPath(); x.moveTo(32, 6); x.lineTo(59, 56); x.lineTo(5, 56); x.closePath(); x.fill(); x.stroke();
      x.fillStyle = '#fff'; x.fillRect(29, 23, 6, 17); x.fillRect(29, 44, 6, 6);
      this.alertTex = new THREE.CanvasTexture(c); this.alertTex.colorSpace = THREE.SRGBColorSpace;
    }
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.alertTex, depthTest: false, depthWrite: false, transparent: true, fog: false, toneMapped: false, sizeAttenuation: false }));
    s.scale.setScalar(0.045); s.renderOrder = 9; s.visible = false;
    return s;
  }

  // ---------- por quadro ----------
  update(dt) {
    const g = this.game;
    this.acc = Math.min(0.25, this.acc + dt);
    while (this.acc >= H) { this.acc -= H; for (const n of this.list) this.step(n); }
    for (const n of [...this.list]) {
      n.fuse -= dt; n.age += dt;
      n.mesh.position.copy(n.p);
      const giro = n.w.length();
      if (giro > 0.01) n.mesh.quaternion.premultiply(_q.setFromAxisAngle(_d.copy(n.w).divideScalar(giro), giro * dt)); // rola e gira com o próprio voo
      const al = n.mesh.userData.alert, pl = g.player;
      if (al) {
        al.visible = !!pl && pl.alive && n.p.distanceTo(pl.pos) < n.def.rocket.radius + 1.5;
        al.position.set(n.p.x, n.p.y + 0.32, n.p.z); al.material.opacity = 0.6 + 0.4 * Math.sin(n.age * 14);
      }
      if (n.fuse > 0) continue;
      if (n.visual) { if (n.fuse < -1.5) this.drop(n); continue; } // convidado: espera a ordem do anfitrião
      if (n.kind === 'pinha') {
        g.ordnance.explode(n.p.clone(), n.shooter, n.def, `g${n.id}`, V(0, 1, 0));
      } else { g.fxPush({ k: 'fu', id: -1, rid: n.id, p: [n.p.x, n.p.y, n.p.z] }); this.release(n.p); }
      this.drop(n);
    }
    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      c.t += dt;
      const due = Math.min(c.total, Math.ceil(c.total * Math.min(1, c.t / 2.2)));
      while (c.sent < due) { c.sent++; this.puff(c); }
      if (c.t > ALIVE + 2) this.clouds.splice(i, 1);
    }
    if (this.smoke) {
      const e = g.effects.smoke;
      this.smoke.wind = e.wind;
      e.lights.forEach((l, i) => this.smoke.lights[i].copy(l));
      this.smoke.update(dt);
    }
    // treino: a granada usada volta em alguns segundos
    if (g.config.mode === 'training') for (const c of g.combatants) {
      if (!c.alive || !c.nades || NADE_IDS.every((k) => c.nades[k] > 0)) { c.nadeVolta = 5; continue; }
      c.nadeVolta = (c.nadeVolta ?? 5) - dt;
      if (c.nadeVolta <= 0) { for (const k of NADE_IDS) c.nades[k] = 1; c.nadeVolta = 5; }
    }
    this.preview(g.player && g.player.alive && g.player.nadeAim ? g.player : null);
  }

  step(n) {
    const g = this.game, r = flyStep(g.world, n);
    if (r === 1 && n.vn > 0.8) g.audio.nadeBounce(n.p, n.mat, Math.min(1, n.vn / 7));
    if (n.rest) return;
    // bate num corpo e cai perto dele
    for (const c of g.combatants) {
      if (!c.alive || (c === n.shooter && n.age < 0.35)) continue;
      const dx = n.p.x - c.pos.x, dz = n.p.z - c.pos.z, d = Math.hypot(dx, dz), dy = n.p.y - c.pos.y;
      if (d > 0.36 || d < 1e-3 || dy < 0.15 || dy > (c.height || 1.8)) continue;
      const vn = (n.v.x * dx + n.v.z * dz) / d;
      if (vn < 0) { n.v.x = (n.v.x - (dx / d) * vn * 1.25) * 0.4; n.v.z = (n.v.z - (dz / d) * vn * 1.25) * 0.4; }
    }
  }

  // ---------- fumaça ----------
  release(p) {
    const g = this.game, k = g.effects.density || 1;
    if (!this.smoke) this.smoke = new Smoke(g.scene);
    const at = V(p.x, p.y + 0.12, p.z), L = probe(g.world, g.map, at, {}, true);
    this.clouds.push({ p: at, L, t: 0, sent: 0, total: Math.round(20 + 30 * k) });
    g.audio.nadeHiss(p);
  }

  puff(c) {
    const w = this.game.world, a = rand(0, 6.283), up = rand(0, 1), dx = Math.cos(a), dz = Math.sin(a);
    const h = w.raycast(c.p.x, c.p.y + 0.3, c.p.z, dx, 0, dz, CLOUD), room = h ? h.t : CLOUD;
    const far = Math.max(0, room - 0.5) * Math.sqrt(Math.random()) * 0.92, drag = 1.5; // para antes da parede
    const v = far * drag, s1 = rand(1.35, 1.95), e = rand(0.86, 1.06);
    GREY.setHex(0x8b908e).multiplyScalar(e);
    const q = this.smoke.emit(c.p.x, c.p.y, c.p.z, dx * v, up * 3.1, dz * v, ALIVE + rand(-0.6, 1.8) - c.t, 0.25, s1, GREY, 0.96, drag, 0, c.L, 0.05);
    q.hold = true;
  }

  // Raio da cortina ao longo do tempo: abre, sustenta e se desfaz.
  radius(c) { return CLOUD * clamp(c.t / 2.6, 0, 1) * clamp((ALIVE + 1 - c.t) / 2, 0, 1); }

  // A fumaça tapa a visão entre dois pontos?
  covered(ax, ay, az, bx, by, bz) {
    if (!this.clouds.length) return false;
    const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
    if (L < 1.8) return false; // colado, dá para ver
    for (const c of this.clouds) {
      const r = this.radius(c) * 0.9;
      if (r < 0.8) continue;
      const cx = c.p.x - ax, cy = c.p.y + 1.1 - ay, cz = c.p.z - az, t = (cx * dx + cy * dy + cz * dz) / L;
      const m2 = cx * cx + cy * cy + cz * cz - t * t, q = r * r - m2;
      if (q <= 0) continue;
      const half = Math.sqrt(q), inside = Math.min(L, t + half) - Math.max(0, t - half);
      if (inside > 1.5) return true;
    }
    return false;
  }

  // ---------- bots ----------
  // Granada de fragmentação perigosa perto deste ponto.
  threat(pos) {
    for (const n of this.list) if (n.kind === 'pinha' && n.age > 0.7 && Math.hypot(n.p.x - pos.x, n.p.z - pos.z) < 6.5 && Math.abs(n.p.y - pos.y) < 2.5) return n;
    return null;
  }

  // Velocidade para cair em (x, y, z) saindo de o; null se estiver fora do alcance ou houver obstáculo.
  solve(o, x, y, z, ang) {
    const dx = x - o.x, dz = z - o.z, d = Math.hypot(dx, dz), c = Math.cos(ang), den = 2 * c * c * (d * Math.tan(ang) - (y - o.y));
    if (den <= 0) return null;
    const sp = Math.sqrt((G * d * d) / den);
    if (sp > THROW + 3 || sp < 2) return null;
    const v = V((dx / d) * c * sp, Math.sin(ang) * sp, (dz / d) * c * sp), s = { p: o.clone(), v: v.clone(), rest: false };
    for (let i = 0; i < 150; i++) if (flyStep(this.game.world, s)) break;
    return Math.hypot(s.p.x - x, s.p.z - z) < 2.2 ? v : null; // a primeira batida precisa ser perto do alvo
  }

  botThrow(b, id, x, y, z, err = 0) {
    const g = this.game;
    b.eyePos(_o);
    const o = V(_o.x, _o.y + 0.1, _o.z);
    x += gauss() * err; z += gauss() * err;
    for (const ang of [0.55, 0.85, 1.1]) {
      const v = this.solve(o, x, y, z, ang);
      if (!v) continue;
      b.nades[id]--;
      b.spawnProtect = 0;
      this.launch(b, id, o, v);
      if (g.listenerPos.distanceToSquared(b.pos) < 500) g.audio.swing(false, b.pos);
      return true;
    }
    return false;
  }

  // ---------- trajetória na tela ----------
  preview(p) {
    if (!p) { if (this.arc) this.arc.visible = this.mark.visible = false; return; }
    if (!this.arc) {
      const ge = new THREE.BufferGeometry();
      ge.setAttribute('position', new THREE.BufferAttribute(new Float32Array(80 * 3), 3));
      this.arc = new THREE.Points(ge, new THREE.PointsMaterial({ color: 0xffd166, size: 5, sizeAttenuation: false, transparent: true, opacity: 0.9, depthWrite: false, fog: false, toneMapped: false }));
      this.arc.frustumCulled = false;
      this.mark = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 32), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, fog: false, toneMapped: false }));
      this.game.scene.add(this.arc, this.mark);
    }
    const { o, v } = this.aim(p), s = this.sim || (this.sim = { p: V(), v: V(), w: V(), n: V(0, 1, 0) }), a = this.arc.geometry.attributes.position;
    s.p.copy(o); s.v.copy(v); s.w.set(0, 0, 0); s.rest = false;
    let n = 0, hit = 0;
    for (let i = 0; i < 158 && !hit; i++) { hit = flyStep(this.game.world, s); if (i > 5 && i % 2 === 0) a.setXYZ(n++, s.p.x, s.p.y, s.p.z); }
    this.arc.geometry.setDrawRange(0, n); a.needsUpdate = true;
    this.arc.visible = true; this.mark.visible = !!hit;
    if (hit) {
      const h = s.n; // última superfície tocada
      this.mark.position.set(s.p.x - h.x * (R - 0.012), s.p.y - h.y * (R - 0.012), s.p.z - h.z * (R - 0.012));
      this.mark.quaternion.setFromUnitVectors(_d.set(0, 0, 1), h);
    }
  }

  // ---------- convidado ----------
  remote(f) {
    if (!WEAPONS[f.g] || !NADE_IDS.includes(f.g)) return;
    this.launch(null, f.g, V(...f.p), V(...f.v), true, f.rid, f.w ? V(...f.w) : V());
  }
  remoteSmoke(f) { this.gone(f.rid); this.release(V(...f.p)); }
  gone(rid) { const n = this.list.find((x) => x.id === rid); if (n) this.drop(n); }
}
