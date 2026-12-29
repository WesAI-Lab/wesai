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

  it('documents single-file HTML and React sandbox rules and limitations', () => {
    const instruction = getSystemInstruction('Partner', false);
    assert.match(instruction, /Single-file React/);
    assert.match(instruction, /NO relative local imports/);
    assert.match(instruction, /esm\.sh/);
  });
});
