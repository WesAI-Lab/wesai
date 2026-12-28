import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSystemInstruction } from './promptUtils';

describe('promptUtils (verified admin Founder Mode gate)', () => {
  it('keeps Founder Mode inactive unless verified admin claim is explicitly true', () => {
    const spoofedNameInstruction = getSystemInstruction('Wesley Codex Bro', false);
    assert.match(spoofedNameInstruction, /Status: Public Mode/);
    assert.doesNotMatch(spoofedNameInstruction, /Founder Mode \[Active\]/);
    assert.match(spoofedNameInstruction, /Professional, precise, and helpful advisor\./);
  });

  it('activates Founder Mode only when isVerifiedAdmin is true', () => {
    const adminInstruction = getSystemInstruction('Partner', true);
    assert.match(adminInstruction, /Status: Founder Mode \[Active\]/);
    assert.match(adminInstruction, /Fraternal, strategic, and high-context\./);
  });
});
