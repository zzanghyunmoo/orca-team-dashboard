// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
// Every type here is plain JSON so it crosses the panel/worker bridge unchanged.

/** The team of work items whose owner is in no group. */
export const UNASSIGNED_TEAM = '__unassigned'

/** Every status, the ones that most need a person first. */
export const STATUS_ORDER: readonly TdItemStatus[] = [
  'needs_you',
  'working',
  'waiting',
  'planned',
  'done',
  'canceled'
]

/** The statuses of an item still in play: the columns of a team's board. */
export const OPEN_STATUSES: readonly TdItemStatus[] = STATUS_ORDER.slice(0, 4)

/** Lines of discussion and mail a team shows first, and the most it asks for at once. */
export const PAGE = 30
export const PAGE_MAX = 100

declare global {
  type TdItemStatus = 'planned' | 'working' | 'waiting' | 'needs_you' | 'done' | 'canceled'

  /** Every status, so a count is never missing. */
  type TdStatusCounts = { [K in TdItemStatus]: number }

  type TdActorKind = 'owner' | 'bot' | 'other'

  /** Who said something and what: a status note, a comment or a line of discussion. */
  type TdWord = {
    actorKind: TdActorKind
    /** The bot's name; empty for the owner. */
    actor: string
    text: string
    at: number
  }

  /** A question a bot put to the owner, with the answers it offers. */
  type TdQuestion = {
    prompt: string
    options: string[]
    /** The option the bot recommends, as it is written in `options`; null for none. */
    recommended: string | null
  }

  type TdTeamSummary = {
    id: string
    name: string
    memberCount: number
    counts: TdStatusCounts
    /** planned + working + waiting + needs_you */
    openCount: number
    discussionCount: number
    mailCount: number
    lastActivityAt: number | null
    /** The newest line of the group's discussion. */
    lastMessage: TdWord | null
    /** The newest status note or comment on a member's work item. */
    lastReport: TdWord | null
  }

  /** A work item waiting on the owner's answer, and what it asks. */
  type TdDecision = {
    /** The first group its owner belongs to, so one row opens it; a shared bot's item is listed once. */
    teamId: string
    teamName: string
    uid: string
    number: number
    title: string
    ownerName: string
    /** Empty when the item needs the owner without asking anything in words. */
    questions: TdQuestion[]
    /** When the question was put; null when there is none. */
    askedAt: number | null
    lastActivityAt: number
  }

  type TdOverview = {
    teams: TdTeamSummary[]
    /** Work items no team could be tied to (for example the owner's Home chat). */
    unassigned: {
      counts: TdStatusCounts
      openCount: number
      total: number
      lastReport: TdWord | null
    }
    /** Every item that needs the owner's answer, newest first. */
    decisions: TdDecision[]
    generatedAt: number
    /** What Orca's files held when this was read; see `dashboard.stamp`. */
    stamp: string
    /** Data sources that could not be read; the rest still shows. */
    warnings: string[]
  }

  type TdMember = {
    botId: string
    name: string
    /** In more than one group, so its work counts in each of them. */
    shared: boolean
  }

  type TdItemEvent = {
    id: number
    kind: string
    actorKind: TdActorKind
    /** The bot's name; empty for the owner. */
    actor: string
    at: number
    /** One line: "working → done", "comment", "edited description". */
    summary: string
    /** Free text: the status note, comment text or edited fields. */
    detail: string | null
    /** A status change; null for every other kind. */
    change: { from: TdItemStatus | null; to: TdItemStatus | null } | null
    /** A bot made this change on the owner's behalf. */
    forOwner: boolean
    /** The questions this event puts to the owner; null when it puts none. */
    ask: TdQuestion[] | null
  }

  type TdWorkItem = {
    uid: string
    number: number
    title: string
    description: string | null
    doneMeans: string | null
    status: TdItemStatus
    ownerBotId: string
    ownerName: string
    /** Where the item was made: "home", "chat" or "automation". */
    sourceKind: 'home' | 'chat' | 'automation' | 'other'
    /** The title of the chat the item was made in. */
    source: string
    closeNote: string | null
    createdAt: number
    lastActivityAt: number
    closedAt: number | null
    links: { kind: string; ref: string }[]
    /** The newest status note or comment on it. Present in `dashboard.team`. */
    report?: TdWord | null
    /** Present only in `dashboard.item`. */
    events?: TdItemEvent[]
    /** Present only in `dashboard.item`. */
    eventsTotal?: number
  }

  type TdReply = {
    botId: string
    botName: string
    text: string | null
    error: string | null
    handedOffTo: string[]
  }

  type TdDiscussionMessage = {
    id: string
    sequence: number
    authorKind: 'owner' | 'bot' | 'system'
    author: string
    text: string
    at: number
    automation: string | null
    /** A bot asking another bot inside the group. */
    request: { from: string; answeredBy: string | null } | null
    replies: TdReply[]
  }

  /** Mail types Orca writes today; any other is passed through as it is. */
  type TdMailType =
    | 'status'
    | 'dispatch'
    | 'worker_done'
    | 'merge_ready'
    | 'escalation'
    | 'handoff'
    | 'decision_gate'
    | 'question'
    | 'heartbeat'

  /** Who a mail's sender or recipient is. */
  type TdMailKind = 'bot' | 'items' | 'run' | 'worker' | 'session' | 'other'

  type TdMail = {
    id: string
    sequence: number
    type: TdMailType | string
    priority: string
    from: string
    fromKind: TdMailKind
    to: string
    toKind: TdMailKind
    subject: string
    body: string
    at: number
    threadId: string | null
    read: boolean
  }

  type TdTeamDetail = {
    team: { id: string; name: string; createdAt: number | null }
    members: TdMember[]
    /** Open items first, then the newest closed ones. */
    items: TdWorkItem[]
    /** Closed items in all; `items` holds at most the newest fifty of them. */
    closedTotal: number
    /** Newest first. */
    discussion: TdDiscussionMessage[]
    discussionTotal: number
    /** Newest first. */
    mail: TdMail[]
    mailTotal: number
    generatedAt: number
    /** What Orca's files held when this was read; see `dashboard.stamp`. */
    stamp: string
    warnings: string[]
  }
}

declare module 'orca' {
  interface PluginRequests {
    /** Every team with its work counts and latest activity, and what waits on the owner. */
    'dashboard.overview': { output: TdOverview }
    /** One team (or `__unassigned`): members, work items, discussion and bot mail, newest first. */
    'dashboard.team': {
      input: { teamId: string; discussionLimit?: number; mailLimit?: number }
      output: TdTeamDetail
    }
    /** One work item with its full event history, newest first. */
    'dashboard.item': { input: { uid: string }; output: { item: TdWorkItem | null; stamp: string } }
    /**
     * What Orca's files hold right now, without opening them: the same `stamp` every answer
     * carries, so the panel can tell when one changed since it last read.
     */
    'dashboard.stamp': { output: { stamp: string } }
  }
}
