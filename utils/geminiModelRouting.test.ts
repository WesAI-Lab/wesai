import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SELECTABLE_GEMINI_MODELS,
  buildGeminiModelAvailabilityList,
  formatGeminiAvailabilityLabel,
  isValidSelectableGeminiModel,
  normalizeGeminiModelSelection,
  pickFirstAvailableGeminiModel,
  resolveGeminiModelChain,
  stripUnsupportedModelConfig,
  supportsThinkingForGeminiModel,
} from './geminiModelRouting';

const FALLBACKS = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;

test('normalizeGeminiModelSelection handles auto, empty, valid, and untrusted values', () => {
  assert.equal(normalizeGeminiModelSelection(null), null);
  assert.equal(normalizeGeminiModelSelection(undefined), null);
  assert.equal(normalizeGeminiModelSelection(''), null);
  assert.equal(normalizeGeminiModelSelection('   '), null);
  assert.equal(normalizeGeminiModelSelection('auto'), null);
  assert.equal(normalizeGeminiModelSelection('AUTO'), null);

  for (const model of SELECTABLE_GEMINI_MODELS) {
    assert.equal(normalizeGeminiModelSelection(model.id), model.id);
    assert.equal(normalizeGeminiModelSelection(` ${model.id} `), model.id);
    assert.equal(isValidSelectableGeminiModel(model.id), true);
  }

  // Reject deprecated or arbitrary model IDs
  assert.equal(normalizeGeminiModelSelection('gemini-1.5-pro'), null);
  assert.equal(normalizeGeminiModelSelection('gemini-2.0-flash'), null);
  assert.equal(normalizeGeminiModelSelection('gemini-4-carbon'), null);
  assert.equal(normalizeGeminiModelSelection('arbitrary-model'), null);
  assert.equal(isValidSelectableGeminiModel('gemini-1.5-pro'), false);
});

test('resolveGeminiModelChain uses mode default in Auto mode and prioritizes pinned model when set', () => {
  const autoChat = resolveGeminiModelChain({
    defaultModelForMode: 'gemini-helium',
    pinnedModel: null,
    fallbackModels: FALLBACKS,
    supportsFallback: true,
  });
  assert.equal(autoChat.isAuto, true);
  assert.equal(autoChat.primaryModel, 'gemini-helium');
  assert.deepEqual(autoChat.models, ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen']);

  const autoFast = resolveGeminiModelChain({
    defaultModelForMode: 'gemini-3.5-flash-lite',
    pinnedModel: 'auto',
    fallbackModels: FALLBACKS,
    supportsFallback: true,
  });
  assert.equal(autoFast.isAuto, true);
  assert.equal(autoFast.primaryModel, 'gemini-3.5-flash-lite');
  assert.deepEqual(autoFast.models, ['gemini-3.5-flash-lite', 'gemini-4-hydrogen']);

  const pinnedHydrogen = resolveGeminiModelChain({
    defaultModelForMode: 'gemini-helium',
    pinnedModel: 'gemini-4-hydrogen',
    fallbackModels: FALLBACKS,
    supportsFallback: true,
  });
  assert.equal(pinnedHydrogen.isAuto, false);
  assert.equal(pinnedHydrogen.primaryModel, 'gemini-4-hydrogen');
  assert.deepEqual(pinnedHydrogen.models, ['gemini-4-hydrogen', 'gemini-helium', 'gemini-3.5-flash-lite']);

  const pinnedNoFallback = resolveGeminiModelChain({
    defaultModelForMode: 'gemini-helium',
    pinnedModel: 'gemini-3.5-flash-lite',
    fallbackModels: FALLBACKS,
    supportsFallback: false,
  });
  assert.equal(pinnedNoFallback.isAuto, false);
  assert.deepEqual(pinnedNoFallback.models, ['gemini-3.5-flash-lite']);
});

test('stripUnsupportedModelConfig strips thinkingConfig only for non-thinking models', () => {
  assert.equal(supportsThinkingForGeminiModel('gemini-helium'), true);
  assert.equal(supportsThinkingForGeminiModel('gemini-3.5-flash-lite'), false);
  assert.equal(supportsThinkingForGeminiModel('gemini-4-hydrogen'), false);

  const thinkingConfig = { thinkingLevel: 'HIGH' };
  const baseConfig = { thinkingConfig, systemInstruction: 'Be concise' };

  const heliumConfig = stripUnsupportedModelConfig('gemini-helium', baseConfig);
  assert.deepEqual(heliumConfig.thinkingConfig, thinkingConfig);
  assert.equal(heliumConfig.systemInstruction, 'Be concise');

  const liteConfig = stripUnsupportedModelConfig('gemini-3.5-flash-lite', baseConfig);
  assert.equal('thinkingConfig' in liteConfig, false);
  assert.equal(liteConfig.systemInstruction, 'Be concise');
});

test('buildGeminiModelAvailabilityList enriches selectable models from probe snapshots', () => {
  const untested = buildGeminiModelAvailabilityList(null);
  assert.equal(untested.length, SELECTABLE_GEMINI_MODELS.length);
  assert.ok(untested.every((m) => m.availability === 'untested'));
  assert.equal(pickFirstAvailableGeminiModel(untested), null);

  const probed = buildGeminiModelAvailabilityList({
    probedAt: 1700000000000,
    results: [
      {
        id: 'helium-text',
        model: 'gemini-helium',
        status: 'quota_limited',
        latencyMs: 120,
        detail: '429 Quota exhausted',
      },
      {
        id: 'helium-think',
        model: 'gemini-helium',
        status: 'error',
        latencyMs: 300,
        detail: 'Ignored auxiliary row',
      },
      {
        id: 'flash-lite',
        model: 'gemini-3.5-flash-lite',
        status: 'available',
        latencyMs: 185,
        detail: 'Responded normally',
      },
      {
        id: 'hydrogen',
        model: 'gemini-4-hydrogen',
        status: 'available',
        latencyMs: 210,
        detail: 'Responded normally',
      },
    ],
  });

  assert.equal(probed[0].availability, 'quota_limited');
  assert.equal(formatGeminiAvailabilityLabel(probed[0]), 'Quota / Limit 0');
  assert.equal(probed[1].availability, 'available');
  assert.equal(formatGeminiAvailabilityLabel(probed[1]), 'Available (185ms)');
  assert.equal(pickFirstAvailableGeminiModel(probed)?.id, 'gemini-3.5-flash-lite');
});
