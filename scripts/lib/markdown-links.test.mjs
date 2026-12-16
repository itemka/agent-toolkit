import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  headingSlugs,
  isLocalTarget,
  listLinks,
  listProseLines,
  mapLinks,
  splitTarget,
} from './markdown-links.mjs';

describe('listLinks', () => {
  it('lists inline link targets with their line numbers', () => {
    const markdown = ['See [a](a.md).', '', 'Then [b](../b.md#part "Title") and [c](c.md).'].join(
      '\n',
    );

    assert.deepEqual(listLinks(markdown), [
      { line: 1, target: 'a.md' },
      { line: 3, target: '../b.md#part' },
      { line: 3, target: 'c.md' },
    ]);
  });

  it('skips links in fenced code blocks and inline code spans', () => {
    const markdown = [
      'Use `[x](skipped.md)` here.',
      '```md',
      '[y](fenced.md)',
      '```',
      '~~~',
      '[z](tilde.md)',
      '~~~',
      '[kept](kept.md)',
    ].join('\n');

    assert.deepEqual(listLinks(markdown), [{ line: 8, target: 'kept.md' }]);
  });

  it('skips fences inside list items and quotes, and reads the prose after them', () => {
    const markdown = [
      '- ```sh',
      '  [a](in-list.md)',
      '  ```',
      '> ```',
      '> [b](in-quote.md)',
      '> ```',
      '[after](after.md)',
    ].join('\n');

    assert.deepEqual(listLinks(markdown), [{ line: 7, target: 'after.md' }]);
  });

  it('does not take inline code with three backticks for a fence', () => {
    const markdown = ['```code``` and [a](a.md)', '[b](b.md)'].join('\n');

    assert.deepEqual(listLinks(markdown), [
      { line: 1, target: 'a.md' },
      { line: 2, target: 'b.md' },
    ]);
  });

  it('keeps a fence open until a matching marker of at least the same length', () => {
    const markdown = ['````', '```', '[inside](inside.md)', '````', '[after](after.md)'].join('\n');

    assert.deepEqual(listLinks(markdown), [{ line: 5, target: 'after.md' }]);
  });
});

describe('listProseLines', () => {
  it('lists lines outside fenced code blocks, code spans included', () => {
    const markdown = ['Use `.agents/` here.', '```sh', 'ls .agents/', '```', 'After.'].join('\n');

    assert.deepEqual(listProseLines(markdown), [
      { line: 1, text: 'Use `.agents/` here.' },
      { line: 5, text: 'After.' },
    ]);
  });
});

describe('mapLinks', () => {
  it('rewrites only link targets and keeps the rest of the line', () => {
    const markdown = 'A [link](old.md), `[code](old.md)`, and [another](old.md#x).';

    const result = mapLinks(markdown, (target) => target.replace('old', 'new'));

    assert.equal(result, 'A [link](new.md), `[code](old.md)`, and [another](new.md#x).');
  });
});

describe('headingSlugs', () => {
  it('builds GitHub-style anchors, with suffixes for repeated headings', () => {
    const markdown = [
      '# Plan Artifact Policy',
      '## Step 1 - Extract',
      '## Notes',
      '## Notes',
      '```',
      '# Not A Heading',
      '```',
    ].join('\n');

    assert.deepEqual(
      [...headingSlugs(markdown)],
      ['plan-artifact-policy', 'step-1---extract', 'notes', 'notes-1'],
    );
  });
});

describe('isLocalTarget', () => {
  it('accepts relative paths and anchors, and rejects URLs and absolute paths', () => {
    assert.equal(isLocalTarget('../skills/kit-plan/SKILL.md'), true);
    assert.equal(isLocalTarget('#section'), true);
    assert.equal(isLocalTarget('https://example.com'), false);
    assert.equal(isLocalTarget('mailto:someone@example.com'), false);
    assert.equal(isLocalTarget('/etc/hosts'), false);
  });
});

describe('splitTarget', () => {
  it('splits a target at the first #', () => {
    assert.deepEqual(splitTarget('a.md#part'), { fragment: 'part', path: 'a.md' });
    assert.deepEqual(splitTarget('a.md'), { fragment: '', path: 'a.md' });
    assert.deepEqual(splitTarget('#part'), { fragment: 'part', path: '' });
  });
});
