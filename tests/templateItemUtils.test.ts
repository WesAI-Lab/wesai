import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { PublicTemplateRecord, UserTemplateRecord } from '../services/templateService';
import {
  buildBuiltInTemplateItems,
  buildCommunityTemplateItems,
  buildPublicTemplateMap,
  buildUniqueTemplateCatalog,
  buildUserByPublicIdMap,
  buildUserTemplateItems,
  getTemplateVisibilityLabel,
} from '../utils/templateItemUtils';

const baseUserRecord: UserTemplateRecord = {
  id: 'u-1',
  userId: 'owner-1',
  title: 'My Public Template',
  category: 'dashboards',
  fileName: 'dash.html',
  summary: 'Personal summary',
  followUpHint: 'Customize it',
  kind: 'html',
  language: 'html',
  content: '<h1>Hi</h1>',
  visibility: 'public',
  publicTemplateId: 'p-1',
  createdAt: 100,
  updatedAt: 200,
};

const basePublicRecords: PublicTemplateRecord[] = [
  {
    id: 'p-1',
    ownerId: 'owner-1',
    title: 'My Public Template',
    category: 'dashboards',
    fileName: 'dash.html',
    summary: 'Public summary',
    followUpHint: 'Customize it',
    kind: 'html',
    language: 'html',
    content: '<h1>Hi</h1>',
    creatorName: 'Wes',
    starCount: 7,
    forkCount: 3,
    createdAt: 100,
    updatedAt: 200,
  },
  {
    id: 'p-2',
    ownerId: 'owner-2',
    title: 'Community Calc',
    category: 'finance',
    fileName: 'calc.html',
    summary: '',
    followUpHint: '',
    kind: 'html',
    language: 'html',
    content: '<p>Calc</p>',
    creatorName: 'Alex',
    starCount: 12,
    forkCount: 4,
    createdAt: 150,
    updatedAt: 250,
  },
];

describe('templateItemUtils', () => {
  it('enriches owned public templates with live creator, star, and fork metadata', () => {
    const publicById = buildPublicTemplateMap(basePublicRecords);
    const items = buildUserTemplateItems([baseUserRecord], publicById);

    assert.equal(items.length, 1);
    assert.equal(items[0].publicTemplateId, 'p-1');
    assert.equal(items[0].creatorName, 'Wes');
    assert.equal(items[0].starCount, 7);
    assert.equal(items[0].forkCount, 3);
    assert.equal(getTemplateVisibilityLabel(items[0]), 'Public');
  });

  it('deduplicates owned public templates and preserves library vs palette ordering', () => {
    const builtInItems = buildBuiltInTemplateItems([
      {
        id: 'b-1',
        title: 'Starter',
        category: 'productivity',
        categoryLabel: 'Productivity',
        fileName: 'starter.html',
        summary: 'Built-in starter',
        followUpHint: 'Edit',
        html: '<div></div>',
      },
    ]);
    const publicById = buildPublicTemplateMap(basePublicRecords);
    const userItems = buildUserTemplateItems([baseUserRecord], publicById);
    const userByPublicId = buildUserByPublicIdMap([baseUserRecord]);
    const communityItems = buildCommunityTemplateItems(basePublicRecords, {
      userByPublicId,
      userId: 'owner-1',
      idPrefix: 'pub:',
    });

    const libraryOrder = buildUniqueTemplateCatalog({
      builtInItems,
      userItems,
      communityItems,
      order: 'library',
    });
    assert.deepEqual(
      libraryOrder.map((t) => t.id),
      ['u-1', 'pub:p-2', 'b-1']
    );

    const paletteOrder = buildUniqueTemplateCatalog({
      builtInItems,
      userItems,
      communityItems,
      order: 'palette',
      excludeOwnedCommunity: true,
    });
    assert.deepEqual(
      paletteOrder.map((t) => t.id),
      ['u-1', 'b-1', 'pub:p-2']
    );
  });

  it('labels visibility correctly across built-in, private, and public templates', () => {
    assert.equal(getTemplateVisibilityLabel({ source: 'builtin' }), 'Built-in');
    assert.equal(getTemplateVisibilityLabel({ source: 'mine', visibility: 'private' }), 'Private');
    assert.equal(
      getTemplateVisibilityLabel({ source: 'community', visibility: 'public' }),
      'Public'
    );
  });
});
