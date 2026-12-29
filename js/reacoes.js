// Reações do corpo que se somam ao andar e à mira: salto, amortecimento da queda, impacto de tiro,
// coice da arma, respiração e arremesso. Também define as zonas de acerto, presas aos ossos.
import * as THREE from 'three';
import { Spring } from './camera.js';
import { clamp, damp } from './utils.js';

const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

export class Reactions {
  constructor() {
    this.air = 0; this.vy = 0; this.y = null; this.fly = false; this.breath = Math.random() * 9;
    this.dip = new Spring(15, 0.75);   // m, joelhos cedem ao pousar ou ao levar tiro na perna
    this.back = new Spring(16, 0.55);  // rad, tronco empurrado para trás ou para a frente
    this.twist = new Spring(15, 0.5);  // rad, ombro atingido recua
    this.side = new Spring(16, 0.55);  // rad
    this.kick = 0; this.since = 9; this.tossT = 1;
  }

  reset() { for (const s of [this.dip, this.back, this.twist, this.side]) s.reset(); this.air = this.kick = 0; this.fly = false; this.y = null; this.tossT = 1; }

  step(dt, c, def) {
    if (this.y === null || Math.abs(c.pos.y - this.y) > 1.5) { this.y = c.pos.y; this.vy = 0; }
    if (dt > 0) { this.vy = damp(this.vy, (c.pos.y - this.y) / dt, 25, dt); this.y = c.pos.y; }
    const fly = c.onGround === false;
    if (fly) this.fall = Math.min(this.fly ? this.fall : 0, this.vy);
    else if (this.fly && this.air > 0.3) this.dip.hit(clamp(-this.fall * 0.028, 0.02, 0.2));
    this.fly = fly;
    this.air = damp(this.air, fly ? 1 : 0, fly ? 11 : 18, dt);
    for (const s of [this.dip, this.back, this.twist, this.side]) s.step(dt);
    this.breath += dt;
    // coice: vale para o tiro que acabou de sair
    const w = c.weapon, since = w && w.sinceShot != null ? w.sinceShot : 9;
    if (since < this.since && since < 0.1 && def && !def.melee) this.kick = Math.min(1.6, this.kick * 0.5 + clamp((def.recoil || 1) / 2.2, 0.35, 1.4));
    this.since = since;
    this.kick = damp(this.kick, 0, 15, dt);
    if (this.tossT < 1) this.tossT = Math.min(1, this.tossT + dt / 0.62);
  }

  // Impacto: (dx, dz) é o rumo do projétil no mundo; `side`, de que lado do corpo ele entrou (-1 a 1).
  hurt(dx, dz, yaw, side, part, dmg) {
    const l = Math.hypot(dx, dz) || 1, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const x = (dx * cs - dz * sn) / l, z = (dx * sn + dz * cs) / l, k = clamp(dmg / 40, 0.35, 1.3);
    if (part === 'legs') { this.dip.hit(0.085 * k); this.side.hit(-x * 0.06 * k); return; }
    this.back.hit(z * 0.15 * k * (part === 'head' ? 1.25 : 1));
    this.side.hit(-x * 0.13 * k);
    this.twist.hit(-side * z * 0.24 * k);
  }

  toss() { this.tossT = 0; }
}

// Punho da mão esquerda no arremesso, em relação ao ombro, no espaço do tronco; w = peso do gesto.
const KEYS = [[0, 0, -0.05, -0.38], [0.16, -0.16, 0.34, 0.16], [0.42, 0.1, 0.2, -0.5], [0.62, 0.16, -0.22, -0.4], [1, 0.1, -0.2, -0.35]];
export function tossPose(t, out) {
  let i = 0;
  while (i < KEYS.length - 2 && t > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], k = smooth((t - a[0]) / (b[0] - a[0]));
  out.set(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k);
  return smooth(t / 0.12) * (1 - smooth((t - 0.62) / 0.38));
}

// ------------------------------------------------------------------ zonas de acerto
// Cápsulas: [parte, osso, ponto a, ponto b, raio]; pontos no espaço de repouso do modelo.
const P = (x, y, z) => new THREE.Vector3(x, y, z), off = (p, x, y, z) => p.clone().add(P(x, y, z));
export function buildZones(m) {
  const { J } = m, Z = [];
  Z.push(['head', 'head', off(J.neck, 0.036, 0.07, -0.05), off(J.neck, 0.036, 0.15, -0.055), 0.115]);
  Z.push(['body', 'upp', P(0.005, 1.08, 0.04), P(0.01, 1.36, 0.02), 0.178]);
  Z.push(['body', 'upp', off(J.shL, 0, -0.02, 0), off(J.shR, 0, -0.02, 0), 0.095]);
  Z.push(['body', 'pel', off(J.hipL, 0.01, 0.03, 0), off(J.hipR, -0.01, 0.03, 0), 0.115]);
  for (const s of ['L', 'R']) {
    Z.push(['legs', `th${s}`, J[`hip${s}`], J[`knee${s}`], 0.095]);
    Z.push(['legs', `sh${s}`, J[`knee${s}`], J[`ank${s}`], 0.08]);
    Z.push(['legs', `ft${s}`, off(J[`ank${s}`], 0, -0.045, 0.03), off(J[`ank${s}`], 0, -0.05, -0.13), 0.06]);
  }
  return Z;
}

const _a = P(0, 0, 0), _b = P(0, 0, 0), _o = P(0, 0, 0), _d = P(0, 0, 0);

// Distância até a cápsula ab de raio r, ou -1. (ox..) origem e (dx..) direção unitária.
export function rayCapsule(o, d, a, b, r) {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z, oax = o.x - a.x, oay = o.y - a.y, oaz = o.z - a.z;
  const baba = bax * bax + bay * bay + baz * baz, bard = bax * d.x + bay * d.y + baz * d.z, baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = d.x * oax + d.y * oay + d.z * oaz, oaoa = oax * oax + oay * oay + oaz * oaz;
  const A = baba - bard * bard;
  let y = baoa <= 0 ? -1 : baba + 1; // raio paralelo ao eixo: só as pontas
  if (A > 1e-9) {
    const B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba, h = B * B - A * C;
    if (h < 0) return -1;
    const t = (-B - Math.sqrt(h)) / A;
    y = baoa + t * bard;
    if (y > 0 && y < baba) return t;
  }
  const cx = y <= 0 ? oax : o.x - b.x, cy = y <= 0 ? oay : o.y - b.y, cz = y <= 0 ? oaz : o.z - b.z;
  const B = d.x * cx + d.y * cy + d.z * cz, h = B * B - (cx * cx + cy * cy + cz * cz - r * r);
  return h > 0 ? -B - Math.sqrt(h) : -1;
}

// Raio contra o corpo na pose atual. Devolve { t, part } ou null. Os braços só contam quando
// nada mais foi atingido: a arma e as mãos à frente do rosto não protegem a cabeça.
const HIT = { t: 0, part: 'body' };
export function hitBody(m, c, o, d, max) {
  const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw), x = o.x - c.pos.x, z = o.z - c.pos.z;
  _o.set(x * cs - z * sn, o.y - c.pos.y, x * sn + z * cs);
  _d.set(d.x * cs - d.z * sn, d.y, d.x * sn + d.z * cs);
  const { b, rest } = m;
  let best = max, part = null;
  for (const [p, bone, pa, pb, r] of m.zones) {
    const j = rest[bone], q = b[bone];
    _a.copy(pa).sub(j).applyQuaternion(q.quaternion).add(q.position);
    _b.copy(pb).sub(j).applyQuaternion(q.quaternion).add(q.position);
    const t = rayCapsule(_o, _d, _a, _b, r);
    if (t >= 0 && t < best) { best = t; part = p; }
  }
  if (!part) {
    for (const s of ['L', 'R']) for (const [f, g, r] of [['ua', 'fa', 0.075], ['fa', 'ha', 0.06]]) {
      const t = rayCapsule(_o, _d, b[f + s].position, b[g + s].position, r);
      if (t >= 0 && t < best) { best = t; part = 'body'; }
    }
  }
  if (!part) return null;
  HIT.t = best; HIT.part = part;
  return HIT;
}
