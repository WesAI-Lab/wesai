import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEMPLATE_MAX_COUNTER,
  TEMPLATE_MAX_CREATOR_NAME_LEN,
  looksLikeEmail,
  normalizeTemplateCount,
  sanitizePublicCreatorName,
} from '../services/templateService';

describe('template community attribution and counter helpers', () => {
  it('detects email-like strings to keep public templates PII-free', () => {
    assert.equal(looksLikeEmail('alex@example.com'), true);
    assert.equal(looksLikeEmail('by user.name+tag@sub.domain.org'), true);
    assert.equal(looksLikeEmail('Alex Rivera'), false);
    assert.equal(looksLikeEmail('@alex_builds'), false);
    assert.equal(looksLikeEmail(''), false);
  });

  it('sanitizes creator display names and strips email addresses', () => {
    assert.equal(sanitizePublicCreatorName('  Alex   Rivera  '), 'Alex Rivera');
    assert.equal(sanitizePublicCreatorName('alex@example.com'), '');
    assert.equal(sanitizePublicCreatorName('   '), '');
    assert.equal(sanitizePublicCreatorName(undefined), '');
    assert.equal(
      sanitizePublicCreatorName('A'.repeat(TEMPLATE_MAX_CREATOR_NAME_LEN + 25)).length,
      TEMPLATE_MAX_CREATOR_NAME_LEN
    );
  });

  it('normalizes legacy and out-of-range star/fork counts safely', () => {
    assert.equal(normalizeTemplateCount(undefined), 0);
    assert.equal(normalizeTemplateCount(null), 0);
    assert.equal(normalizeTemplateCount('12'), 0);
    assert.equal(normalizeTemplateCount(Number.NaN), 0);
    assert.equal(normalizeTemplateCount(-5), 0);
    assert.equal(normalizeTemplateCount(3.9), 3);
    assert.equal(normalizeTemplateCount(TEMPLATE_MAX_COUNTER + 500), TEMPLATE_MAX_COUNTER);
  });
});
