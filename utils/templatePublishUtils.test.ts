import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  addManifestFile,
  parseArtifactManifest,
  removeManifestFile,
  setManifestEntry,
} from './artifactManifestUtils';
import {
  TEMPLATE_MAX_TAG_LEN,
  TEMPLATE_MAX_TAGS,
  findDuplicateUserTemplates,
  getEffectiveTemplateTags,
  hasPrivateArtifactTemplateDrift,
  inferTemplatePublishDefaults,
  normalizeTemplateTags,
} from './templatePublishUtils';
import type { UserTemplateRecord } from '../services/templateService';

function makeUserTemplate(overrides: Partial<UserTemplateRecord> = {}): UserTemplateRecord {
  return {
    id: 'tpl-1',
    userId: 'user-1',
    title: 'Sample Template',
    summary: 'A helpful template.',
    followUpHint: 'Customize it.',
    category: 'dashboards',
    kind: 'html',
    language: 'html',
    fileName: 'sample.html',
    content: '<html><head><title>Sample</title></head><body><h1>Sample</h1></body></html>',
    tags: ['html', 'dashboard'],
    visibility: 'private',
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

describe('templatePublishUtils', () => {
  it('normalizes tags with lowercase, deduplication, max tag count, and max length', () => {
    const raw = [
      '  #React ',
      'REACT',
      'Mini-App',
      'very-long-tag-name-exceeding-limit',
      'Charts',
      'Finance',
      'Extra-Six',
    ];
    const normalized = normalizeTemplateTags(raw);
    assert.equal(normalized.length, TEMPLATE_MAX_TAGS);
    assert.deepEqual(normalized, [
      'react',
      'mini-app',
      'very-long-tag-name-excee',
      'charts',
      'finance',
    ]);
    assert.ok(normalized.every((tag) => tag.length <= TEMPLATE_MAX_TAG_LEN));
  });

  it('infers metadata defaults for HTML, React multi-file manifests, CSV, and Markdown', () => {
    const htmlInferred = inferTemplatePublishDefaults({
      kind: 'html',
      language: 'html',
      fileName: 'saved-artifact.html',
      content: '<!doctype html><html><head><title>Quarterly KPI Board</title></head><body><canvas></canvas><script>console.log("dashboard metrics")</script></body></html>',
    });
    assert.equal(htmlInferred.title, 'Quarterly KPI Board');
    assert.equal(htmlInferred.category, 'dashboards');
    assert.ok(htmlInferred.tags.includes('html'));
    assert.ok(htmlInferred.summary.includes('Quarterly KPI Board'));

    const manifestJson = JSON.stringify({
      entry: 'App.tsx',
      files: [
        {
          path: 'App.tsx',
          content: 'export default function App() { return <div className="flex items-center"><h1>Expense Ledger</h1></div>; }',
        },
        { path: 'styles.css', content: '.card { padding: 8px; }' },
      ],
    });
    const reactInferred = inferTemplatePublishDefaults({
      kind: 'code',
      language: 'json',
      fileName: 'app.manifest.json',
      content: manifestJson,
    });
    assert.equal(reactInferred.title, 'Expense Ledger');
    assert.equal(reactInferred.category, 'finance');
    assert.ok(reactInferred.tags.includes('mini-app'));
    assert.ok(reactInferred.tags.includes('react'));
    assert.ok(reactInferred.summary.includes('Multi-file React mini-app (2 files'));

    const csvInferred = inferTemplatePublishDefaults({
      kind: 'csv',
      language: 'csv',
      fileName: 'revenue-forecast.csv',
      content: 'month,revenue,cost\nJan,100,40\nFeb,120,45\n',
    });
    assert.equal(csvInferred.title, 'Revenue Forecast');
    assert.equal(csvInferred.category, 'finance');
    assert.ok(csvInferred.summary.includes('3 columns and 2 data rows'));

    const mdInferred = inferTemplatePublishDefaults({
      kind: 'markdown',
      language: 'markdown',
      fileName: 'guide.md',
      content: '# Onboarding Runbook\n\n- [ ] Set up access\n- [x] Verify deploy\n',
    });
    assert.equal(mdInferred.title, 'Onboarding Runbook');
    assert.equal(mdInferred.category, 'documents');
    assert.ok(mdInferred.summary.includes('checklists'));
  });

  it('derives effective template tags from explicit tags or falls back to inferred tags', () => {
    const explicit = getEffectiveTemplateTags({
      tags: ['Custom', 'React'],
      kind: 'html',
      language: 'html',
      fileName: 'index.html',
      content: '<div>Hello</div>',
    });
    assert.deepEqual(explicit, ['custom', 'react']);

    const fallback = getEffectiveTemplateTags({
      kind: 'csv',
      language: 'csv',
      fileName: 'data.csv',
      content: 'a,b\n1,2\n',
    });
    assert.ok(fallback.includes('csv'));
    assert.ok(fallback.length <= 4);
  });

  it('detects duplicate user templates by content and title/filename while respecting exclusions', () => {
    const existing = [
      makeUserTemplate({
        id: 'tpl-1',
        title: 'Invoice Tracker',
        fileName: 'invoice.html',
        content: '<html><body>Invoice</body></html>',
      }),
      makeUserTemplate({
        id: 'tpl-2',
        title: 'Sprint Board',
        fileName: 'sprint.html',
        content: '<html><body>Sprint</body></html>',
      }),
    ];

    const exact = findDuplicateUserTemplates(
      {
        title: 'Copy of Invoice',
        fileName: 'other.html',
        content: '<html><body>Invoice</body></html>',
      },
      existing
    );
    assert.equal(exact.exactContentMatch?.id, 'tpl-1');

    const nameMatch = findDuplicateUserTemplates(
      {
        title: 'sprint board',
        fileName: 'new-file.html',
        content: '<html><body>Updated</body></html>',
      },
      existing
    );
    assert.equal(nameMatch.exactContentMatch, undefined);
    assert.equal(nameMatch.nameOrFileMatch?.id, 'tpl-2');

    const excluded = findDuplicateUserTemplates(
      {
        title: 'Invoice Tracker',
        fileName: 'invoice.html',
        content: '<html><body>Invoice</body></html>',
      },
      existing,
      'tpl-1'
    );
    assert.equal(excluded.exactContentMatch, undefined);
    assert.equal(excluded.nameOrFileMatch, undefined);
  });

  it('detects drift between a private artifact and its linked published template', () => {
    const baseTemplate = makeUserTemplate({
      title: 'Budget App',
      fileName: 'budget.html',
      content: '<html><body>v1</body></html>',
    });

    assert.equal(
      hasPrivateArtifactTemplateDrift(
        {
          title: 'Budget App',
          fileName: 'budget.html',
          content: '<html><body>v1</body></html>',
        },
        baseTemplate
      ),
      false
    );

    assert.equal(
      hasPrivateArtifactTemplateDrift(
        {
          title: 'Budget App v2',
          fileName: 'budget.html',
          content: '<html><body>v1</body></html>',
        },
        baseTemplate
      ),
      true
    );

    assert.equal(
      hasPrivateArtifactTemplateDrift(
        {
          title: 'Budget App',
          fileName: 'budget.html',
          content: '<html><body>v2</body></html>',
        },
        baseTemplate
      ),
      true
    );
  });

  it('supports multi-file manifest editing helpers (add, setEntry, remove)', () => {
    const manifest = parseArtifactManifest(
      JSON.stringify({
        entry: 'App.tsx',
        files: [{ path: 'App.tsx', content: 'export default function App() { return null; }' }],
      }),
      'json',
      'app.manifest.json'
    );
    assert.ok(manifest);

    const added = addManifestFile(manifest, './components/Header.tsx', 'export const Header = () => null;');
    assert.ok(added);
    assert.equal(added.addedPath, 'components/Header.tsx');
    assert.equal(added.manifest.files.length, 2);

    // Duplicate file add is rejected
    assert.equal(addManifestFile(added.manifest, 'components/Header.tsx', ''), null);

    // Switch entry file
    const withNewEntry = setManifestEntry(added.manifest, 'components/Header.tsx');
    assert.equal(withNewEntry.entry, 'components/Header.tsx');

    // Removing the entry file falls back cleanly to a remaining script file
    const afterRemove = removeManifestFile(withNewEntry, 'components/Header.tsx');
    assert.ok(afterRemove);
    assert.equal(afterRemove.files.length, 1);
    assert.equal(afterRemove.entry, 'App.tsx');

    // Cannot remove the last remaining file
    assert.equal(removeManifestFile(afterRemove, 'App.tsx'), null);
  });
});
