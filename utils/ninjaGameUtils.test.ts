import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  NINJA_GROUND_Y,
  NINJA_PHYSICS,
  applyNinjaJump,
  checkNinjaCollision,
  clampDtScale,
  computeNinjaSpeed,
  computeSpawnInterval,
  createInitialNinja,
  createNinjaObstacle,
  getNinjaAiPhase,
  readNinjaBestScore,
  readNinjaMuted,
  sampleNinjaThemeColors,
  stepNinjaPlayer,
  writeNinjaBestScore,
  writeNinjaMuted,
} from './ninjaGameUtils';

describe('ninjaGameUtils', () => {
  it('supports jump and double-jump then blocks triple jump until landing', () => {
    const ninja = createInitialNinja();
    assert.equal(ninja.grounded, true);
    assert.equal(ninja.jumps, 0);

    const first = applyNinjaJump(ninja);
    assert.deepEqual(first, { jumped: true, isDoubleJump: false });
    assert.equal(ninja.jumps, 1);
    assert.equal(ninja.grounded, false);

    const second = applyNinjaJump(ninja);
    assert.deepEqual(second, { jumped: true, isDoubleJump: true });
    assert.equal(ninja.jumps, 2);

    const third = applyNinjaJump(ninja);
    assert.deepEqual(third, { jumped: false, isDoubleJump: false });
    assert.equal(ninja.jumps, 2);

    let landed = false;
    for (let i = 0; i < 120 && !landed; i += 1) {
      landed = stepNinjaPlayer(ninja, 1).landed;
    }
    assert.equal(landed, true);
    assert.equal(ninja.grounded, true);
    assert.equal(ninja.jumps, 0);
    assert.equal(ninja.y, NINJA_GROUND_Y - ninja.h);
  });

  it('scales speed and spawn intervals within bounds and clamps delta time', () => {
    assert.equal(computeNinjaSpeed(0), NINJA_PHYSICS.baseSpeed);
    assert.ok(computeNinjaSpeed(20) > computeNinjaSpeed(0));
    assert.equal(computeNinjaSpeed(1000), NINJA_PHYSICS.maxSpeed);

    assert.equal(computeSpawnInterval(0), NINJA_PHYSICS.baseSpawnFrames);
    assert.equal(computeSpawnInterval(500), NINJA_PHYSICS.minSpawnFrames);

    assert.equal(clampDtScale(0), 1);
    assert.equal(clampDtScale(Number.NaN), 1);
    assert.ok(Math.abs(clampDtScale(1000 / 60) - 1) < 0.001);
    assert.equal(clampDtScale(500), NINJA_PHYSICS.maxDtScale);
  });

  it('spawns spikes early and shuriken after threshold score with accurate hitboxes', () => {
    const early = createNinjaObstacle(0, 0.99, 200);
    assert.equal(early.kind, 'spike');
    assert.equal(early.y, NINJA_GROUND_Y - early.h);

    const flying = createNinjaObstacle(12, 0.92, 200);
    assert.equal(flying.kind, 'shuriken');
    assert.ok(flying.y < NINJA_GROUND_Y - flying.h);

    const ninja = createInitialNinja();
    assert.equal(checkNinjaCollision(ninja, flying), false);

    const overlappingSpike = createNinjaObstacle(0, 0.1, ninja.x + 6);
    assert.equal(checkNinjaCollision(ninja, overlappingSpike), true);

    const farSpike = createNinjaObstacle(0, 0.1, ninja.x + 120);
    assert.equal(checkNinjaCollision(ninja, farSpike), false);
  });

  it('derives live AI phase transitions cleanly for the modal header', () => {
    assert.equal(getNinjaAiPhase(true, true), 'waiting');
    assert.equal(getNinjaAiPhase(true, false), 'streaming');
    assert.equal(getNinjaAiPhase(false, false), 'ready');
    assert.equal(getNinjaAiPhase(false, true), 'ready');
    assert.equal(getNinjaAiPhase(false, false, false), 'idle');
    assert.equal(getNinjaAiPhase(true, true, false), 'waiting');
  });

  it('persists best score and mute preference safely in localStorage', () => {
    assert.equal(readNinjaBestScore(), 0);
    assert.equal(readNinjaMuted(), false);

    const store = new Map<string, string>();
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window: unknown }).window = {
      localStorage: {
        getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };

    try {
      writeNinjaBestScore(18);
      assert.equal(readNinjaBestScore(), 18);
      writeNinjaBestScore(-5);
      assert.equal(readNinjaBestScore(), 0);

      writeNinjaMuted(true);
      assert.equal(readNinjaMuted(), true);
      writeNinjaMuted(false);
      assert.equal(readNinjaMuted(), false);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  });

  it('provides fallback theme colors outside the browser', () => {
    const theme = sampleNinjaThemeColors();
    assert.equal(theme.isDark, true);
    assert.ok(theme.scarfPrimary.length > 0);
    assert.ok(theme.obstacleSpike.length > 0);
  });
});
