// Opening Orca's databases without changing them.

import { existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

/** A row as SQLite returned it, by column name. */
export type Row = Record<string, unknown>
export type SqlValue = string | number | null

/** A database opened read-only, or why Orca's file could not be read. */
export type Opened = { db: DatabaseSync | null; problem: string | null }

/** Never writes: Orca holds the database open while this runs. */
export function openReadOnly(path: string, file: string): Opened {
  if (!existsSync(path)) {
    return { db: null, problem: `${file} was not found where Orca keeps its data.` }
  }
  try {
    return { db: new DatabaseSync(path, { readOnly: true }), problem: null }
  } catch (error) {
    return { db: null, problem: `${file} could not be opened read-only: ${describe(error)}` }
  }
}

export function all(db: DatabaseSync, sql: string, ...params: SqlValue[]): Row[] {
  return db.prepare(sql).all(...params) as Row[]
}

export function close(opened: Opened): void {
  opened.db?.close()
}

export function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
