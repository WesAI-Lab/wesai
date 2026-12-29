export const NINJA_BEST_SCORE_KEY = 'wesai_ninja_best_score';
export const NINJA_MUTED_KEY = 'wesai_ninja_muted';

export const NINJA_CANVAS_WIDTH = 480;
export const NINJA_CANVAS_HEIGHT = 210;
export const NINJA_GROUND_Y = 170;

export const NINJA_PHYSICS = {
  gravity: 0.72,
  jumpPower: -11.6,
  doubleJumpPower: -10.8,
  baseSpeed: 4.8,
  maxSpeed: 10.5,
  speedStep: 0.38,
  speedScoreInterval: 10,
  maxJumps: 2,
  hitboxInset: 4,
  minSpawnFrames: 54,
  baseSpawnFrames: 94,
  spawnDecayFactor: 0.55,
  flyingMinScore: 5,
  flyingChance: 0.35,
  maxDtScale: 2.5,
} as const;

export type NinjaAiPhase = 'idle' | 'waiting' | 'streaming' | 'ready';

export interface NinjaPlayerState {
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  jumps: number;
  stride: number;
  grounded: boolean;
}

export type NinjaObstacleKind = 'spike' | 'shuriken';

export interface NinjaObstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: NinjaObstacleKind;
  angle: number;
  passed: boolean;
}

export interface NinjaParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface NinjaThemeColors {
  isDark: boolean;
  skyTop: string;
  skyBottom: string;
  celestial: string;
  hillFar: string;
  hillNear: string;
  ground: string;
  groundAccent: string;
  groundDetail: string;
  ninjaBody: string;
  ninjaMask: string;
  ninjaEye: string;
  scarfPrimary: string;
  scarfSecondary: string;
  obstacleSpike: string;
  obstacleSpikeHighlight: string;
  shurikenBlade: string;
  shurikenCore: string;
  dust: string;
}

export function createInitialNinja(): NinjaPlayerState {
  const h = 32;
  return {
    x: 52,
    y: NINJA_GROUND_Y - h,
    w: 24,
    h,
    vy: 0,
    jumps: 0,
    stride: 0,
    grounded: true,
  };
}

export function computeNinjaSpeed(score: number): number {
  const increment = Math.floor(score / NINJA_PHYSICS.speedScoreInterval) * NINJA_PHYSICS.speedStep;
  return Math.min(NINJA_PHYSICS.maxSpeed, NINJA_PHYSICS.baseSpeed + increment);
}

export function computeSpawnInterval(score: number): number {
  return Math.max(
    NINJA_PHYSICS.minSpawnFrames,
    NINJA_PHYSICS.baseSpawnFrames - Math.floor(score * NINJA_PHYSICS.spawnDecayFactor)
  );
}

export function applyNinjaJump(player: NinjaPlayerState): { jumped: boolean; isDoubleJump: boolean } {
  if (player.jumps >= NINJA_PHYSICS.maxJumps) {
    return { jumped: false, isDoubleJump: false };
  }
  const isDoubleJump = player.jumps === 1;
  player.vy = isDoubleJump ? NINJA_PHYSICS.doubleJumpPower : NINJA_PHYSICS.jumpPower;
  player.jumps += 1;
  player.grounded = false;
  return { jumped: true, isDoubleJump };
}

export function stepNinjaPlayer(player: NinjaPlayerState, dtScale: number): { landed: boolean } {
  const wasGrounded = player.grounded;
  player.vy += NINJA_PHYSICS.gravity * dtScale;
  player.y += player.vy * dtScale;

  if (player.y >= NINJA_GROUND_Y - player.h) {
    player.y = NINJA_GROUND_Y - player.h;
    player.vy = 0;
    player.jumps = 0;
    player.grounded = true;
    player.stride += 0.24 * dtScale;
    return { landed: !wasGrounded };
  }

  player.grounded = false;
  return { landed: false };
}

export function checkNinjaCollision(player: NinjaPlayerState, obs: NinjaObstacle): boolean {
  const inset = NINJA_PHYSICS.hitboxInset;
  const obsInset = obs.kind === 'spike' ? 3 : 2;
  return (
    player.x + inset < obs.x + obs.w - obsInset &&
    player.x + player.w - inset > obs.x + obsInset &&
    player.y + inset < obs.y + obs.h - obsInset &&
    player.y + player.h - inset > obs.y + obsInset
  );
}

export function createNinjaObstacle(
  score: number,
  randomValue: number = Math.random(),
  spawnX: number = NINJA_CANVAS_WIDTH + 20
): NinjaObstacle {
  const isShuriken =
    score > NINJA_PHYSICS.flyingMinScore && randomValue > 1 - NINJA_PHYSICS.flyingChance;
  if (isShuriken) {
    const size = 20;
    const altOffset = randomValue > 0.85 ? 64 : 46;
    return {
      x: spawnX,
      y: NINJA_GROUND_Y - altOffset,
      w: size,
      h: size,
      kind: 'shuriken',
      angle: 0,
      passed: false,
    };
  }
  const height = 24;
  return {
    x: spawnX,
    y: NINJA_GROUND_Y - height,
    w: 18,
    h: height,
    kind: 'spike',
    angle: 0,
    passed: false,
  };
}

export function clampDtScale(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 1;
  return Math.min(NINJA_PHYSICS.maxDtScale, elapsedMs / (1000 / 60));
}

export function getNinjaAiPhase(
  isLoading: boolean,
  isAwaitingFirstToken: boolean,
  trackResponse: boolean = true
): NinjaAiPhase {
  if (!isLoading) return trackResponse ? 'ready' : 'idle';
  return isAwaitingFirstToken ? 'waiting' : 'streaming';
}

export function readNinjaBestScore(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(NINJA_BEST_SCORE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

export function writeNinjaBestScore(score: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const safeScore = Math.max(0, Math.floor(score));
    window.localStorage.setItem(NINJA_BEST_SCORE_KEY, String(safeScore));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function readNinjaMuted(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(NINJA_MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeNinjaMuted(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(NINJA_MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function rgbTripletToCss(triplet: string, fallback: string, alpha?: number): string {
  const parts = triplet.trim().split(/\s+/).map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return fallback;
  }
  const [r, g, b] = parts;
  return alpha === undefined ? `rgb(${r} ${g} ${b})` : `rgb(${r} ${g} ${b} / ${alpha})`;
}

export function sampleNinjaThemeColors(): NinjaThemeColors {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      isDark: true,
      skyTop: '#09090d',
      skyBottom: '#14151c',
      celestial: 'rgb(243 244 247 / 0.88)',
      hillFar: '#16171f',
      hillNear: '#1e1f28',
      ground: '#1f2027',
      groundAccent: '#34d399',
      groundDetail: 'rgb(255 255 255 / 0.08)',
      ninjaBody: '#f4f4f5',
      ninjaMask: '#18181b',
      ninjaEye: '#34d399',
      scarfPrimary: '#34d399',
      scarfSecondary: '#22d3ee',
      obstacleSpike: '#f43f5e',
      obstacleSpikeHighlight: '#fda4af',
      shurikenBlade: '#e4e4e7',
      shurikenCore: '#f43f5e',
      dust: 'rgb(244 244 245 / 0.45)',
    };
  }

  const root = document.documentElement;
  const isDark = root.classList.contains('dark');
  const styles = window.getComputedStyle(root);

  const accentRaw = styles.getPropertyValue('--accent-rgb');
  const accentSecondaryRaw = styles.getPropertyValue('--accent-secondary-rgb');
  const accentSolidStartRaw = styles.getPropertyValue('--accent-solid-start-rgb');
  const accentInkLightRaw = styles.getPropertyValue('--accent-ink-light-rgb');

  const accent = rgbTripletToCss(accentRaw, '#34d399');
  const accentSecondary = rgbTripletToCss(accentSecondaryRaw, '#22d3ee');
  const accentSolidStart = rgbTripletToCss(accentSolidStartRaw, accent);
  const accentInkLight = rgbTripletToCss(accentInkLightRaw, '#047857');

  if (isDark) {
    return {
      isDark: true,
      skyTop: '#09090d',
      skyBottom: '#14151c',
      celestial: 'rgb(243 244 247 / 0.85)',
      hillFar: '#14151d',
      hillNear: '#1b1d26',
      ground: '#1f2027',
      groundAccent: accent,
      groundDetail: 'rgb(255 255 255 / 0.08)',
      ninjaBody: '#f4f4f5',
      ninjaMask: '#18181b',
      ninjaEye: accent,
      scarfPrimary: accent,
      scarfSecondary: accentSecondary,
      obstacleSpike: '#f43f5e',
      obstacleSpikeHighlight: '#fda4af',
      shurikenBlade: '#e4e4e7',
      shurikenCore: '#f43f5e',
      dust: rgbTripletToCss(accentRaw, 'rgb(244 244 245 / 0.45)', 0.42),
    };
  }

  return {
    isDark: false,
    skyTop: '#eef0f5',
    skyBottom: '#f8f9fc',
    celestial: rgbTripletToCss(accentSolidStartRaw, 'rgb(4 120 87 / 0.16)', 0.2),
    hillFar: '#e4e7ee',
    hillNear: '#d8dce5',
    ground: '#cfd4df',
    groundAccent: accentInkLight,
    groundDetail: 'rgb(24 24 27 / 0.08)',
    ninjaBody: '#18181b',
    ninjaMask: '#27272a',
    ninjaEye: '#ffffff',
    scarfPrimary: accentSolidStart,
    scarfSecondary: accentInkLight,
    obstacleSpike: '#e11d48',
    obstacleSpikeHighlight: '#fb7185',
    shurikenBlade: '#27272a',
    shurikenCore: '#e11d48',
    dust: rgbTripletToCss(accentInkLightRaw, 'rgb(24 24 27 / 0.25)', 0.28),
  };
}
