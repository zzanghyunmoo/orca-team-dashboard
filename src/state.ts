// What the panel holds, and how it moves between its three views. Every read is a request to
// the plugin's worker, which reads what Orca keeps afresh each time; nothing here is cached
// beyond what is on screen.

import { atom, plugin, read, set, type PanelContext, type ReadonlyAtom } from 'orca'
import { t } from './i18n'
import { PAGE, PAGE_MAX } from './protocol'

/** Seconds between looks for a change in what Orca keeps; `off` stops looking. */
export const AUTO_OFF = 'off'
export const AUTO_CHOICES: readonly string[] = ['10', '30', '60', AUTO_OFF]
export const autoRefresh = atom('auto.refresh', '30', { persist: 'plugin' })

/** How many seconds a choice of `autoRefresh` means; null for off. */
export function secondsOf(choice: string): number | null {
  const seconds = Number(choice)
  return choice !== AUTO_OFF && Number.isFinite(seconds) && seconds > 0 ? seconds : null
}

export const overview = atom<TdOverview | null>(null)
export const overviewError = atom<string | null>(null)
export const overviewBusy = atom(false)

/** The team shown; null while the overview is. */
export const teamId = atom<string | null>(null)
export const team = atom<TdTeamDetail | null>(null)
export const teamError = atom<string | null>(null)
export const teamBusy = atom(false)
/** How many lines of the team's discussion and mail are asked for. */
export const discussionShown = atom(PAGE)
export const mailShown = atom(PAGE)

/** The work item shown, inside its team. */
export const itemUid = atom<string | null>(null)
export const item = atom<ItemDetail | null>(null)
export const itemError = atom<string | null>(null)
export const itemBusy = atom(false)

/** When Orca was last read, or last found unchanged. */
export const checkedAt = atom<number | null>(null)
/** What Orca's files held when they were last read: another stamp means they changed since. */
const knownStamp = atom<string | null>(null)

/** Which section of a team is open, kept from one run of the plugin to the next. */
export const section = atom('team.section', 'work', { persist: 'plugin' })

export type ItemDetail = { item: TdWorkItem; events: TdItemEvent[] }

/** A read that leaves the busy signals alone: nothing spins, and a failure keeps what is on screen. */
type Load = { quiet?: boolean }

let signal: AbortSignal | undefined
let visibility: ReadonlyAtom<boolean> | undefined
/** One count per view: an answer that arrives after that view was left is dropped. */
let overviewTurn = 0
let teamTurn = 0
let itemTurn = 0

/** How often to look at the clock, so a change is noticed soon after its interval allows. */
const TICK_MS = 2000
let lastCheck = 0
let shown = true

/** The context of `setup`, for its signal; it also starts looking for changes. */
export function attach(context: PanelContext): void {
  signal = context.signal
  visibility = context.visible
  lastCheck = 0
  if (typeof setInterval === 'function') {
    const timer = setInterval(() => void tick(), TICK_MS)
    context.subscriptions.push({ dispose: () => clearInterval(timer) })
  }
}

function why(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code
  // What a panel hears when the plugin is not approved or its worker cannot start.
  if (code === 'unavailable' || code === 'unknown_method' || code === 'consent_required') {
    return t.noWorker
  }
  if (code === 'timeout') return t.timeout
  if (error instanceof Error && error.message) return error.message
  return String(error)
}

function busy(): boolean {
  return read(overviewBusy) || read(teamBusy) || read(itemBusy)
}

/** Whether the panel is on screen. A hidden panel looks for nothing, and looks at once when shown. */
function onScreen(): boolean {
  const now = visibility === undefined || read(visibility)
  if (now !== shown) {
    shown = now
    if (now) lastCheck = 0
  }
  return now
}

/** Called as the panel draws, so a panel shown again is read before its interval would say so. */
export function watchScreen(): void {
  onScreen()
}

/** Whether the clock looks on its own. A test that calls `check` itself turns it off, so the
 *  two never interleave. */
export const ownLooks = { on: true }

export async function tick(now = Date.now()): Promise<void> {
  if (!ownLooks.on) return
  const seconds = secondsOf(read(autoRefresh))
  if (seconds !== null && now - lastCheck >= seconds * 1000) await check(now)
}

/** Looks whether what Orca keeps changed since it was last read, and reads the open view again
 *  when it did. Off, hidden or mid-read, it looks at nothing. */
export async function check(now = Date.now()): Promise<void> {
  if (secondsOf(read(autoRefresh)) === null || !onScreen() || busy()) return
  lastCheck = now
  try {
    const { stamp } = await plugin.request('dashboard.stamp', undefined, { signal })
    set(checkedAt, now)
    if (read(knownStamp) !== null && stamp !== read(knownStamp)) await reread()
  } catch {
    // The next look, or a refresh by hand, says whether the worker is gone.
  }
}

/** The next look happens as soon as the clock is looked at again. */
export function checkSoon(): void {
  lastCheck = 0
}

async function reread(): Promise<void> {
  if (read(itemUid) !== null) {
    await loadItem({ quiet: true })
    await loadTeam({ quiet: true })
  } else if (read(teamId) !== null) {
    await loadTeam({ quiet: true })
  } else {
    await loadOverview({ quiet: true })
  }
}

export async function loadOverview(options: Load = {}): Promise<void> {
  const turn = ++overviewTurn
  if (!options.quiet) {
    set(overviewBusy, true)
    set(overviewError, null)
  }
  try {
    const answer = await plugin.request('dashboard.overview', undefined, { signal })
    if (turn !== overviewTurn) return
    set(overview, answer)
    set(knownStamp, answer.stamp)
    set(checkedAt, Date.now())
  } catch (error) {
    if (!options.quiet && turn === overviewTurn) set(overviewError, why(error))
  } finally {
    if (!options.quiet && turn === overviewTurn) set(overviewBusy, false)
  }
}

export async function openTeam(id: string): Promise<void> {
  itemTurn += 1
  set(teamId, id)
  set(team, null)
  set(itemUid, null)
  set(item, null)
  set(discussionShown, PAGE)
  set(mailShown, PAGE)
  await loadTeam()
}

export async function loadTeam(options: Load = {}): Promise<void> {
  const id = read(teamId)
  if (!id) return
  const turn = ++teamTurn
  if (!options.quiet) {
    set(teamBusy, true)
    set(teamError, null)
  }
  try {
    const answer = await plugin.request(
      'dashboard.team',
      { teamId: id, discussionLimit: read(discussionShown), mailLimit: read(mailShown) },
      { signal }
    )
    if (turn !== teamTurn) return
    set(team, answer)
    set(knownStamp, answer.stamp)
    set(checkedAt, Date.now())
  } catch (error) {
    if (!options.quiet && turn === teamTurn) set(teamError, why(error))
  } finally {
    if (!options.quiet && turn === teamTurn) set(teamBusy, false)
  }
}

/** Asks for the next page of a team's discussion or mail, then reads the team again. */
export async function showMore(which: 'discussion' | 'mail'): Promise<void> {
  if (which === 'discussion') {
    set(discussionShown, Math.min(PAGE_MAX, read(discussionShown) + PAGE))
  } else {
    set(mailShown, Math.min(PAGE_MAX, read(mailShown) + PAGE))
  }
  await loadTeam()
}

/** Leaves a team for the overview, which is read again: it may have changed meanwhile. */
export function leaveTeam(): void {
  teamTurn += 1
  itemTurn += 1
  set(teamId, null)
  set(team, null)
  set(teamError, null)
  set(itemUid, null)
  set(item, null)
  set(itemError, null)
  void loadOverview()
}

export async function openItem(uid: string): Promise<void> {
  set(itemUid, uid)
  set(item, null)
  set(itemError, null)
  await loadItem()
}

/** Opens the work item a decision waits on, in its team. */
export async function openDecision(decision: TdDecision): Promise<void> {
  await openTeam(decision.teamId)
  await openItem(decision.uid)
}

export async function loadItem(options: Load = {}): Promise<void> {
  const uid = read(itemUid)
  if (!uid) return
  const turn = ++itemTurn
  if (!options.quiet) {
    set(itemBusy, true)
    set(itemError, null)
  }
  try {
    const answer = await plugin.request('dashboard.item', { uid }, { signal })
    if (turn !== itemTurn) return
    set(item, answer.item ? { item: answer.item, events: answer.item.events ?? [] } : null)
    set(knownStamp, answer.stamp)
    set(checkedAt, Date.now())
  } catch (error) {
    if (!options.quiet && turn === itemTurn) set(itemError, why(error))
  } finally {
    if (!options.quiet && turn === itemTurn) set(itemBusy, false)
  }
}

/** Leaves a work item for its team, which is read again. */
export function leaveItem(): void {
  itemTurn += 1
  set(itemUid, null)
  set(item, null)
  set(itemError, null)
  void loadTeam()
}
