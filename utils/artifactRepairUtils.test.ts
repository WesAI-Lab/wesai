import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildArtifactRepairPrompt,
  computeRepairErrorSignature,
  MAX_AUTO_REPAIR_ATTEMPTS,
  stripOuterCodeFence,
  validateRepairedArtifactContent,
} from './artifactRepairUtils';

describe('artifactRepairUtils', () => {
  it('computes stable signatures for identical errors and distinct ones for different errors', () => {
    const code = 'export default function App() { return <div>{oops}</div>; }';
    const sig1 = computeRepairErrorSignature(code, ['ReferenceError: oops is not defined']);
    const sig2 = computeRepairErrorSignature(code, ['ReferenceError:   oops is not defined  ']);
    const sig3 = computeRepairErrorSignature(code, ['TypeError: Cannot read properties of null']);
    assert.equal(sig1, sig2);
    assert.notEqual(sig1, sig3);
  });

  it('strips outer markdown fences and validates single-file and manifest repair responses', () => {
    assert.equal(stripOuterCodeFence('```tsx\nconst x = 1;\n```'), 'const x = 1;');

    const orig = 'export default function App() { return <div>{x}</div>; }';
    assert.equal(validateRepairedArtifactContent('', orig, 'tsx', 'App.tsx').ok, false);
    assert.equal(validateRepairedArtifactContent(orig, orig, 'tsx', 'App.tsx').ok, false);

    const fixed = validateRepairedArtifactContent(
      '```tsx\nexport default function App() { return <div>ok</div>; }\n```',
      orig,
      'tsx',
      'App.tsx'
    );
    assert.equal(fixed.ok, true);
    if (fixed.ok) {
      assert.equal(fixed.content, 'export default function App() { return <div>ok</div>; }');
    }

    const origManifest = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: 'broken' }],
    });
    assert.equal(
      validateRepairedArtifactContent('not json', origManifest, 'json', 'app.manifest.json').ok,
      false
    );
    const fixedManifest = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: 'export default function App() { return <div>fixed</div>; }' }],
    });
    const resManifest = validateRepairedArtifactContent(
      fixedManifest,
      origManifest,
      'json',
      'app.manifest.json'
    );
    assert.equal(resManifest.ok, true);
  });

  it('builds focused repair prompts honoring manifest and sandbox rules', () => {
    const manifestCode = JSON.stringify({
      entry: 'App.tsx',
      files: [{ path: 'App.tsx', content: 'export default function App() { return <div>{bad}</div>; }' }],
    });
    const prompt = buildArtifactRepairPrompt({
      code: manifestCode,
      language: 'json',
      fileName: 'app.manifest.json',
      errors: ['ReferenceError: bad is not defined'],
      attempt: 1,
    });
    assert.ok(prompt.includes(`attempt 1 of ${MAX_AUTO_REPAIR_ATTEMPTS}`));
    assert.ok(prompt.includes('ReferenceError: bad is not defined'));
    assert.ok(prompt.includes('plain-text multi-file React manifest JSON'));
    assert.ok(prompt.includes('NO `BASE64`'));
  });
});
