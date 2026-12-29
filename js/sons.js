// Ficha sonora do jogo: o timbre de cada arma, o som de cada piso e os tempos da recarga.
import { GESTURES, SHELLS } from './arms.js';
import { charAt, worldToCell } from './map.js';
import { clamp } from './utils.js';

// Camadas somadas ao estampido básico (config.js: sound). Cada arma tem a sua assinatura:
//   tom     afinação; dura: duração relativa    est  [Hz, ganho] estalo seco do projétil
//   corpo   [Hz, Q, ganho] ressonância da arma  mec  [Hz, atraso s, ganho] ferrolho ou corrediça
//   eco     [atraso s, ganho] volta do estampido nas construções
export const VOZES = {
  vp9: { tom: 1.05, est: [3400, 0.5], corpo: [900, 1.2, 0.35], mec: [3600, 0.045, 0.16] },
  brasa: { tom: 0.92, est: [2600, 0.7], corpo: [420, 1.6, 0.7], mec: [1900, 0.07, 0.16], eco: [0.2, 0.12] },
  guara: { tom: 1.18, est: [4200, 0.42], corpo: [1350, 1.4, 0.4], mec: [4600, 0.035, 0.2] },
  flecha: { tom: 1.3, est: [5600, 0.34], corpo: [2300, 2.4, 0.5], mec: [5600, 0.028, 0.14] },
  cobalto: { tom: 0.78, dura: 1.3, est: [3000, 0.7], corpo: [560, 2.4, 1], mec: [2700, 0.055, 0.24] },
  trovao: { tom: 1.05, est: [3700, 0.85], corpo: [560, 0.8, 0.6], eco: [0.16, 0.16] },
  ratel: { tom: 0.9, est: [3200, 0.36], corpo: [1150, 2.6, 0.5], mec: [2300, 0.032, 0.26] },
  tempest: { tom: 0.86, est: [2500, 0.55], corpo: [480, 1.5, 0.75], mec: [1500, 0.05, 0.28], eco: [0.17, 0.08] },
  kestrel: { tom: 1.08, dura: 0.9, est: [4200, 0.75], corpo: [1050, 1.3, 0.5], mec: [3300, 0.04, 0.16], eco: [0.15, 0.07] },
  albatroz: { tom: 1, dura: 1.5, est: [3300, 0.45], corpo: [860, 3, 1.3], mec: [2400, 0.05, 0.22], eco: [0.18, 0.07] },
  arraia: { tom: 1.42, dura: 0.62, est: [4900, 0.4], corpo: [1900, 2.4, 1.1], mec: [2900, 0.03, 0.3], eco: [0.13, 0.06] },
  longinus: { tom: 0.86, dura: 1.2, est: [3000, 1.2], corpo: [300, 1.2, 0.8], eco: [0.24, 0.24] },
  m82: { tom: 0.78, dura: 1.25, est: [2200, 0.7], corpo: [190, 1.1, 1.3], mec: [900, 0.1, 0.36], eco: [0.28, 0.26] },
  svd: { tom: 1.16, dura: 0.8, est: [3700, 0.7], corpo: [760, 2.2, 1.1], mec: [1800, 0.065, 0.28], eco: [0.21, 0.2] },
  spectre: { tom: 1, est: [1800, 0.1], corpo: [700, 1.6, 0.4], mec: [2600, 0.06, 0.1] },
  lr50: { tom: 1.4, dura: 0.85, est: [3300, 1.4], corpo: [880, 2.4, 0.9], eco: [0.34, 0.3] },
  cometa: { tom: 0.68, dura: 1.35, est: [1700, 0.6], corpo: [160, 1.4, 1.2], eco: [0.4, 0.32] },
  pipoca: { tom: 1.12, est: [2400, 1.4], corpo: [340, 4, 1.5], eco: [0.31, 0.38] },
  jujuba: { tom: 1.55, dura: 0.6, est: [4300, 1.1], corpo: [620, 1.5, 1.1], eco: [0.23, 0.22] },
  pirueta: { tom: 1.08, dura: 0.95, est: [2800, 0.6], corpo: [370, 2.8, 1.5], mec: [1250, 0.085, 0.42], eco: [0.26, 0.22] },
  bulldog: { tom: 0.95, est: [1900, 0.6], corpo: [330, 0.7, 0.95], eco: [0.19, 0.16] },
  m134: { tom: 1, est: [3000, 0.4], corpo: [620, 1.1, 0.5] },
  gl40: { tom: 0.8, est: [1200, 0.1], corpo: [260, 4, 1.1], mec: [1700, 0.05, 0.12] },
};

// ---------------------------------------------------------------- pisos
// baque [Hz, duração, ganho]  passada do solado [tipo, Hz, Q, duração, ganho]
// nivel iguala o volume entre os pisos; raspar [Hz, atraso, duração, ganho]  toca [Hz...] peça que ressoa
export const PISOS = {
  terra: { nivel: 1.35, baque: [150, 0.07, 0.75], solado: ['lowpass', 900, 0.7, 0.11, 0.95], raspar: [2600, 0.035, 0.09, 0.2] },
  areia: { nivel: 1.1, baque: [120, 0.06, 0.45], solado: ['bandpass', 1500, 0.5, 0.17, 0.95], raspar: [4200, 0.03, 0.15, 0.32] },
  grama: { baque: [110, 0.07, 0.6], solado: ['bandpass', 2700, 0.6, 0.15, 0.62], raspar: [5200, 0.05, 0.14, 0.36] },
  folhas: { nivel: 0.55, baque: [120, 0.05, 0.35], solado: ['bandpass', 3400, 0.7, 0.24, 0.95], raspar: [6200, 0.07, 0.2, 0.6] },
  concreto: { nivel: 1.5, baque: [185, 0.05, 0.7], solado: ['bandpass', 1900, 1.1, 0.045, 1.25], raspar: [4600, 0.05, 0.05, 0.22] },
  pedra: { nivel: 1, baque: [250, 0.04, 0.5], solado: ['bandpass', 3300, 2, 0.03, 1.9], raspar: [6000, 0.05, 0.07, 0.5], toca: [960] },
  madeira: { nivel: 0.65, baque: [128, 0.13, 1.25], solado: ['bandpass', 520, 2.2, 0.08, 1.35], raspar: [1900, 0.05, 0.04, 0.12], toca: [262] },
  metal: { baque: [160, 0.08, 0.6], solado: ['bandpass', 1300, 1.4, 0.05, 0.9], raspar: [5000, 0.02, 0.04, 0.25], toca: [418, 1130, 1870] },
  plastico: { nivel: 0.85, baque: [205, 0.1, 1], solado: ['bandpass', 820, 1.8, 0.06, 1], raspar: [2600, 0.03, 0.04, 0.12], toca: [330] },
};
const CHAO = { city: 'terra', night: 'terra', range: 'terra', jungle: 'grama', ruins: 'areia' };
const DENTRO = { city: 'concreto', night: 'concreto', range: 'concreto', jungle: 'madeira', ruins: 'pedra' };

export const pisosDe = (theme) => [CHAO[theme] || 'terra', DENTRO[theme] || 'concreto'];

// Debaixo de teto? (as copas não contam: as árvores não têm caixa acima do tronco)
export const coberto = (world, p) => !!world.raycast(p.x, p.y + 0.4, p.z, 0, 1, 0, 14);

// Em que piso está quem pisa em p.
export function pisoEm(world, map, p) {
  const theme = map.def.theme;
  let top = -1, mat = null;
  if (p.y > 0.05) {
    for (const b of world.boxes) {
      if (p.x < b.min[0] - 0.34 || p.x > b.max[0] + 0.34 || p.z < b.min[2] - 0.34 || p.z > b.max[2] + 0.34) continue;
      if (b.max[1] <= p.y + 0.08 && b.max[1] > p.y - 0.3 && b.max[1] > top) { top = b.max[1]; mat = b.mat; }
    }
    if (!mat && p.y > 2) return 'madeira'; // galho
  }
  if (mat) return mat === 'wood' ? 'madeira' : mat === 'metal' ? 'metal' : mat === 'plastic' ? 'plastico' : theme === 'jungle' || theme === 'ruins' ? 'pedra' : 'concreto';
  if (theme !== 'range' && charAt(worldToCell(p.x), worldToCell(p.z)) === 'v') return 'folhas';
  return (coberto(world, p) ? DENTRO : CHAO)[theme] || 'terra';
}

// ---------------------------------------------------------------- recarga
// Peso da arma no timbre das peças: 1 num fuzil, menor nas leves, maior nas pesadas.
export const peso = (def) => clamp(Math.pow(125 / (def.sound.low || 125), 0.4), 0.72, 1.7);

// Peças que soam na recarga, na fração em que o gesto (arms.js) as toca.
export function temposRecarga(def) {
  const G = GESTURES[def.model.type] || GESTURES.ar;
  switch (G.kind) {
    case 'pistol': return [[0.06, 'solta'], [0.62, 'encaixa'], [0.87, 'corredica']];
    case 'cyl': return [[0.09, 'tambor'], [0.24, 'capsulas'], [0.64, 'cartuchos'], [0.84, 'tambor']];
    case 'shell': return [...SHELLS.map((u) => [u, 'cartucho']), [0.905, 'abre'], [0.955, 'fecha']];
    case 'single': return [[0.08, 'destrava'], [0.14, 'abre'], [0.66, 'cartucho'], [0.86, 'fecha']];
    case 'rocket': return [[0.1, 'solta'], [0.58, 'desliza'], [0.72, 'encaixa'], [0.9, 'destrava']];
    case 'box': return [[0.1, 'destrava'], [0.27, 'solta'], [0.655, 'encaixa'], [0.78, 'fita'], [0.92, 'fecha']];
    default: return G.bolt ? [[0.24, 'solta'], [0.6, 'encaixa'], [0.86, 'abre'], [0.93, 'fecha']] : [[0.25, 'solta'], [0.645, 'encaixa'], [0.86, 'abre'], [0.92, 'fecha']];
  }
}
