import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MessageType, Role, type Message, type Session } from '../types';
import {
  CLOUD_IMAGE_PLACEHOLDER,
  mergeCloudMessagesWithLocalImages,
  writeSessionsCacheWithQuotaFallback,
} from './sessionHydrationUtils';
import { buildAllConversationsExportJson } from './conversationExport';

describe('sessionHydrationUtils', () => {
  it('preserves local base64 generated image URLs when cloud returns the placeholder', () => {
    const localDataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

    const localMessages: Message[] = [
      {
        id: 'm_user',
        role: Role.USER,
        type: MessageType.TEXT,
        content: 'Draw a tiny red dot',
        timestamp: 1000,
      },
      {
        id: 'm_img',
        role: Role.MODEL,
        type: MessageType.IMAGE,
        content: localDataUrl,
        timestamp: 2000,
      },
    ];

    const cloudMessages: Message[] = [
      {
        id: 'm_user',
        role: Role.USER,
        type: MessageType.TEXT,
        content: 'Draw a tiny red dot',
        timestamp: 1000,
      },
      {
        id: 'm_img',
        role: Role.MODEL,
        type: MessageType.IMAGE,
        content: CLOUD_IMAGE_PLACEHOLDER,
        timestamp: 2000,
      },
    ];

    const merged = mergeCloudMessagesWithLocalImages(cloudMessages, localMessages);
    assert.equal(merged.length, 2);
    assert.equal(merged[1].content, localDataUrl);
  });

  it('merges paginated older cloud messages with existing local messages without duplicates', () => {
    const localMessages: Message[] = [
      {
        id: 'm2',
        role: Role.MODEL,
        type: MessageType.IMAGE,
        content: 'data:image/png;base64,LATEST',
        timestamp: 2000,
      },
    ];
    const olderCloud: Message[] = [
      {
        id: 'm1',
        role: Role.USER,
        type: MessageType.TEXT,
        content: 'Earlier question',
        timestamp: 1000,
      },
    ];

    const merged = mergeCloudMessagesWithLocalImages(olderCloud, localMessages, {
      beforeTimestamp: 2000,
    });

    assert.deepEqual(
      merged.map((m) => [m.id, m.content]),
      [
        ['m1', 'Earlier question'],
        ['m2', 'data:image/png;base64,LATEST'],
      ]
    );
  });

  it('falls back cleanly when localStorage throws QuotaExceededError by compacting older image payloads', () => {
    const written: Array<{ key: string; value: string }> = [];
    const fakeStorage: Pick<Storage, 'setItem'> = {
      setItem(key: string, value: string) {
        // Simulate a 200KB browser quota ceiling for this test key
        if (value.length > 200_000) {
          throw new DOMException('Quota exceeded', 'QuotaExceededError');
        }
        written.push({ key, value });
      },
    };

    const bigImage = `data:image/png;base64,${'A'.repeat(150_000)}`;
    const sessions: Session[] = [
      {
        id: 'active_s',
        title: 'Active Thread',
        mode: 'image',
        createdAt: 200,
        updatedAt: 200,
        messages: [
          {
            id: 'img_active',
            role: Role.MODEL,
            type: MessageType.IMAGE,
            content: bigImage,
            timestamp: 200,
          },
        ],
      },
      {
        id: 'older_s',
        title: 'Older Thread',
        mode: 'image',
        createdAt: 100,
        updatedAt: 100,
        messages: [
          {
            id: 'img_old',
            role: Role.MODEL,
            type: MessageType.IMAGE,
            content: bigImage,
            timestamp: 100,
          },
        ],
      },
    ];

    const ok = writeSessionsCacheWithQuotaFallback(fakeStorage, 'wesai_sessions_cache_u1', sessions, 50);
    assert.equal(ok, true);
    assert.equal(written.length, 1);
    const persisted = JSON.parse(written[0].value) as Session[];
    // Active thread keeps full image while older thread compacted to placeholder
    assert.equal(persisted[0].messages[0].content, bigImage);
    assert.equal(persisted[1].messages[0].content, CLOUD_IMAGE_PLACEHOLDER);
  });

  it('serializes complete multi-session exports with project info, tags, and message types', () => {
    const sessions: Session[] = [
      {
        id: 's1',
        title: 'Launch Checklist',
        mode: 'chat',
        pinned: true,
        tags: ['launch', 'ops'],
        projectId: 'p1',
        createdAt: 100,
        updatedAt: 200,
        messages: [
          {
            id: 'm1',
            role: Role.USER,
            type: MessageType.TEXT,
            content: 'Summarize tasks',
            timestamp: 150,
          },
        ],
      },
    ];
    const json = buildAllConversationsExportJson(sessions, [{ id: 'p1', name: 'Q1 Launch' }]);
    const parsed = JSON.parse(json);
    assert.equal(parsed.version, 2);
    assert.equal(parsed.sessionCount, 1);
    assert.equal(parsed.sessions[0].project.name, 'Q1 Launch');
    assert.deepEqual(parsed.sessions[0].tags, ['launch', 'ops']);
    assert.equal(parsed.sessions[0].messages[0].type, 'text');
  });
});
