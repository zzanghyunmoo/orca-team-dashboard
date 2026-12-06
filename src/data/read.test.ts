// Reads a made-up Orca (src/testing/sample.ts) through the same code the worker runs.
import { assert, test } from 'orca/testing'

import { UNASSIGNED_TEAM } from '../protocol.ts'
import { readItem, readOverview, readStamp, readTeam } from './read.ts'
import { makeOrca } from '../testing/fixtures.ts'
import { MAIL1_AT, seedSample } from '../testing/sample.ts'

const NO_COUNTS = { planned: 0, working: 0, waiting: 0, needs_you: 0, done: 0, canceled: 0 }
const refused = (code: string) => (error: unknown): boolean => (error as { code?: string }).code === code
/** The readers throw as they read; `assert.rejects` wants the throw inside a promise. */
const outcome = (read: () => unknown): Promise<unknown> => Promise.resolve().then(read)

function seeded() {
  const orca = makeOrca()
  seedSample(orca)
  return orca
}

test('overview: every team in sidebar order with counts, latest word and mail', () => {
  const orca = seeded()
  try {
    const overview = readOverview(orca.paths)
    assert.deepEqual(overview.warnings, [])
    assert.equal(typeof overview.stamp, 'string')
    assert.ok(overview.stamp.length > 0)
    assert.deepEqual(
      overview.teams.map((team) => team.id),
      ['g2', 'g1', 'g0']
    )
    const [two, one, quiet] = overview.teams
    assert.equal(two.name, 'Team Two')
    assert.equal(two.memberCount, 2)
    assert.deepEqual(two.counts, { ...NO_COUNTS, needs_you: 1, waiting: 1, done: 1 })
    assert.equal(two.openCount, 2)
    assert.equal(two.discussionCount, 3)
    // From Beta Researcher, and from the dispatch Beta Researcher ran.
    assert.equal(two.mailCount, 2)
    // The newest line is a request nothing answered: its narration stands in for a reply.
    assert.deepEqual(two.lastMessage, {
      actorKind: 'bot',
      actor: 'Epsilon Guest',
      text: 'Beta Researcher asked Epsilon Guest again',
      at: 450
    })
    assert.deepEqual(two.lastReport, {
      actorKind: 'bot',
      actor: 'Beta Researcher',
      text: 'The interview is edited.',
      at: 6000
    })
    assert.equal(two.lastActivityAt, 6100)

    // The item Gamma Editor owns is shared: Team One counts it too.
    assert.deepEqual(one.counts, { ...NO_COUNTS, working: 1, done: 2 })
    assert.equal(one.mailCount, 2)
    assert.deepEqual(one.lastMessage, { actorKind: 'bot', actor: 'Gamma Editor', text: 'On it.', at: 300 })
    // The owner's comment is the latest word on item 1, but only a bot reports.
    assert.deepEqual(one.lastReport, {
      actorKind: 'bot',
      actor: 'Alpha Writer',
      text: 'Daily report: two sections written.',
      at: 5000
    })
    assert.equal(one.lastActivityAt, 5100)

    assert.deepEqual(quiet, {
      id: 'g0',
      name: 'Team Quiet',
      memberCount: 1,
      counts: NO_COUNTS,
      openCount: 0,
      discussionCount: 0,
      mailCount: 0,
      lastActivityAt: null,
      lastMessage: null,
      lastReport: null
    })
    assert.deepEqual(overview.unassigned, {
      counts: { ...NO_COUNTS, planned: 1 },
      openCount: 1,
      total: 1,
      lastReport: null
    })
    assert.ok(overview.generatedAt > 0)
  } finally {
    orca.remove()
  }
})

test('overview: what waits on the owner, with the question last put and its answers', () => {
  const orca = seeded()
  try {
    const overview = readOverview(orca.paths)
    assert.deepEqual(overview.decisions, [
      {
        teamId: 'g2',
        teamName: 'Team Two',
        uid: 'i6',
        number: 6,
        title: 'Publish the interview',
        ownerName: 'Beta Researcher',
        questions: [{ prompt: 'Publish it tonight?', options: ['Publish', 'Wait'], recommended: 'Wait' }],
        askedAt: 6000,
        lastActivityAt: 6100
      }
    ])

    // An item that needs the owner without a question in words is still listed, with none.
    orca.exec(
      'bot-items.sqlite',
      "update items set status = 'needs_you', last_activity_at = 7000 where uid = 'i4'"
    )
    const after = readOverview(orca.paths)
    assert.deepEqual(
      after.decisions.map((decision) => [decision.number, decision.questions, decision.askedAt]),
      [
        [4, [], null],
        [6, [{ prompt: 'Publish it tonight?', options: ['Publish', 'Wait'], recommended: 'Wait' }], 6000]
      ]
    )
    assert.equal(after.decisions[0]?.teamId, UNASSIGNED_TEAM)
    assert.equal(after.teams[0]?.counts.needs_you, 1)
  } finally {
    orca.remove()
  }
})

test('the stamp changes when what Orca keeps changes, and not when it is only read', () => {
  const orca = seeded()
  try {
    const first = readOverview(orca.paths).stamp
    assert.equal(readStamp(orca.paths).stamp, first)
    orca.exec('bot-items.sqlite', "update items set status = 'working' where uid = 'i4'")
    assert.notEqual(readStamp(orca.paths).stamp, first)
    assert.equal(readTeam(orca.paths, { teamId: 'g1' }).stamp, readStamp(orca.paths).stamp)
  } finally {
    orca.remove()
  }
})

test('a team: members, work items with their report, discussion and mail, newest first', () => {
  const orca = seeded()
  try {
    const one = readTeam(orca.paths, { teamId: 'g1' })
    assert.deepEqual(one.team, { id: 'g1', name: 'Team One', createdAt: 1000 })
    assert.deepEqual(one.members, [
      { botId: 'alpha', name: 'Alpha Writer', shared: false },
      // In Team Two as well.
      { botId: 'gamma', name: 'Gamma Editor', shared: true }
    ])
    assert.deepEqual(
      one.items.map((item) => [item.uid, item.status]),
      [['i1', 'working'], ['i3', 'done'], ['i5', 'done']]
    )
    assert.equal(one.closedTotal, 2)
    assert.deepEqual(one.items[0].report, {
      actorKind: 'bot',
      actor: 'Alpha Writer',
      text: 'Daily report: two sections written.',
      at: 5000
    })
    // Only the owner spoke on the other ones.
    assert.equal(one.items[1].report, null)
    assert.equal(one.items[2].report, null)

    assert.deepEqual(
      one.discussion.map((line) => line.id),
      ['m2', 'm1']
    )
    assert.equal(one.discussionTotal, 2)
    assert.deepEqual(one.discussion[0].replies, [
      { botId: 'gamma', botName: 'Gamma Editor', text: 'On it.', error: null, handedOffTo: [] }
    ])
    assert.equal(one.discussion[1].authorKind, 'owner')
    assert.equal(one.discussion[1].text, 'Start the pipeline.')

    assert.deepEqual(
      one.mail.map((mail) => mail.id),
      ['mail2', 'mail1']
    )
    assert.equal(one.mailTotal, 2)
    assert.equal(one.mail[0].read, false)
    const status = one.mail[1]
    assert.deepEqual(
      [status.from, status.fromKind, status.to, status.toKind, status.at],
      ['orca:items', 'items', 'Alpha Writer', 'bot', MAIL1_AT]
    )
  } finally {
    orca.remove()
  }
})

test('the other team: a request between bots, an automation line, a worker mail by its bot', () => {
  const orca = seeded()
  try {
    const two = readTeam(orca.paths, { teamId: 'g2' })
    assert.deepEqual(
      two.members.map((member) => member.name),
      ['Beta Researcher', 'Gamma Editor']
    )
    // The item that needs the owner comes first.
    assert.deepEqual(
      two.items.map((item) => [item.uid, item.status]),
      [['i6', 'needs_you'], ['i2', 'waiting'], ['i3', 'done']]
    )
    assert.equal(two.items[0].report?.text, 'The interview is edited.')
    assert.equal(two.items[1].report?.text, 'Waiting for Gamma Editor.')

    assert.deepEqual(
      two.discussion.map((line) => line.id),
      ['m5', 'm4', 'm3']
    )
    assert.equal(two.discussionTotal, 3)
    const [again, digest, asked] = two.discussion
    // A request nothing has answered: the bot's turn says so and holds no reply.
    assert.deepEqual([again.request, again.text], [
      { from: 'Beta Researcher', answeredBy: null },
      'Beta Researcher asked Epsilon Guest again'
    ])
    assert.deepEqual(again.replies, [
      { botId: 'epsilon', botName: 'Epsilon Guest', text: null, error: null, handedOffTo: [] }
    ])
    assert.equal(digest.automation, 'Daily digest')
    assert.deepEqual(
      digest.replies.map((reply) => reply.text),
      ['Digest ready.']
    )
    assert.deepEqual(asked.request, { from: 'Beta Researcher', answeredBy: null })
    // A bot another bot asked answers to the asker: its turn holds that answer.
    assert.deepEqual(asked.replies, [
      {
        botId: 'epsilon',
        botName: 'Epsilon Guest',
        text: 'Here is the research.',
        error: null,
        handedOffTo: ['Gamma Editor']
      }
    ])

    assert.deepEqual(
      two.mail.map((mail) => [mail.id, mail.from, mail.fromKind, mail.to, mail.toKind]),
      [
        ['mail3', 'Beta Researcher', 'bot', 'run_1', 'run'],
        ['mail2', 'Beta Researcher', 'bot', 'Alpha Writer', 'bot']
      ]
    )
  } finally {
    orca.remove()
  }
})

test('a team that has not started, and the team of work no group could be tied to', () => {
  const orca = seeded()
  try {
    const quiet = readTeam(orca.paths, { teamId: 'g0' })
    // In no registry and never named: shown as `bot` and its id, never a bare id.
    assert.deepEqual(quiet.members, [{ botId: 'zeta', name: 'bot zeta', shared: false }])
    assert.deepEqual([quiet.items, quiet.discussion, quiet.mail], [[], [], []])
    assert.deepEqual([quiet.discussionTotal, quiet.mailTotal, quiet.closedTotal], [0, 0, 0])

    const loose = readTeam(orca.paths, { teamId: UNASSIGNED_TEAM })
    assert.deepEqual(loose.team, { id: UNASSIGNED_TEAM, name: '', createdAt: null })
    assert.deepEqual(loose.members, [{ botId: 'delta', name: 'Delta Solo', shared: false }])
    assert.deepEqual(
      loose.items.map((item) => [item.number, item.status, item.sourceKind]),
      [[4, 'planned', 'home']]
    )
    assert.deepEqual(loose.discussion, [])
    assert.equal(loose.discussionTotal, 0)
    // Mail about a member's item is theirs.
    assert.deepEqual(
      loose.mail.map((mail) => mail.id),
      ['mail5']
    )
  } finally {
    orca.remove()
  }
})

test('a work item with its whole history, newest first', () => {
  const orca = seeded()
  try {
    const { item, stamp } = readItem(orca.paths, { uid: 'i1' })
    assert.equal(typeof stamp, 'string')
    assert.ok(item)
    assert.deepEqual(
      [item.number, item.title, item.status, item.ownerName, item.sourceKind, item.source],
      [1, 'Write the draft', 'working', 'Alpha Writer', 'home', 'Home Chat']
    )
    assert.deepEqual(item.links, [{ kind: 'file', ref: 'vault/report.md' }])
    assert.equal(item.eventsTotal, 5)
    assert.deepEqual(
      item.events?.map((event) => event.id),
      [5, 4, 3, 2, 1]
    )
    const [approved, report, started, edited, made] = item.events ?? []
    assert.deepEqual(
      [approved.kind, approved.actorKind, approved.actor, approved.detail],
      ['commented', 'owner', '', 'Looks good.']
    )
    assert.equal(report.summary, 'comment')
    // The question with the answers offered, and the one the bot recommends.
    assert.deepEqual(report.ask, [{ prompt: 'Publish it?', options: ['yes', 'no'], recommended: 'yes' }])
    assert.deepEqual(
      [edited.summary, edited.detail],
      ['edited description', 'description: First words. → A short draft.']
    )
    assert.deepEqual(
      [started.summary, started.detail, started.change, started.forOwner, started.ask],
      ['planned → working', 'First draft done.', { from: 'planned', to: 'working' }, false, null]
    )
    assert.deepEqual(
      [made.summary, made.detail, made.change, made.forOwner, made.ask],
      ['made', null, null, false, null]
    )
    assert.equal(item.report?.text, 'Daily report: two sections written.')

    // A change a bot made for the owner says so.
    const shipped = readItem(orca.paths, { uid: 'i3' }).item?.events?.[0]
    assert.deepEqual(
      [shipped?.summary, shipped?.forOwner, shipped?.detail],
      ['working → done', true, null]
    )
  } finally {
    orca.remove()
  }
})

test('how many lines a team starts with, and input it cannot answer', async () => {
  const orca = seeded()
  try {
    const short = readTeam(orca.paths, { teamId: 'g1', discussionLimit: 1, mailLimit: 1 })
    assert.deepEqual(
      short.discussion.map((line) => line.id),
      ['m2']
    )
    assert.equal(short.discussionTotal, 2)
    assert.deepEqual(
      short.mail.map((mail) => mail.id),
      ['mail2']
    )
    assert.equal(short.mailTotal, 2)
    // More than the most, or not a number: every line there is.
    const most = readTeam(orca.paths, { teamId: 'g1', discussionLimit: 99999, mailLimit: 'many' })
    assert.equal(most.discussion.length, 2)

    await assert.rejects(() => outcome(() => readTeam(orca.paths, { teamId: 'nope' })), refused('invalid_params'))
    await assert.rejects(() => outcome(() => readTeam(orca.paths, {})), refused('invalid_params'))
    await assert.rejects(() => outcome(() => readTeam(orca.paths, null)), refused('invalid_params'))
    await assert.rejects(() => outcome(() => readItem(orca.paths, {})), refused('invalid_params'))
    assert.equal(readItem(orca.paths, { uid: 'nope' }).item, null)
  } finally {
    orca.remove()
  }
})

test('what cannot be read is named, and the rest still shows', () => {
  const orca = seeded()
  try {
    // A new Orca that stores mail somewhere else.
    orca.exec('orchestration.db', 'drop table messages')
    const overview = readOverview(orca.paths)
    assert.equal(overview.teams.length, 3)
    assert.equal(overview.warnings.length, 1)
    assert.match(overview.warnings[0], /^mail: /)
    assert.equal(overview.teams[1].mailCount, 0)

    // A status this plugin has not heard of.
    orca.exec('bot-items.sqlite', "update items set status = 'archived' where uid = 'i4'")
    const after = readOverview(orca.paths)
    assert.equal(after.unassigned.counts.planned, 1)
    assert.equal(after.warnings.length, 2)
    assert.ok(after.warnings.some((warning) => /Work item #4 .*"archived"/.test(warning)))
  } finally {
    orca.remove()
  }
})

test('an Orca that is not there names the files it missed and shows nothing else', () => {
  const orca = makeOrca()
  try {
    const overview = readOverview(orca.paths)
    assert.deepEqual(overview.teams, [])
    assert.deepEqual(overview.unassigned.counts, NO_COUNTS)
    assert.deepEqual(overview.decisions, [])
    assert.equal(overview.warnings.length, 2)
    assert.match(overview.warnings[0], /orchestration\.db was not found/)
    assert.match(overview.warnings[1], /bot-items\.sqlite was not found/)
    // Reading never made a file.
    readItem(orca.paths, { uid: 'i1' })
    assert.equal(readOverview(orca.paths).warnings.length, 2)
  } finally {
    orca.remove()
  }
})
