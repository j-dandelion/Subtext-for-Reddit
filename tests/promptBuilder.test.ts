import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildUserPrompt, createAuthorAliaser, truncateText } from '../src/llm/promptBuilder.ts';

describe('promptBuilder', () => {
  it('aliases usernames consistently per thread', () => {
    const alias = createAuthorAliaser('throwaway_op');
    assert.equal(alias('u/throwaway_op'), 'OP');
    assert.equal(alias('AutoModerator'), 'AutoMod');
    assert.equal(alias('mod_person', 'MOD'), 'MOD');
    assert.equal(alias('alice'), 'u1');
    assert.equal(alias('bob'), 'u2');
    assert.equal(alias('ALICE'), 'u1');
  });

  it('truncates long strings cleanly', () => {
    assert.equal(truncateText('hello world', 5), 'hell…');
    assert.equal(truncateText('short', 20), 'short');
  });

  it('packages context_only and target items into structured prompt', () => {
    const built = buildUserPrompt(
      {
        pageType: 'branch',
        subreddit: 'r/AmItheAsshole',
        items: [],
      },
      [
        {
          id: 't1_002',
          kind: 'comment',
          parentId: 't1_001',
          depth: 1,
          author: 'u2',
          score: 642,
          wordCount: 95,
          paragraphCount: 3,
          hasEdit: true,
          text: 'Technically quiet enjoyment only applies to landlords.',
        },
      ],
      {
        maxItemChars: 200,
        contextOnly: [
          {
            id: 't3_abc:title',
            kind: 'post_title',
            relation: 'post_title',
            author: 'OP',
            text: 'Chore dispute rant',
          },
          {
            id: 't1_003',
            kind: 'comment',
            relation: 'child_reply',
            author: 'u3',
            text: 'Haha you forgot the /s',
          },
        ],
      },
    );

    assert.deepEqual(built.expectedIds, ['t1_002']);
    assert.match(built.userPrompt, /DO NOT emit output lines for context_only IDs/);
    assert.match(built.userPrompt, /"context_only"/);
    assert.match(built.userPrompt, /"relation":"child_reply"/);
    assert.match(built.userPrompt, /Detect unmarked sarcasm/);
    assert.match(built.userPrompt, /"t1_002"/);
    assert.match(built.userPrompt, /"words":95/);
    assert.match(built.userPrompt, /"paragraphs":3/);
    assert.match(built.userPrompt, /"hasEdit":true/);
  });
});
