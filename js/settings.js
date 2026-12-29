// Preferências do jogador, persistidas no localStorage quando disponível.

import { DIFFICULTY, PRIMARY_IDS, HEAVY_IDS, SECONDARY_IDS, MELEE_IDS } from './config.js';

const KEY = 'vertice.settings.v1';

export const QUALITY = {
  baixa: { label: 'Baixa', shadows: false, shadowSize: 512, pixelRatio: 1, lights: false, particles: 0.5 },
  media: { label: 'Média', shadows: true, shadowSize: 1024, pixelRatio: 1, lights: true, particles: 0.8 },
  alta: { label: 'Alta', shadows: true, shadowSize: 2048, pixelRatio: 1.5, lights: true, particles: 1 },
  ultra: { label: 'Ultra', shadows: true, shadowSize: 4096, pixelRatio: 2, lights: true, particles: 1 },
};

const DEFAULTS = {
  quality: 'alta',
  renderScale: 1,
  fov: 80,
  cameraMotion: 1, // balanço, tremida e abertura do campo de visão; a mira nunca depende disto
  showFps: false,
  master: 0.8,
  sfx: 0.9,
  music: 0.45,
  ambient: 0.6, // vento, bichos e rumores do mapa
  musicInGame: false,
  sensitivity: 1.0,
  touchSens: 1.0,
  controlMode: 'auto', // 'auto' | 'touch' | 'pc'
  scopeSens: 0.85,
  invertY: false,
  crosshairColor: '#6dff9e',
  crosshairDot: false,
  crosshairDynamic: true,
  radar: true,
  windHud: true,
  gore: 'completo', // 'completo' | 'leve' | 'sem'
  bulletCam: 'sempre', // 'sempre' | 'sniper' | 'off'
  loadout: { primary: 'tempest', secondary: 'vp9', melee: 'katana', fit: {} },
  match: { map: 'ferrugem', mode: 'team', bots: 7, difficulty: 'soldado', timeLimit: 8, scoreLimit: 25, rounds: 5, botsShoot: true },
  nickname: '',
  look: null,
  coop: { map: 'ferrugem', mode: 'team', bots: 6, difficulty: 'soldado', rounds: 5 },
};

// O que vem do armazenamento pode estar corrompido ou ter sido editado à mão: cada campo é conferido
// por tipo, faixa e lista de valores; o que não passa volta ao padrão, o resto é preservado.
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const num = (v, def, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);
const int = (v, def, min, max) => Math.round(num(v, def, min, max));
const one = (v, def, list) => (list.includes(v) ? v : def);
const bool = (v, def) => (typeof v === 'boolean' ? v : def);

const MAPS = ['ferrugem', 'noite', 'selva', 'ruinas'];
const DIFFS = Object.keys(DIFFICULTY);

function matchPrefs(raw, def, modes, maxBots) {
  const m = { ...def, ...obj(raw) };
  m.map = one(m.map, def.map, MAPS);
  m.mode = one(m.mode, def.mode, modes);
  m.difficulty = one(m.difficulty, def.difficulty, DIFFS);
  m.bots = int(m.bots, def.bots, 1, maxBots);
  m.rounds = int(m.rounds, def.rounds, 1, 10);
  if ('timeLimit' in def) m.timeLimit = num(m.timeLimit, def.timeLimit, 0, 60);
  if ('scoreLimit' in def) m.scoreLimit = int(m.scoreLimit, def.scoreLimit, 0, 100);
  if ('botsShoot' in def) m.botsShoot = bool(m.botsShoot, def.botsShoot);
  return m;
}

function sanitize(data) {
  const out = { ...DEFAULTS, ...data };
  const range = { fov: [65, 105], cameraMotion: [0, 1.5], renderScale: [0.5, 1], master: [0, 1], sfx: [0, 1], music: [0, 1], ambient: [0, 1], sensitivity: [0.1, 4], touchSens: [0.3, 3], scopeSens: [0.2, 2] };
  for (const [k, [min, max]] of Object.entries(range)) out[k] = num(out[k], DEFAULTS[k], min, max);
  for (const k of Object.keys(DEFAULTS)) if (typeof DEFAULTS[k] === 'boolean') out[k] = bool(out[k], DEFAULTS[k]);
  out.quality = one(out.quality, DEFAULTS.quality, Object.keys(QUALITY));
  out.controlMode = one(out.controlMode, DEFAULTS.controlMode, ['auto', 'touch', 'pc']);
  out.gore = one(out.gore, DEFAULTS.gore, ['completo', 'leve', 'sem']);
  out.bulletCam = one(out.bulletCam, DEFAULTS.bulletCam, ['sempre', 'sniper', 'off']);
  if (!/^#[0-9a-f]{6}$/i.test(out.crosshairColor)) out.crosshairColor = DEFAULTS.crosshairColor;
  if (typeof out.nickname !== 'string') out.nickname = '';

  const lo = { ...DEFAULTS.loadout, ...obj(data.loadout) };
  // a arma secreta do modo história não está nestas listas: volta ao padrão
  lo.primary = one(lo.primary, DEFAULTS.loadout.primary, [...PRIMARY_IDS, ...HEAVY_IDS]);
  lo.secondary = one(lo.secondary, DEFAULTS.loadout.secondary, SECONDARY_IDS);
  lo.melee = one(lo.melee, DEFAULTS.loadout.melee, MELEE_IDS);
  lo.fit = obj(lo.fit);
  out.loadout = lo;
  out.match = matchPrefs(data.match, DEFAULTS.match, ['team', 'ffa', 'training'], 11);
  out.coop = matchPrefs(data.coop, DEFAULTS.coop, ['team', 'training'], 8);

  // progresso da campanha: cada missão precisa ter pontuação e estrelas numéricas
  if (data.story !== undefined) {
    out.story = {};
    for (const [id, p] of Object.entries(obj(data.story))) {
      if (!p || typeof p !== 'object') continue;
      out.story[id] = { ...p, done: !!p.done, best: int(p.best, 0, 0, 1e7), stars: int(p.stars, 0, 0, 3), run: p.run && typeof p.run === 'object' ? p.run : undefined };
    }
  }
  for (const k of ['storyLoadouts', 'training', 'touchProfiles']) if (data[k] !== undefined) out[k] = obj(data[k]);
  if (data.xp !== undefined) out.xp = int(data.xp, 0, 0, 1e9);
  for (const k of ['rankId', 'rankSecret']) if (data[k] !== undefined && typeof data[k] !== 'string') delete out[k];
  return out;
}

function load() {
  let data = {};
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) data = obj(JSON.parse(raw));
  } catch (e) {
    data = {};
  }
  return sanitize(data);
}

export const settings = load();

export function saveSettings() {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch (e) {
    /* armazenamento indisponível: preferências valem só nesta sessão */
  }
}

export function resetSettings() {
  const keep = { loadout: settings.loadout, match: settings.match, coop: settings.coop, nickname: settings.nickname, look: settings.look, story: settings.story, storyLoadouts: settings.storyLoadouts, training: settings.training, xp: settings.xp, rankId: settings.rankId, rankSecret: settings.rankSecret, touchProfiles: settings.touchProfiles };
  Object.assign(settings, JSON.parse(JSON.stringify(DEFAULTS)), keep);
  saveSettings();
}
