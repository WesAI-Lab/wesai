import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSystemInstruction } from './promptUtils';

describe('promptUtils (unified workspace prompt)', () => {
  it('keeps unified workspace directives without Founder Mode overrides regardless of admin status', () => {
    const publicInstruction = getSystemInstruction('Wesley', false);
    const adminInstruction = getSystemInstruction('Partner', true);

    for (const instruction of [publicInstruction, adminInstruction]) {
      assert.match(instruction, /Role: WesAI v2\.6 \(AI Workspace\)/);
      assert.match(instruction, /Status: Active/);
      assert.doesNotMatch(instruction, /Founder Mode/i);
      assert.doesNotMatch(instruction, /Public Mode/i);
    }
  });

  it('documents single-file HTML/React and multi-file React manifest sandbox rules', () => {
    const instruction = getSystemInstruction('Partner', false);
    assert.match(instruction, /Single-file React/);
    assert.match(instruction, /Multi-file React manifest/);
    assert.match(instruction, /app\.manifest\.json/);
    assert.match(instruction, /NEVER emit `\/mnt\/data\/\.\.\.`/);
    assert.match(instruction, /BASE64/);
    assert.match(instruction, /NO relative local imports/);
    assert.match(instruction, /esm\.sh/);
    assert.match(instruction, /safely bridges `localStorage` to a per-artifact store/);
    assert.match(instruction, /try\/catch/);
  });
});
