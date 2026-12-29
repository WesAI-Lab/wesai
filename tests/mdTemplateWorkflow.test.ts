import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Role, MessageType, type Session } from '../types';
import { ArtifactProvider } from '../contexts/ArtifactContext';
import { MarkdownRenderers } from '../components/MarkdownRenderers';
import {
  extractArtifactsFromSessions,
  updateArtifactInMessage,
} from '../utils/artifactExtractor';
import {
  validateArtifactEditRequest,
  buildArtifactEditPrompts,
  stripCodeFenceFromArtifactEdit,
  formatAiEditVersionLabel,
} from '../utils/artifactEditUtils';
import {
  splitArtifactFileName,
  buildArtifactFileInfo,
} from '../utils/artifactFileUtils';
import {
  computeArtifactKey,
  getNextVersionNumber,
  hasVersionContentChanged,
} from '../utils/artifactVersionUtils';

const INITIAL_MD = [
  '# KPI & Revenue Pulse Guide',
  '',
  'Overview of the `kpi-revenue-dashboard.html` reporting workflow.',
  '',
  '## Quickstart',
  '',
  '```bash',
  'python3 -m http.server 8000',
  '```',
  '',
  '## Sample CSV',
  '',
  '```csv',
  'account,region,mrr,nrr',
  'Northstar Logistics,North America,14800,118',
  'Kestrel BioLabs,EMEA,6200,109',
  '```',
].join('\n');

const AI_EDITED_MD_WITH_OUTER_FENCE = [
  '```markdown',
  '# KPI & Revenue Pulse Guide (v2)',
  '',
  'Single-file reporting playbook for `kpi-revenue-dashboard.html`.',
  '',
  '## Quickstart',
  '',
  '```bash',
  'python3 -m http.server 8080',
  '```',
  '',
  '## Sample CSV',
  '',
  '```csv',
  'account,region,mrr,nrr',
  'Northstar Logistics,North America,14800,118',
  'Kestrel BioLabs,EMEA,6200,109',
  'Pacific Harbor Freight,APAC,12400,124',
  '```',
  '',
  '## JSON Example',
  '',
  '```json',
  '[{ "account": "Northstar Logistics", "mrr": 14800 }]',
  '```',
  '',
  '| Metric | Target |',
  '| --- | --- |',
  '| NRR | 115%+ |',
  '```',
].join('\n');

describe('Markdown edit -> rename -> version -> Template Library workflow', () => {
  it('completes the full workflow for a standalone Markdown artifact end-to-end', () => {
    // 1. Start from a model session containing a standalone Markdown document
    const session: Session = {
      id: 'sess-md-workflow',
      title: 'KPI Guide Draft',
      mode: 'chat',
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
      messages: [
        {
          id: 'msg-user-1',
          role: Role.USER,
          type: MessageType.TEXT,
          content: 'Write a quickstart guide for the KPI dashboard.',
          timestamp: 1700000000000,
        },
        {
          id: 'msg-model-1',
          role: Role.MODEL,
          type: MessageType.TEXT,
          content: INITIAL_MD,
          timestamp: 1700000001000,
        },
      ],
    };

    const initialFileName = 'README.md';
    const initialKey = computeArtifactKey({
      id: 'art-md-1',
      sessionId: session.id,
      fileName: initialFileName,
      title: initialFileName,
    });
    assert.match(initialKey, /^art_[a-z0-9-]+_[0-9a-f]{8}$/);

    // 2. Validate & build the AI edit request
    const instruction = 'Add Pacific Harbor Freight row, JSON example, and target table';
    const validation = validateArtifactEditRequest({
      instruction,
      content: INITIAL_MD,
      kind: 'markdown',
      language: 'markdown',
      title: initialFileName,
    });
    assert.equal(validation.ok, true);
    if (!validation.ok) return;

    const prompts = buildArtifactEditPrompts(validation.data);
    assert.match(prompts.systemInstruction, /Markdown document/i);
    assert.match(prompts.prompt, /<<<WESAI_ARTIFACT_START>>>/);
    assert.match(prompts.prompt, /Add Pacific Harbor Freight row/);

    // 3. Unwrap accidental outer ```markdown fence while keeping inner bash/csv/json fences intact
    const editedContent = stripCodeFenceFromArtifactEdit(
      AI_EDITED_MD_WITH_OUTER_FENCE,
      'markdown',
      'markdown'
    );
    assert.ok(editedContent.startsWith('# KPI & Revenue Pulse Guide (v2)'));
    assert.match(editedContent, /```bash\npython3 -m http\.server 8080\n```/);
    assert.match(editedContent, /```csv\naccount,region,mrr,nrr/);
    assert.match(editedContent, /```json\n\[\{ "account": "Northstar Logistics", "mrr": 14800 \}\]\n```/);
    assert.ok(!editedContent.startsWith('```markdown'));

    // 4. Verify version tracking detects real edits and ignores whitespace-only no-ops
    assert.equal(
      hasVersionContentChanged(INITIAL_MD.replace(/\n/g, '\r\n') + '   \n\n', INITIAL_MD),
      false
    );
    assert.equal(hasVersionContentChanged(editedContent, INITIAL_MD), true);

    const v1 = { versionNumber: 1, label: 'Original', content: INITIAL_MD };
    const v2 = {
      versionNumber: getNextVersionNumber([v1]),
      label: formatAiEditVersionLabel(instruction),
      content: editedContent,
    };
    assert.equal(v2.versionNumber, 2);
    assert.equal(
      v2.label,
      'AI: Add Pacific Harbor Freight row, JSON example, and target table'
    );

    // 5. Rename README.md -> kpi-revenue-playbook.markdown (normalized to markdown kind/language)
    const split = splitArtifactFileName(initialFileName, 'Markdown Document', 'markdown', 'markdown');
    assert.deepEqual(split, { baseName: 'README', ext: 'md' });

    const renamed = buildArtifactFileInfo({
      baseName: 'kpi-revenue-playbook',
      ext: 'markdown',
      fallbackLanguage: 'markdown',
      fallbackKind: 'markdown',
    });
    assert.equal(renamed.ok, true);
    if (!renamed.ok) return;

    assert.equal(renamed.fileName, 'kpi-revenue-playbook.markdown');
    assert.equal(renamed.title, 'kpi-revenue-playbook.markdown');
    assert.equal(renamed.kind, 'markdown');
    assert.equal(renamed.language, 'markdown');
    assert.equal(renamed.mimeType, 'text/markdown;charset=utf-8;');

    const renamedKey = computeArtifactKey({
      id: 'art-md-1',
      sessionId: session.id,
      fileName: renamed.fileName,
      title: renamed.title,
    });
    assert.notEqual(renamedKey, initialKey);
    assert.equal(getNextVersionNumber([v1, v2]), 3);

    // 6. Save renamed + edited standalone Markdown back into chat message without double-wrapping in fences
    const updatedMessageContent = updateArtifactInMessage(
      session.messages[1].content,
      INITIAL_MD,
      editedContent,
      'markdown',
      initialFileName,
      renamed.fileName,
      renamed.language
    );
    assert.equal(updatedMessageContent, editedContent);
    assert.ok(!updatedMessageContent.startsWith('```markdown:'));

    // 7. Build Template Library payload matching PublishTemplateModal contract
    const templateTitle = renamed.title.replace(/\.[a-zA-Z0-9]{1,16}$/, '');
    const templateRecord = {
      id: 'tpl_test_1',
      title: templateTitle,
      category: 'documents' as const,
      categoryLabel: 'Documents',
      fileName: renamed.fileName,
      summary: `Reusable ${renamed.language} template (${renamed.fileName}).`,
      followUpHint: 'Ask me to adapt this template to your own data or requirements.',
      kind: renamed.kind,
      language: renamed.language,
      content: updatedMessageContent,
      source: 'mine' as const,
      visibility: 'private' as const,
    };
    assert.equal(templateRecord.title, 'kpi-revenue-playbook');
    assert.equal(templateRecord.fileName, 'kpi-revenue-playbook.markdown');
    assert.equal(templateRecord.kind, 'markdown');
    assert.equal(templateRecord.category, 'documents');

    // 8. Render the saved Markdown template exactly like TemplateLibraryView using shared MarkdownRenderers
    const html = renderToStaticMarkup(
      React.createElement(
        ArtifactProvider,
        null,
        React.createElement(
          'article',
          { className: 'max-w-3xl mx-auto' },
          React.createElement(
            ReactMarkdown,
            {
              remarkPlugins: [remarkGfm],
              components: MarkdownRenderers as any,
            },
            templateRecord.content
          )
        )
      )
    );

    // Heading shifted down so page keeps a single semantic H1
    assert.doesNotMatch(html, /<h1[\s>]/i);
    assert.match(html, /<h2[^>]*>KPI &amp; Revenue Pulse Guide \(v2\)<\/h2>/);
    assert.match(html, /<h3[^>]*>Quickstart<\/h3>/);

    // Fenced bash & json code blocks render inside dark CodeBlock surfaces (never bare transparent text)
    assert.match(html, /bg-\[#111114\]/);
    assert.match(html, /python3 -m http\.server 8080/);
    assert.match(html, /Northstar Logistics/);

    // Embedded ```csv block renders as an interactive CsvPreview table with row count & scope="col"
    assert.match(html, /CSV Data Preview/);
    assert.match(html, /3 rows/);
    assert.match(html, /Pacific Harbor Freight/);

    // GFM table renders with accessible column headers
    assert.match(html, /<th[^>]*scope="col"[^>]*>Metric<\/th>/);
    assert.match(html, /115%\+/);

    // Inline code pill preserved
    assert.match(html, /<code[^>]*>kpi-revenue-dashboard\.html<\/code>/);
  });

  it('updates and renames a fenced Markdown artifact inside a multi-part message while preserving surrounding prose', () => {
    const initialBody = '# Release Notes\n\n- Added dark mode support across workspace views\n- Improved keyboard navigation';
    const message = [
      'Here is your draft document:',
      '',
      '```markdown:notes.txt',
      initialBody,
      '```',
      '',
      'Let me know if you want edits.',
    ].join('\n');

    const session: Session = {
      id: 'sess-fenced-md',
      title: 'Release Notes',
      mode: 'chat',
      createdAt: 1700000000000,
      updatedAt: 1700000001000,
      messages: [
        {
          id: 'msg-model-fenced',
          role: Role.MODEL,
          type: MessageType.TEXT,
          content: message,
          timestamp: 1700000001000,
        },
      ],
    };

    const extracted = extractArtifactsFromSessions([session]);
    assert.equal(extracted.length, 1);
    assert.equal(extracted[0].fileName, 'notes.txt');

    // Rename notes.txt -> release-notes-v2.md (promotes kind/language to markdown)
    const renamed = buildArtifactFileInfo({
      baseName: 'release-notes-v2',
      ext: '.md',
      fallbackLanguage: extracted[0].language,
      fallbackKind: 'code',
    });
    assert.equal(renamed.ok, true);
    if (!renamed.ok) return;
    assert.equal(renamed.fileName, 'release-notes-v2.md');
    assert.equal(renamed.kind, 'markdown');
    assert.equal(renamed.language, 'markdown');

    const editedBody = '# Release Notes v2\n\n- Added dark mode\n- Fixed template Markdown rendering';
    const nextMessage = updateArtifactInMessage(
      message,
      initialBody,
      editedBody,
      extracted[0].language,
      extracted[0].fileName,
      renamed.fileName,
      renamed.language
    );

    assert.match(nextMessage, /^Here is your draft document:/);
    assert.match(nextMessage, /```markdown:release-notes-v2\.md\n# Release Notes v2/);
    assert.match(nextMessage, /Let me know if you want edits\.$/);

    const reExtracted = extractArtifactsFromSessions([
      {
        ...session,
        messages: [{ ...session.messages[0], content: nextMessage }],
      },
    ]);
    assert.equal(reExtracted.length, 1);
    assert.equal(reExtracted[0].fileName, 'release-notes-v2.md');
    assert.equal(reExtracted[0].kind, 'markdown');
    assert.equal(reExtracted[0].content, editedBody);
  });

  it('rejects invalid rename inputs and sanitizes unsafe characters before saving a template', () => {
    assert.equal(
      buildArtifactFileInfo({ baseName: '   ', ext: 'md' }).ok,
      false
    );
    assert.equal(
      buildArtifactFileInfo({ baseName: 'guide', ext: '...' }).ok,
      false
    );

    const sanitized = buildArtifactFileInfo({
      baseName: '../team/q4:report?.draft',
      ext: '.MD',
    });
    assert.equal(sanitized.ok, true);
    if (!sanitized.ok) return;
    assert.ok(!sanitized.fileName.includes('/'));
    assert.ok(!sanitized.fileName.includes(':'));
    assert.ok(!sanitized.fileName.includes('?'));
    assert.equal(sanitized.ext, 'md');
    assert.equal(sanitized.kind, 'markdown');
    assert.equal(sanitized.language, 'markdown');
  });

  it('keeps edited Markdown templates safe against XSS and javascript: links in Template Library', () => {
    const unsafeEditedMd = [
      '# Security Check',
      '',
      '<script>alert("xss")</script>',
      '',
      '[Bad](javascript:alert(1)) · [Docs](https://example.com)',
    ].join('\n');

    const html = renderToStaticMarkup(
      React.createElement(
        ArtifactProvider,
        null,
        React.createElement(
          ReactMarkdown,
          {
            remarkPlugins: [remarkGfm],
            components: MarkdownRenderers as any,
          },
          unsafeEditedMd
        )
      )
    );

    assert.doesNotMatch(html, /<script[\s>]/i);
    assert.doesNotMatch(html, /href="javascript:/i);
    assert.match(html, /href="https:\/\/example\.com"/);
    assert.match(html, /&lt;script&gt;/i);
  });
});
