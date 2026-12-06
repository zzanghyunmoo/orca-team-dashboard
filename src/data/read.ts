// What the worker reads: Orca's own databases, opened read-only and shaped by model.ts.
//
// Orca has no public API for bot groups, work items or their reports, so this reads the files
// it keeps in its app-data folder. They are Orca's internals: when a new version stores them
// differently, the source that fails is named in `warnings` and the rest still shows.

import { statSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

import {
  asJson,
  buildItem,
  buildOverview,
  buildTeam,
  clip,
  emptyNames,
  learnBot,
  numberOf,
  text,
  toStatus,
  type Json,
  type Names,
  type RawEvent,
  type RawGroup,
  type RawItem,
  type RawMail,
  type RawMessage,
  type Source
} from './model.ts'
import { readBotRegistry } from './names.ts'
import { ITEMS_DB, ORCHESTRATION_DB, type DataPaths, WORK_DB } from './paths.ts'
import { PAGE, PAGE_MAX, UNASSIGNED_TEAM } from '../protocol.ts'
import { all, close, describe, openReadOnly, type Row } from './sqlite.ts'

export type TeamInput = {
  teamId?: unknown
  discussionLimit?: unknown
  mailLimit?: unknown
} | null

/** What Orca's files hold right now, without opening them. */
export function readStamp(paths: DataPaths): { stamp: string } {
  return { stamp: stampOf(paths) }
}

/** Every bot group with its counts and latest activity. */
export function readOverview(paths: DataPaths): TdOverview {
  return buildOverview(load(paths, null, 0, stampOf(paths)).source)
}

/** One group's members, work items, discussion and mail. */
export function readTeam(paths: DataPaths, input: TeamInput): TdTeamDetail {
  const teamId = typeof input?.teamId === 'string' ? input.teamId : ''
  if (!teamId) throw refused('teamId is required')
  const discussion = limitOf(input?.discussionLimit)
  const loaded = load(paths, teamId === UNASSIGNED_TEAM ? null : teamId, discussion, stampOf(paths))
  const team = buildTeam(loaded.source, teamId, loaded.messages, {
    discussion,
    mail: limitOf(input?.mailLimit)
  })
  if (!team) throw refused(`No bot group has the id "${teamId}".`)
  return team
}

/** One work item with its history, or null when no item has that uid. */
export function readItem(
  paths: DataPaths,
  input: { uid?: unknown } | null
): { item: TdWorkItem | null; stamp: string } {
  const uid = typeof input?.uid === 'string' ? input.uid : ''
  if (!uid) throw refused('uid is required')
  const source = load(paths, null, 0, stampOf(paths)).source
  return { item: buildItem(source, uid), stamp: source.stamp }
}

/**
 * What Orca's files hold, as one short string: each database's size and modification time, and
 * its write-ahead log's. Reading them changes none of these, so the panel never takes its own
 * read for a change.
 */
function stampOf(paths: DataPaths): string {
  const files = [ORCHESTRATION_DB, `${ORCHESTRATION_DB}-wal`, ITEMS_DB, `${ITEMS_DB}-wal`]
  return files
    .map((file) => {
      try {
        const stats = statSync(join(paths.appData, file))
        return `${file}:${stats.size}:${Math.floor(stats.mtimeMs)}`
      } catch {
        return `${file}:-`
      }
    })
    .join('|')
}

/** A thrown error with a host error code reaches the panel with it; any other is `action_failed`. */
function refused(message: string): Error & { code: string } {
  return Object.assign(new Error(message), { code: 'invalid_params' })
}

function limitOf(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(PAGE_MAX, Math.max(1, Math.round(value)))
    : PAGE
}

type Loaded = { source: Source; messages: RawMessage[] }

/** Reads everything one request needs. Each source that fails adds a warning. `stamp` is what
 *  the files held just before, so a write that lands during the read still reads as a change. */
function load(
  paths: DataPaths,
  groupId: string | null,
  discussionLimit: number,
  stamp: string
): Loaded {
  const warnings: string[] = []
  const orchestration = openReadOnly(join(paths.appData, ORCHESTRATION_DB), ORCHESTRATION_DB)
  const items = openReadOnly(join(paths.appData, ITEMS_DB), ITEMS_DB)
  // Optional: without it, a worker's mail shows under its handle instead of its bot's name.
  const work = openReadOnly(join(paths.appData, WORK_DB), WORK_DB)
  try {
    for (const problem of [orchestration.problem, items.problem]) {
      if (problem) warnings.push(problem)
    }

    // The registry names a bot first; what Orca wrote elsewhere only fills a gap.
    const names = emptyNames()
    for (const [botId, name] of readBotRegistry(paths.orcaHome)) learnBot(names, botId, name)
    const groups = attempt(warnings, 'bot groups', () => readGroups(orchestration.db), [])
    attempt(warnings, 'bot requests', () => readRequests(orchestration.db, names), 0)
    attempt(warnings, 'bot work', () => readDispatches(work.db, names), 0)
    const discussion = attempt(
      warnings,
      'group discussion',
      () => readDiscussion(orchestration.db, names, groupId, discussionLimit),
      { counts: new Map<string, number>(), last: new Map<string, RawMessage>(), messages: [] }
    )
    const read = attempt(warnings, 'work items', () => readItems(items.db, names), {
      items: [],
      unknown: []
    })
    warnings.push(...read.unknown)
    const events = attempt(
      warnings,
      'work item events',
      () => readEvents(items.db),
      [] as RawEvent[]
    )
    const links = attempt(
      warnings,
      'work item links',
      () => readLinks(items.db),
      new Map<string, { kind: string; ref: string }[]>()
    )
    const mail = attempt(
      warnings,
      'mail',
      () => readMail(orchestration.db),
      [] as RawMail[]
    )
    return {
      source: {
        groups,
        items: read.items,
        events,
        links,
        discussionCounts: discussion.counts,
        lastMessages: discussion.last,
        mail,
        names,
        stamp,
        warnings,
        generatedAt: Date.now()
      },
      messages: discussion.messages
    }
  } finally {
    close(orchestration)
    close(items)
    close(work)
  }
}

function attempt<T>(warnings: string[], label: string, read: () => T, fallback: T): T {
  try {
    return read()
  } catch (error) {
    warnings.push(`${label}: ${describe(error)}`)
    return fallback
  }
}

// Column casting.

function column(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '')
}

/** A JSON column, as text or as a blob; null when it is missing or not JSON. */
function parse(value: unknown): Json | null {
  try {
    if (typeof value === 'string') return asJson(JSON.parse(value))
    if (value instanceof Uint8Array) return asJson(JSON.parse(new TextDecoder().decode(value)))
    return asJson(value)
  } catch {
    return null
  }
}

function botIds(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return [
    ...new Set(
      value
        .map((member) => text(asJson(member)?.botId))
        .filter((botId): botId is string => botId !== null)
    )
  ]
}

// Orca's tables.

/** `bot_groups`, in the order the sidebar lists them. */
function readGroups(db: DatabaseSync | null): RawGroup[] {
  if (!db) return []
  const groups = all(
    db,
    'select g.id as id, g.record as record, s.sidebar_order as sidebar_order' +
      ' from bot_groups g left join bot_group_sidebar s on s.group_id = g.id'
  ).map((row): RawGroup => {
    const record = parse(row.record) ?? {}
    return {
      id: column(row.id),
      order: typeof row.sidebar_order === 'number' ? row.sidebar_order : null,
      name: text(record.name) ?? column(row.id),
      createdAt: typeof record.createdAt === 'number' ? record.createdAt : null,
      memberIds: botIds(record.members)
    }
  })
  const rank = (order: number | null): number => (order === null ? Number.MAX_SAFE_INTEGER : order)
  return groups.sort(
    (a, b) =>
      rank(a.order) - rank(b.order) ||
      (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
      a.id.localeCompare(b.id)
  )
}

/** `bot_requests`: names bots by id, and the sessions a group's bots spoke from. */
function readRequests(db: DatabaseSync | null, names: Names): number {
  if (!db) return 0
  const rows = all(db, 'select record from bot_requests')
  for (const row of rows) {
    const record = parse(row.record)
    if (!record) continue
    const from = text(record.fromBotId)
    const to = text(record.toBotId)
    learnBot(names, from, text(record.fromBotName))
    learnBot(names, to, text(record.toBotName))
    const group = asJson(record.group)
    const source = text(group?.sourceSessionId)
    const target = text(group?.targetSessionId)
    if (source && from && !names.sessions.has(source)) names.sessions.set(source, from)
    if (target && to && !names.sessions.has(target)) names.sessions.set(target, to)
  }
  return rows.length
}

/** `bot_work`: which bot ran which dispatch. */
function readDispatches(db: DatabaseSync | null, names: Names): number {
  if (!db) return 0
  const rows = all(db, 'select bot_id, dispatch_id from bot_work')
  for (const row of rows) {
    const botId = column(row.bot_id)
    if (botId) names.dispatches.set(column(row.dispatch_id), botId)
  }
  return rows.length
}

type Discussion = {
  counts: Map<string, number>
  last: Map<string, RawMessage>
  messages: RawMessage[]
}

/**
 * `bot_group_messages`: always how many lines each group has and its newest one; for one group,
 * its newest `limit` lines.
 */
function readDiscussion(
  db: DatabaseSync | null,
  names: Names,
  groupId: string | null,
  limit: number
): Discussion {
  const discussion: Discussion = { counts: new Map(), last: new Map(), messages: [] }
  if (!db) return discussion
  const newest = new Map<number, string>()
  for (const row of all(
    db,
    'select group_id, count(*) as n, max(sequence) as last from bot_group_messages group by group_id'
  )) {
    const id = column(row.group_id)
    discussion.counts.set(id, numberOf(row.n))
    newest.set(numberOf(row.last), id)
  }
  if (newest.size > 0) {
    const marks = [...newest.keys()].map(() => '?').join(', ')
    for (const row of all(
      db,
      `select sequence, id, group_id, record from bot_group_messages where sequence in (${marks})`,
      ...newest.keys()
    )) {
      const message = messageOf(row, names)
      if (newest.get(message.sequence) === message.groupId) {
        discussion.last.set(message.groupId, message)
      }
    }
  }
  if (groupId) {
    discussion.messages = all(
      db,
      'select sequence, id, group_id, record from bot_group_messages' +
        ' where group_id = ? order by sequence desc limit ?',
      groupId,
      limit
    ).map((row) => messageOf(row, names))
  }
  return discussion
}

function messageOf(row: Row, names: Names): RawMessage {
  const record = parse(row.record)
  if (record) learnMessage(record, names)
  return {
    sequence: numberOf(row.sequence),
    id: column(row.id),
    groupId: column(row.group_id),
    record
  }
}

/** Names and sessions a message states, learned before any mail is tied to a bot. */
function learnMessage(record: Json, names: Names): void {
  const author = asJson(record.author)
  learnBot(names, text(author?.id), text(author?.name))
  if (!Array.isArray(record.turns)) return
  for (const raw of record.turns) {
    const turn = asJson(raw)
    const botId = text(turn?.botId)
    learnBot(names, botId, text(turn?.botName))
    const session = text(turn?.sessionId)
    if (botId && session && !names.sessions.has(session)) names.sessions.set(session, botId)
  }
}

/** `items`. A status this plugin does not know shows as planned and says so in a warning. The
 *  chat an item was made in is its owner's session, the address mail to the owner arrives at. */
function readItems(db: DatabaseSync | null, names: Names): { items: RawItem[]; unknown: string[] } {
  if (!db) return { items: [], unknown: [] }
  const unknown: string[] = []
  const items = all(
    db,
    'select uid, number, owner_bot_id, chat_id, source, title, description, done_means, status, close_note,' +
      ' created_at, last_activity_at, closed_at from items'
  ).map((row): RawItem => {
    const raw = text(row.status)
    const status = toStatus(raw)
    if (!status) {
      unknown.push(
        `Work item #${numberOf(row.number)} has a status this plugin does not know ` +
          `(${JSON.stringify(clip(raw ?? '', 40))}); it is shown as planned.`
      )
    }
    const source = parse(row.source)
    const kind = text(source?.kind)
    const ownerBotId = column(row.owner_bot_id)
    const chat = text(row.chat_id)
    if (ownerBotId && chat && !names.sessions.has(chat)) names.sessions.set(chat, ownerBotId)
    return {
      uid: column(row.uid),
      number: numberOf(row.number),
      ownerBotId,
      title: text(row.title) ?? '',
      description: text(row.description),
      doneMeans: text(row.done_means),
      status: status ?? 'planned',
      sourceKind:
        kind === 'home' || kind === 'chat' || kind === 'automation' ? kind : 'other',
      source: text(source?.title) ?? (kind ?? ''),
      closeNote: text(row.close_note),
      createdAt: numberOf(row.created_at),
      lastActivityAt: numberOf(row.last_activity_at),
      closedAt: typeof row.closed_at === 'number' ? row.closed_at : null
    }
  })
  return { items, unknown }
}

/** `item_events`, oldest first. */
function readEvents(db: DatabaseSync | null): RawEvent[] {
  if (!db) return []
  return all(
    db,
    'select id, item_uid, kind, actor, data, created_at from item_events order by id'
  ).map((row): RawEvent => ({
    id: numberOf(row.id),
    itemUid: column(row.item_uid),
    kind: text(row.kind) ?? '',
    actor: parse(row.actor),
    data: parse(row.data),
    createdAt: numberOf(row.created_at)
  }))
}

/** `item_links`, by item. */
function readLinks(db: DatabaseSync | null): Map<string, { kind: string; ref: string }[]> {
  const links = new Map<string, { kind: string; ref: string }[]>()
  if (!db) return links
  for (const row of all(db, 'select item_uid, kind, ref from item_links')) {
    const ref = text(row.ref)
    if (!ref) continue
    const own = links.get(column(row.item_uid)) ?? []
    own.push({ kind: text(row.kind) ?? '', ref })
    links.set(column(row.item_uid), own)
  }
  return links
}

/** Orca writes a mail's time as UTC "YYYY-MM-DD HH:MM:SS"; digits would be milliseconds. */
function mailTime(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value !== 'string' || value === '') return null
  const iso = value.includes('T') ? value : value.replace(' ', 'T')
  const zoned = /[zZ]$|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`
  const at = Date.parse(zoned)
  return Number.isNaN(at) ? null : at
}

/** `messages`: orchestration mail, oldest first. */
function readMail(db: DatabaseSync | null): RawMail[] {
  if (!db) return []
  return all(
    db,
    'select id, sequence, type, priority, from_handle, to_handle, subject, body, payload, read,' +
      ' created_at, thread_id from messages order by sequence'
  ).map(
    (row): RawMail => ({
      id: column(row.id),
      sequence: numberOf(row.sequence),
      type: text(row.type) ?? 'status',
      priority: text(row.priority) ?? '',
      fromHandle: column(row.from_handle),
      toHandle: column(row.to_handle),
      subject: text(row.subject) ?? '',
      body: text(row.body) ?? '',
      payload: parse(row.payload),
      read: numberOf(row.read) !== 0,
      at: mailTime(row.created_at),
      threadId: text(row.thread_id)
    })
  )
}
