// Pure mapping from what Orca stores to the panel's contract (src/protocol.ts). Nothing here
// reads or writes: src/data/read.ts loads rows and bot names into a Source, then calls
// buildOverview, buildTeam and buildItem.

import {
  OPEN_STATUSES,
  PAGE as LIST_LIMIT,
  PAGE_MAX as LIST_MAX,
  UNASSIGNED_TEAM as UNASSIGNED
} from '../protocol.ts'

const OPEN = OPEN_STATUSES
const KNOWN: readonly string[] = [...OPEN, 'done', 'canceled']
/** What comes first among a team's items. */
const RANK: Record<TdItemStatus, number> = {
  needs_you: 0,
  working: 1,
  waiting: 2,
  planned: 3,
  done: 4,
  canceled: 5
}

/** Text is clipped so one long report cannot crowd the rest out of a panel: Orca refuses a
 *  render past 512 KiB of data, and a page holds up to thirty lines of several texts. */
export const TEXT_LIMIT = 2000
export const LINE_LIMIT = 1000
/** `dashboard.team` holds every open item and at most this many closed ones. */
export const CLOSED_SHOWN = 50
/** `dashboard.item` holds at most this many events, the newest. */
export const EVENTS_SHOWN = 60

export type Json = { [key: string]: unknown }

export type Names = {
  /** Bot id -> name. */
  bots: Map<string, string>
  /** Bot name -> id, for a mail addressed `bot:<name>`. */
  botsByName: Map<string, string>
  /** An Orca session id -> the bot that owns it: mail is addressed by session. */
  sessions: Map<string, string>
  /** An orchestration dispatch id -> the bot that ran it. */
  dispatches: Map<string, string>
}

export type RawGroup = {
  id: string
  /** Where Orca's sidebar lists the group; smaller comes first. */
  order: number | null
  name: string
  createdAt: number | null
  memberIds: string[]
}

export type RawItem = {
  uid: string
  number: number
  ownerBotId: string
  title: string
  description: string | null
  doneMeans: string | null
  status: TdItemStatus
  sourceKind: TdWorkItem['sourceKind']
  source: string
  closeNote: string | null
  createdAt: number
  lastActivityAt: number
  closedAt: number | null
}

export type RawEvent = {
  id: number
  itemUid: string
  kind: string
  actor: Json | null
  data: Json | null
  createdAt: number
}

export type RawMessage = { sequence: number; id: string; groupId: string; record: Json | null }

export type RawMail = {
  id: string
  sequence: number
  type: string
  priority: string
  fromHandle: string
  toHandle: string
  subject: string
  body: string
  payload: Json | null
  read: boolean
  at: number | null
  threadId: string | null
}

export type Link = { kind: string; ref: string }

/** Everything one request reads. */
export type Source = {
  groups: RawGroup[]
  items: RawItem[]
  /** In the order they were made. */
  events: RawEvent[]
  /** Item uid -> its links. */
  links: Map<string, Link[]>
  /** Group id -> how many lines of discussion it has. */
  discussionCounts: Map<string, number>
  /** Group id -> its newest line of discussion. */
  lastMessages: Map<string, RawMessage>
  mail: RawMail[]
  names: Names
  /** What Orca's files held when this was read, before anything was opened. */
  stamp: string
  /** What could not be read; the rest still shows. */
  warnings: string[]
  generatedAt: number
}

// Casting what SQLite and JSON hold.

export function asJson(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Json)
    : null
}

export function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null
}

/** A number as SQLite or JSON held it: a number, or digits as text. Anything else is 0. */
export function numberOf(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : Number.NaN
  return Number.isFinite(n) ? n : 0
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function clip(value: string, limit: number): string {
  return value.length > limit ? value.slice(0, limit) + '…' : value
}

function clipOrNull(value: string | null): string | null {
  return value === null ? null : clip(value, TEXT_LIMIT)
}

// Names.

export function emptyNames(): Names {
  return {
    bots: new Map(),
    botsByName: new Map(),
    sessions: new Map(),
    dispatches: new Map()
  }
}

/** The first name learned for a bot stays: the registry's, before what a message says. */
export function learnBot(names: Names, botId: string | null, name: string | null): void {
  if (!botId || !name || names.bots.has(botId)) return
  names.bots.set(botId, name)
  names.botsByName.set(name, botId)
}

/** A bot no name was found for shows as `bot` and the start of its id, never as a bare id. */
export function botName(names: Names, botId: string | null): string {
  if (!botId) return ''
  return names.bots.get(botId) ?? `bot ${botId.slice(0, 8)}`
}

/** A `{ id, name }` reference to a bot, as Orca writes it beside a message. */
function person(ref: unknown, names: Names): string {
  const who = asJson(ref)
  return text(who?.name) ?? botName(names, text(who?.id))
}

// Statuses.

export function toStatus(value: unknown): TdItemStatus | null {
  return typeof value === 'string' && KNOWN.includes(value) ? (value as TdItemStatus) : null
}

export function isOpen(status: TdItemStatus): boolean {
  return (OPEN as readonly string[]).includes(status)
}

export function emptyCounts(): TdStatusCounts {
  return { planned: 0, working: 0, waiting: 0, needs_you: 0, done: 0, canceled: 0 }
}

function countBy(items: readonly RawItem[]): TdStatusCounts {
  const counts = emptyCounts()
  for (const item of items) counts[item.status] += 1
  return counts
}

function openCountOf(counts: TdStatusCounts): number {
  return counts.planned + counts.working + counts.waiting + counts.needs_you
}

// Who acted.

function actorOf(value: unknown, names: Names): { kind: TdActorKind; actor: string } {
  const actor = asJson(value)
  if (!actor) return { kind: 'other', actor: '' }
  if (actor.kind === 'owner') return { kind: 'owner', actor: '' }
  if (actor.kind === 'bot') return { kind: 'bot', actor: botName(names, text(actor.botId)) }
  return { kind: 'other', actor: text(actor.name) ?? text(actor.kind) ?? '' }
}

// Work item events.

/** The questions an event puts to the owner, each with the answers it offers. */
function questions(ask: unknown): TdQuestion[] | null {
  const asked: TdQuestion[] = []
  for (const raw of list(asJson(ask)?.questions)) {
    const question = asJson(raw)
    const prompt = text(question?.prompt)
    if (!prompt) continue
    const options = list(question?.options)
      .map((option) => text(asJson(option)?.label))
      .filter((label): label is string => label !== null)
      .map((label) => clip(label, 200))
    const pick =
      typeof question?.recommended === 'number' ? (options[question.recommended] ?? null) : null
    asked.push({ prompt: clip(prompt, LINE_LIMIT), options, recommended: pick })
  }
  return asked.length > 0 ? asked : null
}

function statusName(value: unknown): string {
  return typeof value === 'string' && value !== '' ? value : '?'
}

export function mapEvent(event: RawEvent, names: Names): TdItemEvent {
  const data = event.data ?? {}
  const { kind, actor } = actorOf(event.actor, names)
  let summary = event.kind
  let detail: string | null = null
  let change: TdItemEvent['change'] = null
  switch (event.kind) {
    case 'made':
      summary = 'made'
      break
    case 'commented':
      summary = 'comment'
      detail = clipOrNull(text(data.text))
      break
    case 'status':
      summary = `${statusName(data.from)} → ${statusName(data.to)}`
      detail = clipOrNull(text(data.note))
      change = { from: toStatus(data.from), to: toStatus(data.to) }
      break
    case 'edited': {
      const fields = asJson(data.fields)
      const edited = fields ? Object.keys(fields) : []
      summary = edited.length > 0 ? `edited ${edited.join(', ')}` : 'edited'
      detail = edited
        .map((field) => {
          const beforeAfter = asJson(fields?.[field])
          const from = clip(text(beforeAfter?.from) ?? '', 300)
          const to = clip(text(beforeAfter?.to) ?? '', 300)
          return `${field}: ${from} → ${to}`
        })
        .join('\n')
      break
    }
    default:
      detail = clipOrNull(text(data.text) ?? text(data.note))
  }
  return {
    id: event.id,
    kind: event.kind,
    actorKind: kind,
    actor,
    at: event.createdAt,
    summary,
    detail,
    change,
    forOwner: list(data.actsFor).some((who) => asJson(who)?.kind === 'owner'),
    ask: questions(data.ask)
  }
}

/** What a bot reported on an item: its note on a status change, or a comment. The owner's own
 *  words are not a report; the item's history still shows them. */
function reportOf(event: RawEvent, names: Names): TdWord | null {
  const data = event.data ?? {}
  const said =
    event.kind === 'commented'
      ? text(data.text)
      : event.kind === 'status'
        ? text(data.note)
        : null
  if (!said) return null
  const { kind, actor } = actorOf(event.actor, names)
  if (kind !== 'bot') return null
  return { actorKind: kind, actor, text: clip(said, TEXT_LIMIT), at: event.createdAt }
}

/** Open items first, and inside each group the latest activity first. */
export function sortItems<T extends { status: TdItemStatus; lastActivityAt: number }>(items: T[]): T[] {
  return items.sort((a, b) => RANK[a.status] - RANK[b.status] || b.lastActivityAt - a.lastActivityAt)
}

function mapItem(raw: RawItem, names: Names, report: TdWord | null, links: Link[]): TdWorkItem {
  return {
    uid: raw.uid,
    number: raw.number,
    title: clip(raw.title, LINE_LIMIT),
    description: clipOrNull(raw.description),
    doneMeans: clipOrNull(raw.doneMeans),
    status: raw.status,
    ownerBotId: raw.ownerBotId,
    ownerName: botName(names, raw.ownerBotId),
    sourceKind: raw.sourceKind,
    source: raw.source,
    closeNote: clipOrNull(raw.closeNote),
    createdAt: raw.createdAt,
    lastActivityAt: raw.lastActivityAt,
    closedAt: raw.closedAt,
    links,
    report
  }
}

// Group discussion.

function replyText(turn: Json): string | null {
  const reply = text(turn.reply)
  if (reply && reply !== 'NO_REPLY') return clip(reply, LINE_LIMIT)
  // A bot another bot asked answers to the asker: in the group its turn says so and holds the answer.
  const answer = text(turn.answer)
  return answer ? clip(answer, LINE_LIMIT) : null
}

/** `names` grows by what a message says of its bots, so a bot missing from the registry is named. */
export function mapMessage(message: RawMessage, names: Names): TdDiscussionMessage {
  const record = message.record ?? {}
  const author = asJson(record.author)
  const authorKind: TdDiscussionMessage['authorKind'] =
    author?.kind === 'owner' ? 'owner' : author?.kind === 'bot' ? 'bot' : 'system'
  learnBot(names, text(author?.id), text(author?.name))
  const requester = asJson(record.requester)
  const answeredBy = asJson(record.answeredBy)
  const replies: TdReply[] = []
  for (const raw of list(record.turns)) {
    const turn = asJson(raw)
    if (!turn) continue
    const botId = text(turn.botId)
    learnBot(names, botId, text(turn.botName))
    const sessionId = text(turn.sessionId)
    if (botId && sessionId && !names.sessions.has(sessionId)) names.sessions.set(sessionId, botId)
    const failure = text(turn.error) ?? text(asJson(turn.failure)?.code)
    replies.push({
      botId: botId ?? '',
      botName: botName(names, botId),
      text: replyText(turn),
      error: failure ? `failed: ${failure}` : null,
      handedOffTo: list(turn.handedOff)
        .map((id) => botName(names, text(id)))
        .filter((name) => name !== '')
    })
  }
  return {
    id: message.id,
    sequence: message.sequence,
    authorKind,
    author: authorKind === 'bot' ? person(author, names) : '',
    text: clip(text(record.text) ?? '', LINE_LIMIT),
    at: numberOf(record.createdAt),
    automation: text(asJson(asJson(record.automationRun)?.automation)?.name),
    request: requester
      ? { from: person(requester, names), answeredBy: answeredBy ? person(answeredBy, names) : null }
      : null,
    replies
  }
}

/** The newest line of a group's discussion as one sentence, to show beside its counts: what the
 *  author wrote, or for a bot the reply it gave. */
function messageWord(message: RawMessage, names: Names): TdWord {
  const mapped = mapMessage(message, names)
  const said = mapped.authorKind === 'bot'
    ? (mapped.replies.find((reply) => reply.text)?.text ?? mapped.text)
    : mapped.text
  return {
    actorKind: mapped.authorKind === 'owner' ? 'owner' : mapped.authorKind === 'bot' ? 'bot' : 'other',
    actor: mapped.author,
    text: said,
    at: mapped.at
  }
}

// Mail.

const SESSION = 'orca_session_id:'

function resolveHandle(handle: string, names: Names): { who: string; kind: TdMailKind; botId: string | null } {
  if (handle.startsWith(SESSION)) {
    const session = handle.slice(SESSION.length)
    const botId = names.sessions.get(session) ?? null
    return { who: botId ? botName(names, botId) : session, kind: botId ? 'bot' : 'session', botId }
  }
  if (handle.startsWith('bot:')) {
    const name = handle.slice(4)
    return { who: name, kind: 'bot', botId: names.botsByName.get(name) ?? null }
  }
  const dispatch = handle.replace(/^dispatch:/, '').replace(/^structworker_/, '')
  if (dispatch !== handle) {
    const botId = names.dispatches.get(dispatch) ?? null
    return { who: botId ? botName(names, botId) : handle, kind: botId ? 'bot' : 'worker', botId }
  }
  if (handle === 'orca:items') return { who: handle, kind: 'items', botId: null }
  if (handle.startsWith('run:')) return { who: handle.slice(4), kind: 'run', botId: null }
  return { who: handle, kind: 'other', botId: null }
}

export function mapMail(raw: RawMail, names: Names): TdMail {
  const from = resolveHandle(raw.fromHandle, names)
  const to = resolveHandle(raw.toHandle, names)
  return {
    id: raw.id,
    sequence: raw.sequence,
    type: raw.type,
    priority: raw.priority,
    from: from.who,
    fromKind: from.kind,
    to: to.who,
    toKind: to.kind,
    subject: clip(raw.subject, LINE_LIMIT),
    body: clip(raw.body, TEXT_LIMIT),
    at: raw.at ?? 0,
    threadId: raw.threadId,
    read: raw.read
  }
}

/** The bots a mail is from, to or about, so a team can claim it. */
function mailBots(raw: RawMail, names: Names): string[] {
  const bots = new Set<string>()
  for (const handle of [raw.fromHandle, raw.toHandle]) {
    const botId = resolveHandle(handle, names).botId
    if (botId) bots.add(botId)
  }
  const owner = text(asJson(asJson(raw.payload)?.itemOwner)?.botId)
  if (owner) bots.add(owner)
  return [...bots]
}

function touches(raw: RawMail, names: Names, members: ReadonlySet<string>): boolean {
  return mailBots(raw, names).some((botId) => members.has(botId))
}

// Building the panel's answers.

/** Every group each bot belongs to: a shared bot's work counts in each of them. */
function groupsByBot(source: Source): Map<string, RawGroup[]> {
  const byBot = new Map<string, RawGroup[]>()
  for (const group of source.groups) {
    for (const botId of group.memberIds) {
      const groups = byBot.get(botId) ?? []
      if (!groups.includes(group)) groups.push(group)
      byBot.set(botId, groups)
    }
  }
  return byBot
}

/** Every group each item's owner belongs to. */
function groupsByItem(source: Source, byBot: Map<string, RawGroup[]>): Map<string, RawGroup[]> {
  return new Map(source.items.map((item) => [item.uid, byBot.get(item.ownerBotId) ?? []]))
}

/** The latest report on each team's items, keyed by team id (`UNASSIGNED` for items without one). */
function reportsByTeam(source: Source, groupsOf: Map<string, RawGroup[]>): Map<string, TdWord> {
  const reports = new Map<string, TdWord>()
  // Events come in the order they were made, so the last one written is the latest.
  for (const event of source.events) {
    const word = reportOf(event, source.names)
    if (!word) continue
    const groups = groupsOf.get(event.itemUid) ?? []
    if (groups.length === 0) reports.set(UNASSIGNED, word)
    for (const group of groups) reports.set(group.id, word)
  }
  return reports
}

function latest(...times: (number | null | undefined)[]): number | null {
  const seen = times.filter((time): time is number => typeof time === 'number' && time > 0)
  return seen.length > 0 ? Math.max(...seen) : null
}

/** Every item that needs the owner's answer, with the question still waiting on it, newest first.
 *  The last event on an item that asks is the one waiting: an answered question is followed by
 *  the owner's comment, and a new one by a newer event. */
function decisionsOf(source: Source, byBot: Map<string, RawGroup[]>): TdDecision[] {
  const asks = new Map<string, { questions: TdQuestion[]; askedAt: number }>()
  for (const event of source.events) {
    const asked = questions(event.data?.ask)
    if (asked) asks.set(event.itemUid, { questions: asked, askedAt: event.createdAt })
  }
  return source.items
    .filter((item) => item.status === 'needs_you')
    .map((item) => {
      // The first group the sidebar lists its owner under; a shared bot's item is listed once.
      const team = byBot.get(item.ownerBotId)?.[0]
      const ask = asks.get(item.uid)
      return {
        teamId: team?.id ?? UNASSIGNED,
        teamName: team?.name ?? '',
        uid: item.uid,
        number: item.number,
        title: clip(item.title, LINE_LIMIT),
        ownerName: botName(source.names, item.ownerBotId),
        questions: ask?.questions ?? [],
        askedAt: ask?.askedAt ?? null,
        lastActivityAt: item.lastActivityAt
      }
    })
    .sort((a, b) => b.lastActivityAt - a.lastActivityAt)
}

export function buildOverview(source: Source): TdOverview {
  const byBot = groupsByBot(source)
  const groupsOf = groupsByItem(source, byBot)
  const itemsOf = new Map<string, RawItem[]>()
  const loose: RawItem[] = []
  for (const item of source.items) {
    const groups = groupsOf.get(item.uid) ?? []
    if (groups.length === 0) loose.push(item)
    for (const group of groups) {
      const items = itemsOf.get(group.id) ?? []
      items.push(item)
      itemsOf.set(group.id, items)
    }
  }
  const reports = reportsByTeam(source, groupsOf)
  const teams = source.groups.map((group) => {
    const items = itemsOf.get(group.id) ?? []
    const counts = countBy(items)
    const newest = source.lastMessages.get(group.id)
    const lastMessage = newest ? messageWord(newest, source.names) : null
    const lastReport = reports.get(group.id) ?? null
    const members = new Set(group.memberIds)
    return {
      id: group.id,
      name: group.name,
      memberCount: group.memberIds.length,
      counts,
      openCount: openCountOf(counts),
      discussionCount: source.discussionCounts.get(group.id) ?? 0,
      mailCount: source.mail.filter((raw) => touches(raw, source.names, members)).length,
      lastActivityAt: latest(
        ...items.map((item) => item.lastActivityAt),
        lastMessage?.at,
        lastReport?.at
      ),
      lastMessage,
      lastReport
    }
  })
  const looseCounts = countBy(loose)
  return {
    teams,
    unassigned: {
      counts: looseCounts,
      openCount: openCountOf(looseCounts),
      total: loose.length,
      lastReport: reports.get(UNASSIGNED) ?? null
    },
    decisions: decisionsOf(source, byBot),
    generatedAt: source.generatedAt,
    stamp: source.stamp,
    warnings: source.warnings
  }
}

export function buildTeam(
  source: Source,
  teamId: string,
  messages: readonly RawMessage[],
  limits: { discussion: number; mail: number }
): TdTeamDetail | null {
  const unassigned = teamId === UNASSIGNED
  const group = unassigned ? null : source.groups.find((candidate) => candidate.id === teamId)
  if (!unassigned && !group) return null
  const byBot = groupsByBot(source)
  const groupsOf = groupsByItem(source, byBot)
  const items = source.items.filter((item) =>
    unassigned
      ? (groupsOf.get(item.uid) ?? []).length === 0
      : (group?.memberIds.includes(item.ownerBotId) ?? false)
  )
  const memberIds = unassigned
    ? [...new Set(items.map((item) => item.ownerBotId))]
    : (group?.memberIds ?? [])
  const members = new Set(memberIds)

  // The latest report on each item, to show beside it.
  const reportOfItem = new Map<string, TdWord>()
  for (const event of source.events) {
    const word = reportOf(event, source.names)
    if (word) reportOfItem.set(event.itemUid, word)
  }
  const sorted = sortItems(
    items.map((item) =>
      mapItem(item, source.names, reportOfItem.get(item.uid) ?? null, source.links.get(item.uid) ?? [])
    )
  )
  const open = sorted.filter((item) => isOpen(item.status))
  const closed = sorted.filter((item) => !isOpen(item.status))

  const mail = source.mail
    .filter((raw) => touches(raw, source.names, members))
    .sort((a, b) => b.sequence - a.sequence)
  const discussion = [...messages].sort((a, b) => b.sequence - a.sequence)

  return {
    team: { id: teamId, name: group?.name ?? '', createdAt: group?.createdAt ?? null },
    members: memberIds.map((botId) => ({
      botId,
      name: botName(source.names, botId),
      shared: (byBot.get(botId)?.length ?? 0) > 1
    })),
    items: [...open, ...closed.slice(0, CLOSED_SHOWN)],
    closedTotal: closed.length,
    discussion: discussion.slice(0, limits.discussion).map((message) => mapMessage(message, source.names)),
    discussionTotal: unassigned ? 0 : (source.discussionCounts.get(teamId) ?? discussion.length),
    mail: mail.slice(0, limits.mail).map((raw) => mapMail(raw, source.names)),
    mailTotal: mail.length,
    generatedAt: source.generatedAt,
    stamp: source.stamp,
    warnings: source.warnings
  }
}

export function buildItem(source: Source, uid: string): TdWorkItem | null {
  const raw = source.items.find((item) => item.uid === uid)
  if (!raw) return null
  const own = source.events.filter((event) => event.itemUid === uid)
  let report: TdWord | null = null
  for (const event of own) report = reportOf(event, source.names) ?? report
  return {
    ...mapItem(raw, source.names, report, source.links.get(uid) ?? []),
    events: own
      .sort((a, b) => b.id - a.id)
      .slice(0, EVENTS_SHOWN)
      .map((event) => mapEvent(event, source.names)),
    eventsTotal: own.length
  }
}
