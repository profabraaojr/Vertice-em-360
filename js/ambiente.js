// Som ambiente: vento, bichos e rumores ao longe, próprios de cada mapa. Fica bem abaixo dos passos
// e nunca usa sons que se confundam com alguém por perto.
import { rand } from './utils.js';

// vento [Hz, Q, ganho]  folha: chiado das copas  rumor: cidade ao longe  zumbido: rede elétrica [Hz, ganho]
// chuva: água no chão e, sob um teto, o tamborilar no telhado
// sala: ar parado dos interiores  bichos: [som, intervalo mínimo, máximo, ganho]
const NIVEL = 0.27; // medido em tests/sons.cjs contra o passo de um inimigo a 12 m
export const CENAS = {
  city: { vento: [420, 0.6, 0.5], rumor: 0.5, sala: 0.5, bichos: [['pardal', 5, 13, 0.34], ['trem', 45, 90, 0.4], ['rangido', 22, 48, 0.2]] },
  night: { vento: [340, 0.7, 0.45], rumor: 0.32, zumbido: [120, 0.07], sala: 0.55, chuva: 0.5, bichos: [['rangido', 22, 48, 0.2]] },
  jungle: { vento: [520, 0.5, 0.35], folha: 0.42, cigarra: 0.16, sala: 0.3, bichos: [['sabia', 4, 10, 0.36], ['tucano', 14, 30, 0.26], ['sapo', 9, 20, 0.26], ['pardal', 7, 16, 0.24]] },
  ruins: { vento: [480, 3.2, 0.95], sala: 0.65, cigarra: 0.06, bichos: [['gaviao', 20, 42, 0.3], ['pardal', 11, 24, 0.22], ['grilo', 2.2, 4.5, 0.06]] },
  range: { vento: [380, 0.6, 0.6], sala: 0.4, bichos: [['pardal', 8, 18, 0.26], ['gaviao', 35, 70, 0.22]] },
};

export class Ambience {
  constructor(engine) { this.e = engine; this.cena = null; this.t = 0; }

  start(theme) {
    const c = this.e.ctx, def = CENAS[theme] || CENAS.city;
    if (!c || (this.cena === def && this.bus)) return;
    this.stop();
    this.cena = def;
    const bus = this.bus = c.createGain();
    bus.gain.value = 0;
    bus.gain.setTargetAtTime(NIVEL, c.currentTime, 0.8);
    bus.connect(this.e.ambBus);
    // tudo o que vem de fora passa por este filtro, que fecha quando se entra numa construção
    this.fora = c.createBiquadFilter();
    this.fora.type = 'lowpass'; this.fora.frequency.value = 14000;
    this.fora.connect(bus);
    this.nos = [];
    const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const ruido = (type, f, q, v, to, rate = 1) => {
      const s = c.createBufferSource(), b = c.createBiquadFilter(), g = gain(v, to);
      s.buffer = this.e.noise; s.loop = true; s.playbackRate.value = rate;
      b.type = type; b.frequency.value = f; b.Q.value = q;
      s.connect(b).connect(g); s.start(0, Math.random() * 1.5);
      this.nos.push(s);
      return { b, g };
    };
    const osc = (type, f, v, to) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.connect(gain(v, to)); o.start(); this.nos.push(o); };
    const [vf, vq] = def.vento;
    this.vento = ruido('bandpass', vf, vq, 0, this.fora, 0.7);
    if (def.folha) this.folha = ruido('highpass', 2600, 0.5, 0, this.fora);
    if (def.rumor) ruido('lowpass', 150, 0.6, def.rumor * 0.22, this.fora, 0.5);
    if (def.chuva) {
      ruido('highpass', 1900, 0.4, def.chuva * 0.055, this.fora);
      ruido('bandpass', 620, 0.5, def.chuva * 0.08, this.fora, 0.8);
      this.telhado = ruido('bandpass', 900, 0.8, 0, bus, 0.55).g;
    }
    if (def.zumbido) { osc('sine', def.zumbido[0], def.zumbido[1] * 0.16, bus); osc('sine', def.zumbido[0] * 2, def.zumbido[1] * 0.06, bus); }
    if (def.cigarra) { // chiado de cigarra: faixa estreita que pulsa depressa
      const m = gain(0.5, gain(def.cigarra * 0.16, this.fora));
      osc('sine', 47, 0.5, m.gain);
      ruido('bandpass', 5400, 9, 1, m);
    }
    this.sala = ruido('lowpass', 210, 0.7, 0, bus, 0.6).g;
    this.timers = def.bichos.map(([, a, b]) => rand(Math.min(1, a), (a + b) / 2));
    this.dentro = 0;
  }

  stop() {
    if (!this.bus) return;
    const t = this.e.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(0, t, 0.15);
    for (const n of this.nos) n.stop(t + 1);
    const b = this.bus;
    setTimeout(() => b.disconnect(), 1300);
    this.bus = this.folha = this.telhado = this.cena = null;
  }

  // vel: vento da partida, m/s; dentro: sob um teto
  update(dt, vel, dentro) {
    if (!this.bus) return;
    const t = this.e.ctx.currentTime, d = this.cena;
    this.t += dt;
    this.dentro += ((dentro ? 1 : 0) - this.dentro) * Math.min(1, dt * 4);
    const k = 0.25 + Math.min(1, vel / 7) * 0.75, r = 0.85 + 0.15 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.23 + 1);
    this.vento.g.gain.setTargetAtTime(d.vento[2] * k * r * 0.2, t, 0.3);
    this.vento.b.frequency.setTargetAtTime(d.vento[0] * (0.75 + k * 0.6 * r), t, 0.4);
    if (this.folha) this.folha.g.gain.setTargetAtTime(d.folha * k * r * 0.035, t, 0.3);
    this.fora.frequency.setTargetAtTime(14000 * Math.pow(0.05, this.dentro), t, 0.1);
    if (this.telhado) this.telhado.gain.setTargetAtTime(d.chuva * this.dentro * 0.11, t, 0.2);
    this.sala.gain.setTargetAtTime(d.sala * this.dentro * 0.09, t, 0.2);
    for (let i = 0; i < d.bichos.length; i++) {
      if ((this.timers[i] -= dt) > 0) continue;
      const [som, a, b, g] = d.bichos[i];
      this.timers[i] = rand(a, b);
      this.bicho(som, g);
    }
  }

  // Um som avulso, vindo de uma direção qualquer do entorno.
  bicho(som, g) {
    const e = this.e, t = e.ctx.currentTime + 0.02, a = som.startsWith('grilo') ? (som === 'grilo' ? 0.8 : 3.6) : rand(0, Math.PI * 2);
    const p = e.ctx.createStereoPanner ? e.ctx.createStereoPanner() : e.ctx.createGain();
    if (p.pan) p.pan.value = Math.sin(a + (e.yaw || 0)) * 0.8;
    p.connect(this.fora);
    const nota = (at, dur, f0, f1, v, type = 'sine') => e.tone(p, t + at, dur, type, f0, f1, v * g * 0.3);
    switch (som) {
      case 'pardal': { const n = 2 + Math.floor(rand(0, 4)), f = rand(3200, 4300); for (let i = 0; i < n; i++) nota(i * rand(0.13, 0.19), 0.07, f * rand(0.95, 1.1), f * 0.78, 0.5); break; }
      case 'sabia': { let at = 0; for (let i = 0, n = 3 + Math.floor(rand(0, 3)); i < n; i++) { const f = [1700, 2050, 2300, 2600][Math.floor(rand(0, 4))], d = rand(0.12, 0.26); nota(at, d, f, f * rand(0.88, 1.15), 0.7); at += d + 0.05; } break; }
      case 'tucano': for (let i = 0; i < 4; i++) nota(i * 0.42, 0.16, 820, 640, 0.5, 'triangle'); break;
      case 'sapo': for (let i = 0; i < 3; i++) nota(i * 0.3, 0.14, 210, 165, 0.8, 'triangle'); break;
      case 'gaviao': nota(0, 0.9, 2700, 1750, 0.5); nota(0.02, 0.85, 5300, 3500, 0.1); break;
      case 'coruja': nota(0, 0.22, 430, 400, 0.8); nota(0.36, 0.5, 440, 385, 0.9); break;
      case 'grilo': for (let i = 0; i < 3; i++) nota(i * 0.045, 0.034, 4350, 4350, 0.8); break;
      case 'grilo2': for (let i = 0; i < 4; i++) nota(i * 0.04, 0.03, 3800, 3800, 0.8); break;
      case 'trem': for (const f of [311, 370, 466]) nota(0, 2.2, f, f * 0.985, 0.35, 'triangle'); break;
      case 'rangido': nota(0, 1.3, 240, 315, 0.5, 'sawtooth'); break;
      default: break;
    }
  }
}
