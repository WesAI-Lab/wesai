import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SCHEDULE_DELAY_MS,
  buildBackgroundJobPrompts,
  clampScheduleDelayMs,
  cleanBackgroundJobOutput,
  validateBackgroundJobRequest,
} from './backgroundJobUtils';

test('clampScheduleDelayMs enforces 0..24h bounds', () => {
  assert.equal(clampScheduleDelayMs(-500), 0);
  assert.equal(clampScheduleDelayMs('not-a-number'), 0);
  assert.equal(clampScheduleDelayMs(60000), 60000);
  assert.equal(clampScheduleDelayMs(MAX_SCHEDULE_DELAY_MS * 2), MAX_SCHEDULE_DELAY_MS);
});

test('validateBackgroundJobRequest validates fields and falls back gracefully', () => {
  const bad = validateBackgroundJobRequest({ prompt: '   ' });
  assert.equal(bad.ok, false);

  const ok = validateBackgroundJobRequest({
    title: '  Q4 Pricing Matrix  ',
    prompt: 'Compare 3 SaaS tiers with unit economics.',
    preset: 'deep_brief',
    delayMs: 300000,
    projectId: 'proj_123',
    projectName: 'Billing v2',
  });
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.data.title, 'Q4 Pricing Matrix');
    assert.equal(ok.data.delayMs, 300000);
    assert.equal(ok.data.projectId, 'proj_123');
  }
});

test('buildBackgroundJobPrompts and cleanBackgroundJobOutput handle html and markdown presets', () => {
  const htmlBuilt = buildBackgroundJobPrompts({
    title: 'Budget Calculator',
    prompt: 'Build an interactive burn-rate calculator.',
    preset: 'html_app',
    delayMs: 0,
  });
  assert.equal(htmlBuilt.artifactKind, 'html');
  assert.equal(htmlBuilt.suggestedFileName, 'budget-calculator.html');

  const cleanedHtml = cleanBackgroundJobOutput(
    '```html\n<!DOCTYPE html><html><body>Hi</body></html>\n```',
    'html'
  );
  assert.equal(cleanedHtml, '<!DOCTYPE html><html><body>Hi</body></html>');
});
