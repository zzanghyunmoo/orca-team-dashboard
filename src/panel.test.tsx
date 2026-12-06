// `orca plugin test` runs this in Node with the same runtime and checks Orca uses. The panel is
// mounted over a stand-in worker whose answers are what the real readers make of the sample
// (src/testing/sample.ts), so it draws the shapes the worker really sends.
import {
  afterEach,
  assert,
  beforeEach,
  hostError,
  mockHost,
  mount,
  test,
  type MockRequests,
  type TestPanel
} from 'orca/testing'
import * as panelModule from './panel'
import { readItem, readOverview, readTeam } from './data/read'
import { check, ownLooks, tick } from './state'
import { UNASSIGNED_TEAM } from './protocol'
import { makeOrca, type FakeOrca } from './testing/fixtures'
import { seedSample } from './testing/sample'

let panel: TestPanel | undefined
/** The made-up Orcas of the test in progress; their files go when it ends. */
const made: FakeOrca[] = []
/** What `dashboard.stamp` answers: the same until a test changes it, as Orca's files would. */
const UNCHANGED = 'unchanged'
let files = UNCHANGED
// A test calls `check` itself: the clock's own looks stay off unless a test turns them on.
beforeEach(() => {
  ownLooks.on = false
})
afterEach(() => {
  ownLooks.on = true
  panel?.unmount()
  for (const orca of made.splice(0)) orca.remove()
  files = UNCHANGED
})

/** The worker's answers for the sample. The functions read a temporary Orca when the panel
 *  asks, so it stays until the test ends. */
function workerAnswers(): MockRequests & Record<string, unknown> {
  const orca = makeOrca()
  made.push(orca)
  seedSample(orca)
  const overview = readOverview(orca.paths)
  return {
    'dashboard.overview': overview,
    'dashboard.team': ({ teamId }: { teamId: string }) => readTeam(orca.paths, { teamId }),
    'dashboard.item': ({ uid }: { uid: string }) => readItem(orca.paths, { uid }),
    // Unchanged, what the overview was read with; a test sets another to play Orca's files changing.
    'dashboard.stamp': () => ({ stamp: files === UNCHANGED ? overview.stamp : files })
  }
}

/** Every request the panel made of the worker, by name. */
function asked(view: TestPanel): string[] {
  return view.host.callsOf('plugin.request').map((call) => String((call as { name: unknown }).name))
}

function lastCall(view: TestPanel): string {
  return JSON.stringify(view.host.callsOf('plugin.request').at(-1))
}

function markdown(view: TestPanel): string[] {
  return view.findAll({ type: 'Markdown' }).map((node) => String(node.props.content))
}

function row(view: TestPanel, pattern: RegExp) {
  return view.find({ type: 'ListItem', text: pattern })
}

test('shows every team with its counts and the latest word on it, and reads again on refresh', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }) })
  const two = row(panel, /^Team Two/)
  assert.ok(two)
  assert.match(two.text, /Needs you 1/)
  assert.match(two.text, /Waiting 1/)
  assert.match(two.text, /Done 1/)
  assert.match(two.text, /Latest report · Beta Researcher: The interview is edited\./)
  // The kit folds a no-break space into a plain one; Orca's renderer keeps the two together.
  assert.match(two.text, /2 members/)
  assert.match(row(panel, /^Team One/)?.text ?? '', /Working 1/)
  assert.match(row(panel, /Team Quiet/)?.text ?? '', /No report or discussion yet/)
  assert.match(row(panel, /In no group/)?.text ?? '', /Planned 1/)
  assert.deepEqual(asked(panel), ['dashboard.overview'])

  await panel.press({ label: 'Refresh' })
  assert.deepEqual(asked(panel), ['dashboard.overview', 'dashboard.overview'])
  assert.deepEqual([panel.errors, panel.warnings, panel.refusals], [[], [], []])
})

test('lists what waits on the owner, with the question and its answers, and opens it', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }) })
  const callout = panel.find({ type: 'Callout', text: /Needs your decision \(1\)/ })
  assert.ok(callout)
  assert.match(callout.text, /Answer in Orca’s bot panel/)
  const waiting = row(panel, /#6 Publish the interview/)
  assert.ok(waiting)
  assert.match(waiting.text, /Team Two · Beta Researcher · /)
  assert.match(waiting.text, /Publish it tonight\?/)
  // The answer the bot recommends stands out; the others are neutral.
  assert.equal(panel.find({ type: 'Badge', text: 'Wait' })?.props.tone, 'accent')
  assert.equal(panel.find({ type: 'Badge', text: 'Publish' })?.props.tone, 'neutral')

  // One press opens the work item in its team: the team, then the item.
  await panel.press({ type: 'ListItem', text: /#6 Publish the interview/ })
  assert.equal(
    panel.find({ type: 'Heading', text: '#6 Publish the interview' })?.text,
    '#6 Publish the interview'
  )
  assert.deepEqual(asked(panel).slice(1), ['dashboard.team', 'dashboard.item'])
  assert.equal(lastCall(panel).includes('"uid":"i6"'), true)
  // The question waiting is put first, above the item's details.
  const ask = panel.findAll({ type: 'Callout', text: /Asks the owner/ })
  assert.equal(ask.length, 1)
  assert.equal(ask[0]?.props.title, 'Asks the owner')
  assert.match(ask[0]?.text ?? '', /Publish it tonight\?/)
  // ...and with it, where it is answered.
  assert.match(ask[0]?.text ?? '', /Answer in Orca’s bot panel/)
  // Back goes to the team, whose board has a column for it.
  await panel.press({ text: 'Back' })
  assert.ok(panel.find({ type: 'Heading', text: 'Team Two' }))
  assert.equal(row(panel, /#6 Publish the interview/)?.text.includes('shared bot'), false)
})

test('reads the open view again when what Orca keeps changes, and only then', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }) })
  assert.deepEqual(asked(panel), ['dashboard.overview'])

  // Nothing changed: one look, and no second read.
  await check()
  assert.deepEqual(asked(panel), ['dashboard.overview', 'dashboard.stamp'])
  assert.equal(panel.find({ label: 'Refresh' })?.disabled, false)

  // A change: the open view is read again, quietly.
  files = 'changed'
  await check()
  assert.deepEqual(asked(panel), ['dashboard.overview', 'dashboard.stamp', 'dashboard.stamp', 'dashboard.overview'])

  // In a team, it is the team that is read again.
  await panel.press({ type: 'ListItem', text: /^Team One/ })
  await check()
  assert.equal(lastCall(panel).includes('dashboard.team'), true)
  files = 'changed again'
  await check()
  assert.equal(lastCall(panel).includes('dashboard.team'), true)

  // Off: nothing is asked, changed or not.
  await panel.press({ text: 'Back' })
  await panel.select({ label: 'Auto-refresh' }, 'off')
  const before = asked(panel).length
  files = 'once more'
  await check()
  assert.equal(asked(panel).length, before)
  assert.equal(panel.persisted.plugin['auto.refresh'], 'off')

  // Hidden, nothing is looked at; shown again, at once.
  await panel.select({ label: 'Auto-refresh' }, '30')
  await panel.setVisible(false)
  await check()
  assert.equal(asked(panel).length, before)
  await panel.setVisible(true)
  await check()
  // Shown again, it looks at once; and what changed while hidden is read.
  assert.deepEqual(asked(panel).slice(-2), ['dashboard.stamp', 'dashboard.overview'])
})

test('the clock looks by its interval, and reads again only on a change', async () => {
  ownLooks.on = true
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }) })
  // The first look is due at once.
  await tick(1_000_000)
  assert.deepEqual(asked(panel), ['dashboard.overview', 'dashboard.stamp'])

  // Every thirty seconds by default: not yet after twenty-nine, then once thirty have passed.
  files = 'changed'
  await tick(1_029_000)
  assert.equal(asked(panel).length, 2)
  await tick(1_030_000)
  assert.deepEqual(asked(panel).slice(-2), ['dashboard.stamp', 'dashboard.overview'])

  // A shorter interval chosen, the next look comes sooner.
  await panel.select({ label: 'Auto-refresh' }, '10')
  files = 'changed again'
  await tick(1_039_000)
  assert.deepEqual(asked(panel).slice(-1), ['dashboard.overview'])
  await tick(1_040_000)
  assert.deepEqual(asked(panel).slice(-2), ['dashboard.stamp', 'dashboard.overview'])
})

test('keeps what is on screen when a look for a change fails', async () => {
  const answers = workerAnswers()
  panel = await mount(panelModule, {
    host: mockHost({
      requests: {
        ...answers,
        'dashboard.stamp': () => {
          throw hostError('unavailable', 'The worker is not running.')
        }
      }
    })
  })
  assert.ok(row(panel, /^Team Two/))
  await check()
  assert.ok(row(panel, /^Team Two/))
  assert.equal(panel.find({ type: 'Callout', text: /Could not read/ }), null)
})

test('shows a team as a board by status, with closed work folded under', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }) })
  await panel.press({ type: 'ListItem', text: /^Team Two/ })
  assert.equal(panel.find({ type: 'Heading', text: 'Team Two' })?.text, 'Team Two')
  assert.deepEqual(asked(panel), ['dashboard.overview', 'dashboard.team'])
  // Tabs carry no counts, so four of them fit a narrow sidebar; the counts sit above.
  assert.deepEqual(
    panel.findAll({ type: 'Tab' }).map((tab) => tab.props.label),
    ['Board', 'Chat', 'Mail', 'Bots']
  )
  assert.equal(
    panel.find({ text: 'Closed work 1 · Chat 3 · Mail 2' })?.text,
    'Closed work 1 · Chat 3 · Mail 2'
  )
  // A column per status with work in it, the one that needs a person first; a card says whose
  // it is and the latest report, not its status: the column is its status.
  assert.deepEqual(
    panel.findAll({ type: 'List' }).map((list) => list.props.label),
    ['Needs you 1', 'Waiting 1']
  )
  const publish = row(panel, /#6 Publish the interview/)
  assert.ok(publish)
  assert.match(publish.text, /Beta Researcher/)
  assert.match(publish.text, /Latest report · Beta Researcher: The interview is edited\./)
  assert.equal(publish.text.includes('Needs you'), false)
  assert.ok(row(panel, /#2 Research the market/))
  assert.equal(row(panel, /#3 Edit the video/), null)
  await panel.toggle({ type: 'Collapsible', text: /Closed work 1/ })
  assert.match(row(panel, /#3 Edit the video/)?.text ?? '', /shared bot/)

  // Discussion: who asked whom inside the group, and whether an answer came.
  await panel.select({ label: 'Team sections' }, 'discussion')
  const unanswered = panel.find({ text: 'Request: Beta Researcher → Epsilon Guest · awaiting an answer' })
  assert.equal(unanswered?.props.tone, 'warning')
  // The one Epsilon Guest answered carries no mark: its reply is under the line.
  assert.equal(panel.find({ text: 'Request: Beta Researcher → Epsilon Guest' })?.props.tone, 'neutral')
  assert.ok(markdown(panel).includes('Here is the research.'))
  await panel.select({ label: 'Team sections' }, 'mail')
  assert.ok(panel.find({ type: 'Collapsible', text: /Validated/ }))
  await panel.select({ label: 'Team sections' }, 'members')
  assert.match(row(panel, /Beta Researcher/)?.text ?? '', /2 open/)
})

test('with nothing open, a team shows its closed work unfolded', async () => {
  const answers = workerAnswers()
  const team = answers['dashboard.team'] as (input: { teamId: string }) => TdTeamDetail
  panel = await mount(panelModule, {
    host: mockHost({
      requests: {
        ...answers,
        'dashboard.team': (input: { teamId: string }) => {
          const whole = team(input)
          return {
            ...whole,
            items: whole.items.map((item) => ({ ...item, status: 'done' as const })),
            closedTotal: whole.items.length
          }
        }
      }
    })
  })
  await panel.press({ type: 'ListItem', text: /^Team One/ })
  assert.ok(panel.find({ type: 'EmptyState', text: /^Nothing open/ }))
  assert.equal(panel.find({ type: 'Collapsible', text: /Closed work 3/ })?.props.defaultOpen, true)
  // Shown at once: no press was needed to see it.
  assert.ok(row(panel, /#1 Write the draft/))
  assert.ok(row(panel, /#5 Old report/))
})

test('shows every question a work item put to the owner with its answers', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }) })
  await panel.press({ type: 'ListItem', text: /^Team One/ })
  await panel.press({ type: 'ListItem', text: /#1 Write the draft/ })
  assert.equal(panel.find({ type: 'Heading', text: '#1 Write the draft' })?.text, '#1 Write the draft')
  assert.equal(panel.find({ type: 'KeyValue' })?.text.includes('Alpha Writer'), true)
  assert.ok(markdown(panel).includes('Looks good.'))
  // The item is not waiting on the owner, so its question is one more line of the history.
  assert.equal(panel.findAll({ type: 'Callout', text: /Asks the owner/ }).length, 1)
  assert.ok(panel.find({ text: 'Publish it?' }))
  assert.equal(panel.find({ type: 'Badge', text: 'yes' })?.props.tone, 'accent')
  assert.ok(panel.find({ type: 'Badge', text: 'no' }))
  assert.ok(panel.find({ text: 'changed status: Planned → Working' }))
  assert.ok(panel.find({ text: 'made the item' }))
  assert.equal(markdown(panel).includes('First draft done.'), true)

  // Back to the team, read again, then back to every team, read again.
  await panel.press({ text: 'Back' })
  assert.ok(panel.find({ type: 'Heading', text: 'Team One' }))
  assert.equal(lastCall(panel).includes('dashboard.team'), true)
  await panel.press({ text: 'Back' })
  assert.equal(panel.find({ type: 'Heading', text: 'Team Dashboard' })?.text, 'Team Dashboard')
  assert.equal(lastCall(panel).includes('dashboard.overview'), true)
  assert.deepEqual([panel.errors, panel.warnings, panel.refusals], [[], [], []])
})

test('says what it could not read, and shows the rest', async () => {
  const answers = workerAnswers()
  const withoutWorker = {
    ...answers,
    'dashboard.overview': () => {
      throw hostError('unavailable', 'The worker is not running.')
    }
  }
  panel = await mount(panelModule, { host: mockHost({ requests: withoutWorker }) })
  assert.match(panel.find({ type: 'Callout' })?.text ?? '', /worker did not answer/)
  assert.equal(row(panel, /^Team Two/), null)
  await panel.unmount()

  const overview = answers['dashboard.overview'] as TdOverview
  panel = await mount(panelModule, {
    host: mockHost({
      requests: {
        ...answers,
        'dashboard.overview': { ...overview, warnings: ['mail: no such table: messages'] }
      }
    })
  })
  assert.match(
    panel.find({ type: 'Callout', text: /could not be read/ })?.text ?? '',
    /Some of the data could not be read.*mail: no such table: messages/
  )
  assert.ok(row(panel, /^Team Two/))
  assert.deepEqual(panel.refusals, [])
})

test('opens the team of work in no group, and a work item that is gone', async () => {
  const answers = workerAnswers()
  panel = await mount(panelModule, {
    host: mockHost({
      requests: { ...answers, 'dashboard.item': () => ({ item: null, stamp: 'none' }) }
    })
  })
  await panel.press({ type: 'ListItem', text: /In no group/ })
  assert.equal(panel.find({ type: 'Heading', text: 'In no group' })?.text, 'In no group')
  assert.equal(lastCall(panel).includes(UNASSIGNED_TEAM), true)
  assert.ok(row(panel, /#4 Standalone task/))
  await panel.press({ type: 'ListItem', text: /#4 Standalone task/ })
  assert.match(
    panel.find({ type: 'EmptyState', text: /cannot be found/ })?.text ?? '',
    /^This work item cannot be found/
  )
})

test('asks for the next page of a long discussion', async () => {
  const answers = workerAnswers()
  const team = answers['dashboard.team'] as (input: { teamId: string }) => TdTeamDetail
  panel = await mount(panelModule, {
    host: mockHost({
      requests: {
        ...answers,
        'dashboard.team': (input: { teamId: string }) => ({ ...team(input), discussionTotal: 99 })
      }
    })
  })
  await panel.press({ type: 'ListItem', text: /^Team One/ })
  await panel.select({ label: 'Team sections' }, 'discussion')
  assert.equal(panel.find({ text: 'Showing 2 of 99' })?.text, 'Showing 2 of 99')
  await panel.press({ text: 'Show more' })
  assert.equal(lastCall(panel).includes('"discussionLimit":60'), true)
})

test('speaks Korean in a Korean Orca', async () => {
  panel = await mount(panelModule, { host: mockHost({ requests: workerAnswers() }), locale: 'ko-KR' })
  assert.equal(panel.find({ type: 'Heading', text: '팀 대시보드' })?.text, '팀 대시보드')
  assert.match(row(panel, /^Team Two/)?.text ?? '', /결정 필요 1/)
  assert.match(row(panel, /^Team Two/)?.text ?? '', /최근 보고 · Beta Researcher: /)
  assert.ok(row(panel, /그룹 미할당/))
  assert.ok(panel.find({ type: 'Callout', text: /결정이 필요한 항목 1/ }))
  assert.equal(panel.find({ type: 'Select' })?.props.label, '자동 갱신')
  await panel.press({ label: '새로고침' })
  await panel.press({ type: 'ListItem', text: /^Team Two/ })
  assert.equal(panel.find({ type: 'Heading', text: 'Team Two' })?.text, 'Team Two')
  assert.deepEqual(
    panel.findAll({ type: 'Tab' }).map((tab) => tab.props.label),
    ['칸반', '대화', '메일', '멤버']
  )
  assert.equal(panel.findAll({ type: 'List' })[0]?.props.label, '결정 필요 1')
  assert.match(row(panel, /#2 Research the market/)?.text ?? '', /Beta Researcher/)
  assert.equal(row(panel, /#2 Research the market/)?.text.includes('공용 봇'), false)
  await panel.toggle({ type: 'Collapsible', text: /끝낸 작업 1/ })
  assert.equal(row(panel, /#3 Edit the video/)?.text.includes('공용 봇'), true)
})

test('keeps the section and the refresh interval it was left on', async () => {
  const host = mockHost({ requests: workerAnswers() })
  panel = await mount(panelModule, { host })
  await panel.press({ type: 'ListItem', text: /^Team Two/ })
  await panel.select({ label: 'Team sections' }, 'mail')
  assert.equal(panel.persisted.plugin['team.section'], 'mail')
  await panel.press({ text: 'Back' })
  await panel.select({ label: 'Auto-refresh' }, '10')
  assert.equal(panel.persisted.plugin['auto.refresh'], '10')
  await panel.unmount()

  panel = await mount(panelModule, {
    host,
    persisted: { plugin: { 'team.section': 'mail', 'auto.refresh': '10' } }
  })
  assert.equal(panel.find({ label: 'Auto-refresh' })?.props.value, '10')
  await panel.press({ type: 'ListItem', text: /^Team Two/ })
  assert.ok(panel.find({ type: 'Collapsible', text: /Validated/ }))
  assert.equal(row(panel, /#2 Research the market/), null)
})
