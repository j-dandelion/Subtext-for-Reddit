import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { NdjsonStreamParser } from '../src/llm/ndjsonStreamParser.ts';

describe('NdjsonStreamParser', () => {
  it('parses chunked NDJSON across arbitrary token boundaries and strips markdown fences', () => {
    const parser = new NdjsonStreamParser(['t3_abc:title', 't1_001']);
    const chunks = [
      '```jsonl\n',
      '{"id":"t3_abc:title","te',
      'xt":"Passive-aggressive rant about roommate"}\n',
      '\n',
      '{"id":"hallucinated","text":"Should be ignored"}\n',
      '{"id":"t1_001","text":"Confident legal advice\\nwith newline"}\n',
      '```\n',
    ];

    const emitted = chunks.flatMap((c) => parser.push(c));
    emitted.push(...parser.flush());

    assert.equal(emitted.length, 2);
    assert.deepEqual(emitted[0], {
      id: 't3_abc:title',
      text: 'Passive-aggressive rant about roommate',
    });
    assert.deepEqual(emitted[1], {
      id: 't1_001',
      text: 'Confident legal advice with newline',
    });
    assert.deepEqual(parser.getMissingIds(), []);
  });

  it('recovers malformed JSON lines via regex fallback and tracks missing IDs', () => {
    const parser = new NdjsonStreamParser(['t1_a', 't1_b']);
    const emitted = parser.push(
      'Sure! {"id": "t1_a", "text": "Pedantic correction with extra trailing comma", }\n',
    );
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].id, 't1_a');
    assert.equal(emitted[0].text, 'Pedantic correction with extra trailing comma');
    assert.deepEqual(parser.getMissingIds(), ['t1_b']);
  });

  it('deduplicates repeated IDs', () => {
    const parser = new NdjsonStreamParser(['t1_x']);
    const first = parser.push('{"id":"t1_x","text":"First version"}\n');
    const second = parser.push('{"id":"t1_x","text":"Duplicate version"}\n');
    assert.equal(first.length, 1);
    assert.equal(second.length, 0);
  });
});
