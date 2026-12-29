import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Gamepad2, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import clsx from 'clsx';
import { useDialogFocus } from '../hooks/useDialogFocus';
import {
  NINJA_CANVAS_HEIGHT,
  NINJA_CANVAS_WIDTH,
  NINJA_GROUND_Y,
  applyNinjaJump,
  checkNinjaCollision,
  clampDtScale,
  computeNinjaSpeed,
  computeSpawnInterval,
  createInitialNinja,
  createNinjaObstacle,
  readNinjaBestScore,
  readNinjaMuted,
  sampleNinjaThemeColors,
  stepNinjaPlayer,
  writeNinjaBestScore,
  writeNinjaMuted,
  type NinjaAiPhase,
  type NinjaObstacle,
  type NinjaParticle,
  type NinjaThemeColors,
} from '../utils/ninjaGameUtils';

interface NinjaGameModalProps {
  isOpen: boolean;
  onClose: () => void;
  aiPhase: NinjaAiPhase;
  waitingLabel?: string;
}

type AudioKind = 'jump' | 'double' | 'milestone' | 'hit';

function playSynthSound(
  audioCtxRef: React.MutableRefObject<AudioContext | null>,
  kind: AudioKind
): void {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtor();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'jump') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.08);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      osc.start(now);
      osc.stop(now + 0.1);
    } else if (kind === 'double') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.09);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === 'milestone') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.07);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.18);
      gain.gain.setValueAtTime(0.065, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

const NinjaGameModal: React.FC<NinjaGameModalProps> = ({
  isOpen,
  onClose,
  aiPhase,
  waitingLabel = 'Analyzing Codex...',
}) => {
  const [score, setScore] = useState(0);
  const [highScore, setHighScore] = useState(() => readNinjaBestScore());
  const [isNewBest, setIsNewBest] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [isMuted, setIsMuted] = useState(() => readNinjaMuted());

  const dialogRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const jumpActionRef = useRef<() => void>(() => {});
  const highScoreRef = useRef(highScore);
  const isMutedRef = useRef(isMuted);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const themeRef = useRef<NinjaThemeColors>(sampleNinjaThemeColors());

  useEffect(() => {
    highScoreRef.current = highScore;
  }, [highScore]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useDialogFocus(isOpen, dialogRef, onClose, canvasRef);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      writeNinjaMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Configure crisp DPR scaling while keeping logical coordinate space 480x210
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = NINJA_CANVAS_WIDTH * dpr;
    canvas.height = NINJA_CANVAS_HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    themeRef.current = sampleNinjaThemeColors();
    const observer = new MutationObserver(() => {
      themeRef.current = sampleNinjaThemeColors();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-palette'],
    });

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let animationId = 0;
    let lastTime = performance.now();
    let ninja = createInitialNinja();
    let obstacles: NinjaObstacle[] = [];
    let particles: NinjaParticle[] = [];
    let frameAccumulator = 0;
    let nextSpawnAt = 72;
    let currentScore = 0;
    let speed = computeNinjaSpeed(0);
    let scrollOffset = 0;
    let isDead = false;
    let runSetBest = false;

    const emitParticles = (x: number, y: number, count: number, color: string, spread = 2.6) => {
      if (reducedMotion) return;
      for (let i = 0; i < count; i += 1) {
        particles.push({
          x,
          y,
          vx: (Math.random() - 0.5) * spread - 0.8,
          vy: -Math.random() * 2.4 - 0.5,
          size: 2 + Math.random() * 2.2,
          life: 0,
          maxLife: 16 + Math.random() * 10,
          color,
        });
      }
    };

    const resetRun = () => {
      ninja = createInitialNinja();
      obstacles = [];
      particles = [];
      frameAccumulator = 0;
      nextSpawnAt = 70;
      currentScore = 0;
      speed = computeNinjaSpeed(0);
      isDead = false;
      runSetBest = false;
      setScore(0);
      setIsNewBest(false);
      setGameOver(false);
    };

    const triggerJump = () => {
      if (isDead) {
        resetRun();
        return;
      }
      const { jumped, isDoubleJump } = applyNinjaJump(ninja);
      if (jumped) {
        const theme = themeRef.current;
        emitParticles(
          ninja.x + ninja.w / 2,
          ninja.y + ninja.h,
          isDoubleJump ? 6 : 5,
          isDoubleJump ? theme.scarfPrimary : theme.dust,
          isDoubleJump ? 3.4 : 2.6
        );
        if (!isMutedRef.current) {
          playSynthSound(audioCtxRef, isDoubleJump ? 'double' : 'jump');
        }
      }
    };

    jumpActionRef.current = triggerJump;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        const active = document.activeElement;
        if (active instanceof HTMLButtonElement) {
          return;
        }
        e.preventDefault();
        triggerJump();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      e.preventDefault();
      canvas.focus({ preventScroll: true });
      triggerJump();
    };

    window.addEventListener('keydown', handleKeyDown);
    canvas.addEventListener('pointerdown', handlePointerDown);

    // Deterministic star coordinates for dark mode backdrop
    const stars = [
      { x: 42, y: 26, r: 1.1 },
      { x: 108, y: 48, r: 1.3 },
      { x: 176, y: 20, r: 1 },
      { x: 244, y: 38, r: 1.2 },
      { x: 318, y: 22, r: 1 },
      { x: 364, y: 54, r: 1.4 },
      { x: 448, y: 30, r: 1.1 },
    ];

    const drawScenery = (theme: NinjaThemeColors) => {
      const sky = ctx.createLinearGradient(0, 0, 0, NINJA_GROUND_Y);
      sky.addColorStop(0, theme.skyTop);
      sky.addColorStop(1, theme.skyBottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, NINJA_CANVAS_WIDTH, NINJA_CANVAS_HEIGHT);

      if (theme.isDark) {
        ctx.fillStyle = 'rgb(243 244 247 / 0.35)';
        for (const s of stars) {
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Moon / Sun disc
      ctx.fillStyle = theme.celestial;
      ctx.beginPath();
      ctx.arc(402, 42, 16, 0, Math.PI * 2);
      ctx.fill();

      // Subtle parallax hills (muted when reduced-motion is preferred)
      const farShift = reducedMotion ? 0 : (scrollOffset * 0.16) % 160;
      ctx.fillStyle = theme.hillFar;
      ctx.beginPath();
      ctx.moveTo(0, NINJA_GROUND_Y);
      for (let x = -160; x <= NINJA_CANVAS_WIDTH + 160; x += 80) {
        ctx.lineTo(x - farShift + 40, NINJA_GROUND_Y - 38);
        ctx.lineTo(x - farShift + 80, NINJA_GROUND_Y - 12);
      }
      ctx.lineTo(NINJA_CANVAS_WIDTH, NINJA_GROUND_Y);
      ctx.closePath();
      ctx.fill();

      const nearShift = reducedMotion ? 0 : (scrollOffset * 0.35) % 120;
      ctx.fillStyle = theme.hillNear;
      ctx.beginPath();
      ctx.moveTo(0, NINJA_GROUND_Y);
      for (let x = -120; x <= NINJA_CANVAS_WIDTH + 120; x += 60) {
        ctx.lineTo(x - nearShift + 30, NINJA_GROUND_Y - 20);
        ctx.lineTo(x - nearShift + 60, NINJA_GROUND_Y - 4);
      }
      ctx.lineTo(NINJA_CANVAS_WIDTH, NINJA_GROUND_Y);
      ctx.closePath();
      ctx.fill();

      // Ground track
      ctx.fillStyle = theme.ground;
      ctx.fillRect(0, NINJA_GROUND_Y, NINJA_CANVAS_WIDTH, NINJA_CANVAS_HEIGHT - NINJA_GROUND_Y);

      // Theme-accent horizon line
      ctx.fillStyle = theme.groundAccent;
      ctx.fillRect(0, NINJA_GROUND_Y, NINJA_CANVAS_WIDTH, 2);

      // Subtle scrolling ground pebbles
      const tickShift = reducedMotion ? 0 : scrollOffset % 48;
      ctx.fillStyle = theme.groundDetail;
      for (let x = -48; x <= NINJA_CANVAS_WIDTH + 48; x += 48) {
        ctx.fillRect(x - tickShift + 10, NINJA_GROUND_Y + 12, 10, 2);
        ctx.fillRect(x - tickShift + 30, NINJA_GROUND_Y + 24, 6, 2);
      }
    };

    const drawNinja = (theme: NinjaThemeColors) => {
      const { x, y, w, h, grounded, stride, vy } = ninja;

      // Ground shadow
      if (y < NINJA_GROUND_Y - h + 1) {
        const dist = Math.max(0, NINJA_GROUND_Y - (y + h));
        const shadowScale = Math.max(0.35, 1 - dist / 140);
        ctx.fillStyle = theme.isDark ? 'rgb(0 0 0 / 0.35)' : 'rgb(24 24 27 / 0.14)';
        ctx.beginPath();
        ctx.ellipse(x + w / 2, NINJA_GROUND_Y + 4, (w * 0.52) * shadowScale, 3 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Flowing dual-segment accent headband scarf
      const scarfY = y + 7;
      const tailWave = reducedMotion ? 0 : Math.sin(scrollOffset * 0.25) * 2.5;
      const lift = Math.max(-5, Math.min(8, -vy * 0.55));
      ctx.strokeStyle = theme.scarfSecondary;
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x + 1, scarfY);
      ctx.quadraticCurveTo(x - 10, scarfY + lift * 0.4 + tailWave, x - 20, scarfY + lift + tailWave * 1.1);
      ctx.stroke();

      ctx.strokeStyle = theme.scarfPrimary;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 2, scarfY - 1);
      ctx.quadraticCurveTo(x - 8, scarfY - 3 + lift * 0.3 - tailWave * 0.6, x - 16, scarfY + lift * 0.7 - tailWave);
      ctx.stroke();

      // Ninja torso & head
      ctx.fillStyle = theme.ninjaBody;
      ctx.beginPath();
      ctx.roundRect(x, y, w, h - 5, 5);
      ctx.fill();

      // Animated stride legs
      const legOffset = grounded && !reducedMotion ? Math.sin(stride) * 4 : 3;
      ctx.fillRect(x + 4 + legOffset * 0.5, y + h - 7, 5, 7);
      ctx.fillRect(x + w - 9 - legOffset * 0.5, y + h - 7, 5, 7);

      // Headband across forehead
      ctx.fillStyle = theme.scarfPrimary;
      ctx.fillRect(x - 1, y + 5, w + 2, 5);

      // Visor / mask slit & glowing theme eye
      ctx.fillStyle = theme.ninjaMask;
      ctx.fillRect(x + 11, y + 11, 11, 5);
      ctx.fillStyle = theme.ninjaEye;
      ctx.fillRect(x + 16, y + 12.5, 4, 2);
    };

    const drawObstacles = (theme: NinjaThemeColors) => {
      for (const obs of obstacles) {
        if (obs.kind === 'shuriken') {
          const cx = obs.x + obs.w / 2;
          const cy = obs.y + obs.h / 2;
          const r = obs.w / 2;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(obs.angle);
          ctx.fillStyle = theme.shurikenBlade;
          for (let i = 0; i < 4; i += 1) {
            ctx.rotate(Math.PI / 2);
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.lineTo(3.5, -2.5);
            ctx.lineTo(0, 0);
            ctx.lineTo(-3.5, -2.5);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = theme.shurikenCore;
          ctx.beginPath();
          ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else {
          ctx.fillStyle = theme.obstacleSpike;
          ctx.beginPath();
          ctx.moveTo(obs.x, obs.y + obs.h);
          ctx.lineTo(obs.x + obs.w / 2, obs.y);
          ctx.lineTo(obs.x + obs.w, obs.y + obs.h);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = theme.obstacleSpikeHighlight;
          ctx.beginPath();
          ctx.moveTo(obs.x + obs.w / 2, obs.y + 3);
          ctx.lineTo(obs.x + obs.w * 0.68, obs.y + obs.h);
          ctx.lineTo(obs.x + obs.w / 2, obs.y + obs.h);
          ctx.closePath();
          ctx.fill();
        }
      }
    };

    const drawParticles = () => {
      for (const p of particles) {
        const alpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      const dtScale = clampDtScale(now - lastTime);
      lastTime = now;
      const theme = themeRef.current;

      if (!isDead) {
        speed = computeNinjaSpeed(currentScore);
        scrollOffset += speed * dtScale;
        frameAccumulator += dtScale;

        const { landed } = stepNinjaPlayer(ninja, dtScale);
        if (landed) {
          emitParticles(ninja.x + ninja.w / 2, NINJA_GROUND_Y, 4, theme.dust, 2.4);
        }

        if (frameAccumulator >= nextSpawnAt) {
          obstacles.push(createNinjaObstacle(currentScore));
          frameAccumulator = 0;
          nextSpawnAt = computeSpawnInterval(currentScore);
        }

        for (let i = obstacles.length - 1; i >= 0; i -= 1) {
          const obs = obstacles[i];
          obs.x -= speed * dtScale;
          if (obs.kind === 'shuriken') {
            obs.angle -= (reducedMotion ? 0.08 : 0.22) * dtScale;
          }

          if (!obs.passed && obs.x + obs.w < ninja.x) {
            obs.passed = true;
            currentScore += 1;
            setScore(currentScore);
            if (currentScore > highScoreRef.current) {
              highScoreRef.current = currentScore;
              runSetBest = true;
              setHighScore(currentScore);
              setIsNewBest(true);
              writeNinjaBestScore(currentScore);
            }
            if (currentScore % 10 === 0 && !isMutedRef.current) {
              playSynthSound(audioCtxRef, 'milestone');
            }
          }

          if (checkNinjaCollision(ninja, obs)) {
            isDead = true;
            setGameOver(true);
            setIsNewBest(runSetBest);
            emitParticles(ninja.x + ninja.w / 2, ninja.y + ninja.h / 2, 10, theme.obstacleSpike, 4.2);
            if (!isMutedRef.current) {
              playSynthSound(audioCtxRef, 'hit');
            }
          }

          if (obs.x + obs.w < -24) {
            obstacles.splice(i, 1);
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life += dtScale;
        p.x += p.vx * dtScale;
        p.y += p.vy * dtScale;
        p.vy += 0.14 * dtScale;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
        }
      }

      drawScenery(theme);
      drawParticles();
      drawObstacles(theme);
      drawNinja(theme);

      animationId = requestAnimationFrame(loop);
    };

    resetRun();
    animationId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animationId);
      observer.disconnect();
      window.removeEventListener('keydown', handleKeyDown);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      jumpActionRef.current = () => {};
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  if (!isOpen) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Ninja Jump mini-game"
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 dark:bg-black/75 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#111114] p-4 sm:p-5 text-zinc-900 dark:text-zinc-100 shadow-2xl animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-primary/12 text-accent-ink flex items-center justify-center shrink-0">
              <Gamepad2 size={17} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold leading-tight tracking-tight truncate">
                Ninja Jump
              </h2>
              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
                <span>Score {score}</span>
                <span aria-hidden="true">·</span>
                <span>Best {highScore}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute game sound' : 'Mute game sound'}
              title={isMuted ? 'Unmute' : 'Mute'}
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {isMuted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Ninja Jump"
              title="Close (Esc)"
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 sm:h-8 sm:w-8 inline-flex items-center justify-center rounded-lg text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-white/10 hover:text-zinc-900 dark:hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X size={17} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Live AI Status Row (hidden when invoked manually while idle) */}
        {aiPhase !== 'idle' && (
          <div
            role="status"
            aria-live="polite"
            className={clsx(
              'mb-3 flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors border',
              aiPhase === 'ready'
                ? 'border-primary/35 bg-primary/10 text-zinc-900 dark:text-zinc-100'
                : 'border-zinc-200/80 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.04] text-zinc-600 dark:text-zinc-300'
            )}
          >
            <span className="flex items-center gap-2 min-w-0">
              {aiPhase === 'ready' ? (
                <CheckCircle2 size={14} className="shrink-0 text-accent-ink" aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className="relative inline-flex h-2 w-2 shrink-0 rounded-full bg-accent-solid animate-pulse"
                />
              )}
              <span className="truncate font-medium">
                {aiPhase === 'ready'
                  ? 'Response ready'
                  : aiPhase === 'streaming'
                    ? 'Writing response...'
                    : waitingLabel}
              </span>
            </span>

            {aiPhase === 'ready' && (
              <button
                type="button"
                onClick={onClose}
                className="shrink-0 min-h-[32px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-accent-solid text-[11px] font-semibold whitespace-nowrap transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                View response
              </button>
            )}
          </div>
        )}

        {/* Game Arena */}
        <div className="relative overflow-hidden rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-[#09090d]">
          <canvas
            ref={canvasRef}
            tabIndex={0}
            aria-label="Ninja Jump game arena. Press Space, Up arrow, or tap to jump and double-jump."
            className="block w-full aspect-[16/7] cursor-pointer select-none touch-manipulation outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          />

          {gameOver && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80 dark:bg-[#09090d]/80 backdrop-blur-[2px] px-4 text-center animate-in fade-in duration-150">
              <p className="text-base font-semibold tracking-tight text-zinc-900 dark:text-white">
                Game Over
              </p>
              <p className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300">
                Score {score}
                <span className="mx-1.5" aria-hidden="true">·</span>
                Best {highScore}
                {isNewBest && score > 0 && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span className="font-sans font-semibold text-accent-ink">New best</span>
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => jumpActionRef.current()}
                className="mt-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-4 py-2 rounded-lg bg-accent-solid text-xs font-semibold whitespace-nowrap transition-opacity hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <RotateCcw size={13} aria-hidden="true" />
                Play Again
              </button>
            </div>
          )}
        </div>

        {/* Controls Hint */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
          <span>Space, Up, or tap to jump (double-jump)</span>
          <span>Alt+G or Esc to close</span>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default memo(NinjaGameModal);
