// Every bot on this computer, by id. Orca keeps one folder per bot under
// `<orca home>/bots/<name>/`, and each holds a `bot.json` with the bot's id and name: the one
// place all of them are named, before any of them has spoken.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Json } from './model.ts'

/** Bot id -> name. A home folder without bots, or one this cannot read, names none. */
export function readBotRegistry(orcaHome: string): Map<string, string> {
  const names = new Map<string, string>()
  const root = join(orcaHome, 'bots')
  let folders: string[]
  try {
    folders = readdirSync(root)
  } catch {
    return names
  }
  for (const folder of folders) {
    try {
      const doc = JSON.parse(readFileSync(join(root, folder, 'bot.json'), 'utf8')) as Json
      if (typeof doc?.id === 'string' && typeof doc.name === 'string') {
        names.set(doc.id, doc.name)
      }
    } catch {
      // A folder without a readable bot.json is not a bot.
    }
  }
  return names
}
