// Câmera em primeira pessoa: tranco do tiro, passada, tremida de dano e abertura do campo de visão.
// Nada aqui muda para onde a mira aponta: só há deslocamento, inclinação e campo de visão, de modo que
// o centro da tela continua sendo o ponto exato do disparo. O que desvia a mira é o recuo (js/player.js).
import { settings } from './settings.js';
import { clamp, damp, lerp } from './utils.js';

// Mola amortecida, estável também com poucos quadros por segundo.
export class Spring {
  constructor(freq, amort) { this.w = freq; this.z = amort; this.x = 0; this.v = 0; }
  hit(peak) { this.v += peak * this.w * 2; } // chega a cerca de "peak" e volta
  reset() { this.x = this.v = 0; }
  step(dt) {
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this.v += (-this.w * this.w * this.x - 2 * this.z * this.w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

const DEG = Math.PI / 180;
const wave = (t, a, b, c) => Math.sin(t * a) * 0.5 + Math.sin(t * b + 1.7) * 0.3 + Math.sin(t * c + 4.1) * 0.2;

export class ViewMotion {
  constructor() {
    this.back = new Spring(26, 0.62);  // m, para trás no tiro
    this.roll = new Spring(17, 0.42);  // graus
    this.side = new Spring(15, 0.6);   // m, empurrão do impacto
    this.lens = new Spring(22, 0.7);   // graus de campo de visão no tiro
    this.amp = 0; this.run = 0; this.t = 0; this.scopeWas = 0; this.open = 0;
  }

  reset() { for (const s of [this.back, this.roll, this.side, this.lens]) s.reset(); this.amp = this.run = this.open = this.scopeWas = 0; }

  // Tiro: armas pesadas empurram mais o corpo.
  shot(recoil, ads) {
    const k = clamp(recoil / 4, 0.12, 1.7) * lerp(1, 0.7, ads);
    this.back.hit(0.03 * k);
    this.roll.hit((Math.random() < 0.5 ? -1 : 1) * (0.25 + Math.random() * 0.35) * k);
    this.lens.hit(1.5 * k);
  }

  // Dano: o corpo é empurrado para longe de onde veio e a cabeça tomba para o mesmo lado.
  hurt(dx, dz, yaw, dmg) {
    const l = Math.hypot(dx, dz) || 1, right = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / l; // 1 = atacante à direita
    const k = clamp(dmg / 35, 0.25, 1.4), s = Math.abs(right) < 0.25 ? (Math.random() < 0.5 ? -0.5 : 0.5) : right;
    this.side.hit(-0.05 * s * k);
    this.roll.hit(3.2 * s * k);
    return s * k;
  }

  // o: { speed, ground, sprint, ads, scope, phase, shake, land }
  apply(camera, dt, o) {
    const m = settings.cameraMotion;
    this.t += dt;
    this.amp = damp(this.amp, o.ground && o.speed > 0.6 ? Math.min(1, o.speed / 5) : 0, 9, dt);
    this.run = damp(this.run, o.sprint, 8, dt);
    const back = this.back.step(dt), roll = this.roll.step(dt), side = this.side.step(dt);
    const calm = 1 - Math.max(o.ads * 0.8, o.scope * 0.92);
    // passada: o corpo desce quando o pé toca o chão e oscila de um lado para o outro
    const a = this.amp * calm * m, r = this.run, p = o.phase * Math.PI;
    let y = -Math.cos(p * 2) * lerp(0.018, 0.042, r) * a, x = Math.sin(p) * lerp(0.012, 0.03, r) * a;
    let z = Math.sin(p) * lerp(0.22, 0.75, r) * a;
    // tremida: ondas rápidas e contínuas, sem saltos de um quadro para o outro
    const s = Math.min(1.5, o.shake) * m;
    if (s > 0.004) {
      x += wave(this.t, 71, 113, 47) * 0.028 * s; y += wave(this.t, 83, 59, 131) * 0.024 * s;
      z += wave(this.t, 67, 101, 43) * 2.1 * s * lerp(1, 0.5, o.scope);
    }
    x += side * m; z += (roll + (o.land || 0) * 6) * m * lerp(1, 0.6, o.scope);
    // eixos da própria câmera
    camera.rotation.z = z * DEG;
    camera.translateX(x); camera.translateZ(back * m);
    camera.position.y += y;
  }

  // Campo de visão somado ao da mira: abre na corrida, no coice e quando a luneta chega ao olho ou sai dele.
  fov(dt, base, sprint, scope) {
    const m = settings.cameraMotion, lens = this.lens.step(dt);
    const v = dt > 0 ? (scope - this.scopeWas) / dt : 0;
    this.scopeWas = scope;
    // respiro: antes de a ampliação começar, e de novo ao voltar para a visão normal
    this.open = damp(this.open, v > 0 && scope < 0.42 ? 7 : v < 0 && scope < 0.5 ? 4 : 0, 16, dt);
    return (sprint * 6 * m + this.open * Math.max(m, 0.4)) * (1 - clamp((scope - 0.4) / 0.3, 0, 1)) + lens * m * (base / settings.fov);
  }
}
