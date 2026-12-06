// The made-up Orca the tests read: two active bot groups and one that has not started, a bot
// two groups share, a bot in no group, a bot the registry does not name. The values the tests
// expect are these.

import { json, type FakeOrca } from './fixtures.ts'

/** When `mail1` was written: Orca stores a mail's time as UTC text. */
export const MAIL1_AT = Date.UTC(2026, 0, 2, 3, 4, 5)

const alpha = json({ kind: 'bot', botId: 'alpha', chatId: 'sess-alpha' })
const beta = json({ kind: 'bot', botId: 'beta', chatId: 'sess-beta' })
const gamma = json({ kind: 'bot', botId: 'gamma', chatId: 'sess-gamma' })
const delta = json({ kind: 'bot', botId: 'delta', chatId: 'sess-delta' })
const owner = json({ kind: 'owner' })

export function seedSample(orca: FakeOrca): void {
  orca.bot('alpha', 'Alpha Writer')
  orca.bot('beta', 'Beta Researcher')
  orca.bot('gamma', 'Gamma Editor')
  orca.bot('delta', 'Delta Solo')
  // `zeta` is in no registry and says nothing; `epsilon` is only named by what it said.

  orca.write('orchestration.db', {
    bot_groups: [
      {
        id: 'g1',
        record: json({
          id: 'g1',
          name: 'Team One',
          createdAt: 1000,
          members: [
            { botId: 'alpha', sessionId: 'm-alpha' },
            { botId: 'gamma', sessionId: 'm-gamma' }
          ]
        })
      },
      {
        id: 'g2',
        record: json({
          id: 'g2',
          name: 'Team Two',
          createdAt: 2000,
          members: [
            { botId: 'beta', sessionId: 'm-beta' },
            { botId: 'gamma', sessionId: 'm-gamma-2' }
          ]
        })
      },
      {
        id: 'g0',
        record: json({
          id: 'g0',
          name: 'Team Quiet',
          createdAt: 3000,
          members: [{ botId: 'zeta', sessionId: 'm-zeta' }]
        })
      }
    ],
    bot_group_sidebar: [
      { group_id: 'g2', sidebar_order: 1, latest: null },
      { group_id: 'g1', sidebar_order: 2, latest: null }
    ],
    bot_group_messages: [
      {
        sequence: 1,
        id: 'm1',
        group_id: 'g1',
        record: json({
          id: 'm1',
          groupId: 'g1',
          author: { kind: 'owner' },
          text: 'Start the pipeline.',
          createdAt: 100,
          turns: []
        })
      },
      {
        sequence: 2,
        id: 'm2',
        group_id: 'g1',
        record: json({
          id: 'm2',
          groupId: 'g1',
          author: { kind: 'bot', id: 'gamma', name: 'Gamma Editor' },
          text: 'Gamma Editor read a change to its items.',
          createdAt: 300,
          turns: [
            { botId: 'gamma', botName: 'Gamma Editor', sessionId: 'sess-gamma', reply: 'On it.', handedOff: [] }
          ]
        })
      },
      {
        sequence: 3,
        id: 'm3',
        group_id: 'g2',
        record: json({
          id: 'm3',
          groupId: 'g2',
          author: { kind: 'bot', id: 'epsilon', name: 'Epsilon Guest' },
          requester: { id: 'beta', name: 'Beta Researcher' },
          text: 'Beta Researcher asked Epsilon Guest',
          createdAt: 350,
          turns: [
            {
              botId: 'epsilon',
              botName: 'Epsilon Guest',
              sessionId: 'sess-epsilon',
              reply: 'NO_REPLY',
              answer: 'Here is the research.',
              handedOff: ['gamma']
            }
          ]
        })
      },
      {
        sequence: 4,
        id: 'm4',
        group_id: 'g2',
        record: json({
          id: 'm4',
          groupId: 'g2',
          author: { kind: 'owner' },
          text: 'Run the digest.',
          createdAt: 400,
          automationRun: { automation: { name: 'Daily digest' }, trigger: 'schedule' },
          turns: [
            { botId: 'beta', botName: 'Beta Researcher', sessionId: 'sess-beta', reply: 'Digest ready.', handedOff: [], error: null }
          ]
        })
      },
      {
        sequence: 5,
        id: 'm5',
        group_id: 'g2',
        record: json({
          id: 'm5',
          groupId: 'g2',
          author: { kind: 'bot', id: 'epsilon', name: 'Epsilon Guest' },
          requester: { id: 'beta', name: 'Beta Researcher' },
          text: 'Beta Researcher asked Epsilon Guest again',
          createdAt: 450,
          turns: [
            { botId: 'epsilon', botName: 'Epsilon Guest', sessionId: 'sess-epsilon', reply: 'NO_REPLY', handedOff: [] }
          ]
        })
      }
    ],
    bot_requests: [
      {
        message_id: 'r1',
        from_bot_id: 'alpha',
        to_bot_id: 'gamma',
        record: json({
          fromBotId: 'alpha',
          fromBotName: 'Alpha Writer',
          toBotId: 'gamma',
          toBotName: 'Gamma Editor',
          purpose: 'handoff',
          group: { id: 'g1', sourceSessionId: 'sess-alpha', targetSessionId: 'sess-gamma' }
        })
      }
    ],
    messages: [
      {
        id: 'mail1',
        sequence: 1,
        type: 'status',
        from_handle: 'orca:items',
        to_handle: 'orca_session_id:sess-alpha',
        subject: 'Your owner updated item 1',
        body: 'Item 1 changed.',
        payload: json({ itemOwner: { botId: 'alpha', name: 'Alpha Writer' } }),
        read: 1,
        created_at: '2026-01-02 03:04:05'
      },
      {
        id: 'mail2',
        sequence: 2,
        type: 'handoff',
        from_handle: 'orca_session_id:sess-beta',
        to_handle: 'orca_session_id:sess-alpha',
        subject: 'Please review',
        body: 'The draft is yours.',
        payload: json({ botRequest: { from: 'Beta Researcher' } }),
        read: 0,
        created_at: '2026-01-02 04:00:00'
      },
      {
        id: 'mail3',
        sequence: 3,
        type: 'worker_done',
        from_handle: 'structworker_w1',
        to_handle: 'run:run_1',
        subject: 'Validated',
        body: 'All checks passed.',
        payload: json({ dispatchId: 'ctx_w1', outcome: 'succeeded' }),
        read: 1,
        created_at: '2026-01-02 05:00:00'
      },
      {
        id: 'mail4',
        sequence: 4,
        type: 'question',
        from_handle: 'run:run_9',
        to_handle: 'orca_session_id:sess-nobody',
        subject: 'Anyone there?',
        body: 'No team claims this.',
        payload: null,
        read: 0,
        created_at: '2026-01-02 06:00:00'
      },
      {
        id: 'mail5',
        sequence: 5,
        type: 'status',
        from_handle: 'orca:items',
        to_handle: 'orca_session_id:sess-delta',
        subject: 'Item 4 was made',
        body: 'A standalone task.',
        payload: json({ itemOwner: { botId: 'delta' } }),
        read: 1,
        created_at: '2026-01-02 07:00:00'
      }
    ]
  })

  orca.write('bot-items.sqlite', {
    items: [
      {
        uid: 'i1',
        number: 1,
        owner_bot_id: 'alpha',
        chat_id: 'sess-alpha',
        source: json({ kind: 'home', title: 'Home Chat' }),
        title: 'Write the draft',
        description: 'A short draft.',
        done_means: 'The owner approves it',
        status: 'working',
        close_note: null,
        created_at: 1000,
        last_activity_at: 5100,
        closed_at: null
      },
      {
        uid: 'i2',
        number: 2,
        owner_bot_id: 'beta',
        chat_id: 'sess-beta',
        source: json({ kind: 'chat', title: 'Studio' }),
        title: 'Research the market',
        description: null,
        done_means: null,
        status: 'waiting',
        close_note: null,
        created_at: 1100,
        last_activity_at: 4000,
        closed_at: null
      },
      {
        uid: 'i3',
        number: 3,
        owner_bot_id: 'gamma',
        chat_id: 'sess-gamma',
        source: json({ kind: 'home', title: 'Home Chat' }),
        title: 'Edit the video',
        description: null,
        done_means: null,
        status: 'done',
        close_note: 'Shipped.',
        created_at: 900,
        last_activity_at: 3001,
        closed_at: 3001
      },
      {
        uid: 'i4',
        number: 4,
        owner_bot_id: 'delta',
        chat_id: 'sess-delta',
        source: json({ kind: 'home', title: 'Home Chat' }),
        title: 'Standalone task',
        description: null,
        done_means: null,
        status: 'planned',
        close_note: null,
        created_at: 1200,
        last_activity_at: 1200,
        closed_at: null
      },
      {
        uid: 'i5',
        number: 5,
        owner_bot_id: 'alpha',
        chat_id: 'sess-alpha',
        source: json({ kind: 'automation', title: 'Nightly job' }),
        title: 'Old report',
        description: null,
        done_means: null,
        status: 'done',
        close_note: null,
        created_at: 500,
        last_activity_at: 800,
        closed_at: 800
      },
      {
        uid: 'i6',
        number: 6,
        owner_bot_id: 'beta',
        chat_id: 'sess-beta',
        source: json({ kind: 'home', title: 'Home Chat' }),
        title: 'Publish the interview',
        description: null,
        done_means: null,
        status: 'needs_you',
        close_note: null,
        created_at: 1300,
        last_activity_at: 6100,
        closed_at: null
      }
    ],
    // Ids rise with time, as Orca writes them.
    item_events: [
      {
        id: 1,
        item_uid: 'i1',
        kind: 'made',
        actor: alpha,
        data: json({ title: 'Write the draft', status: 'planned', doneMeans: 'The owner approves it' }),
        created_at: 1000
      },
      {
        id: 2,
        item_uid: 'i1',
        kind: 'edited',
        actor: alpha,
        data: json({ fields: { description: { from: 'First words.', to: 'A short draft.' } } }),
        created_at: 1500
      },
      {
        id: 3,
        item_uid: 'i1',
        kind: 'status',
        actor: alpha,
        data: json({ from: 'planned', to: 'working', note: 'First draft done.' }),
        created_at: 2000
      },
      {
        id: 4,
        item_uid: 'i1',
        kind: 'commented',
        actor: alpha,
        data: json({
          text: 'Daily report: two sections written.',
          ask: {
            context: 'Daily report',
            questions: [{ prompt: 'Publish it?', options: [{ label: 'yes' }, { label: 'no' }], recommended: 0 }]
          }
        }),
        created_at: 5000
      },
      { id: 5, item_uid: 'i1', kind: 'commented', actor: owner, data: json({ text: 'Looks good.', answers: '4' }), created_at: 5100 },
      {
        id: 6,
        item_uid: 'i2',
        kind: 'status',
        actor: beta,
        data: json({ from: 'planned', to: 'waiting', note: 'Waiting for Gamma Editor.' }),
        created_at: 4000
      },
      { id: 7, item_uid: 'i3', kind: 'commented', actor: owner, data: json({ text: 'Approved.' }), created_at: 3000 },
      {
        id: 8,
        item_uid: 'i3',
        kind: 'status',
        actor: gamma,
        data: json({ from: 'working', to: 'done', actsFor: [{ kind: 'owner' }] }),
        created_at: 3001
      },
      {
        id: 9,
        item_uid: 'i4',
        kind: 'made',
        actor: delta,
        data: json({ title: 'Standalone task', status: 'planned' }),
        created_at: 1200
      },
      { id: 10, item_uid: 'i5', kind: 'status', actor: alpha, data: json({ from: 'planned', to: 'done' }), created_at: 800 },
      { id: 11, item_uid: 'i6', kind: 'status', actor: beta, data: json({ from: 'planned', to: 'working' }), created_at: 1300 },
      {
        id: 12,
        item_uid: 'i6',
        kind: 'commented',
        actor: beta,
        data: json({
          text: 'The interview is edited.',
          // The question the owner still has to answer.
          ask: { questions: [{ prompt: 'Publish it tonight?', options: [{ label: 'Publish' }, { label: 'Wait' }], recommended: 1 }] }
        }),
        created_at: 6000
      },
      { id: 13, item_uid: 'i6', kind: 'status', actor: beta, data: json({ from: 'working', to: 'needs_you' }), created_at: 6000 }
    ],
    item_links: [{ item_uid: 'i1', kind: 'file', ref: 'vault/report.md' }]
  })

  orca.write('bot-work.sqlite', { bot_work: [{ bot_id: 'beta', dispatch_id: 'w1' }] })
}
