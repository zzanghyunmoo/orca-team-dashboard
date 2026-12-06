import { assert, test } from 'orca/testing'
import { oneLine, plain, summary } from './format'

test('reads Markdown as the words of one line, for a summary', () => {
  assert.equal(
    plain(
      '# Daily report\n\nFull report: `vault/a.md`, **PASS**; see [the file](file:///x.md).\n- item one\n- item two'
    ),
    'Daily report · Full report: vault/a.md, PASS; see the file. · item one · item two'
  )
  // A code fence loses its markers, not its text.
  assert.equal(summary('```\ncode\n```\ntext', 40), 'code · text')
  // What is not Markdown stays: an underscored name, a lone star.
  assert.equal(plain('snake_case and a*b'), 'snake_case and a*b')
  // Over a table rule and a blockquote.
  assert.equal(plain('> quoted\n\n---\nafter'), 'quoted · after')
})

test('cuts one line with an ellipsis, folding runs of space', () => {
  assert.equal(oneLine('  a   b\n c ', 20), 'a b c')
  assert.equal(summary('x'.repeat(50), 10).length, 10)
  assert.equal(summary('x'.repeat(50), 10).endsWith('…'), true)
})
