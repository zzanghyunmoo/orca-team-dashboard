// A small Orca for tests: the same tables, in a temporary folder, with nothing real in them.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import type { DataPaths } from '../data/paths.ts'

export type FakeFile = 'orchestration.db' | 'bot-items.sqlite' | 'bot-work.sqlite'

const SCHEMA: Record<FakeFile, string> = {
  'orchestration.db': `
    create table bot_groups (id text primary key, record text not null);
    create table bot_group_sidebar (group_id text primary key, sidebar_order integer, latest text);
    create table bot_group_messages (
      sequence integer primary key, id text not null, group_id text not null, record text not null
    );
    create table bot_requests (
      message_id text primary key, from_bot_id text, to_bot_id text, record text not null
    );
    create table messages (
      id text primary key, run_id text, from_handle text, to_handle text, subject text, body text,
      type text, priority text, thread_id text, payload text, read integer, sequence integer,
      created_at text
    );
  `,
  'bot-items.sqlite': `
    create table items (
      uid text primary key, number integer, owner_bot_id text, chat_id text, source text,
      title text, description text, done_means text, status text, close_note text,
      created_at integer, last_activity_at integer, closed_at integer
    );
    create table item_events (
      id integer primary key, item_uid text, kind text, actor text, data text, created_at integer
    );
    create table item_links (item_uid text, kind text, ref text);
  `,
  'bot-work.sqlite': 'create table bot_work (bot_id text, dispatch_id text);'
}

export type FakeOrca = {
  paths: DataPaths
  /** Adds a bot to the registry Orca keeps under `<orca home>/bots/<name>/bot.json`. */
  bot(id: string, name: string): void
  /** Creates the file if it is not there yet, then adds each table's rows. */
  write(file: FakeFile, tables: Record<string, Record<string, unknown>[]>): void
  /** Runs SQL on a file that is already there, to break it the way a new Orca version might. */
  exec(file: FakeFile, sql: string): void
  remove(): void
}

/** A folder to `remove()` when the test ends. `TEAM_DASHBOARD_TEST_TMP` names where it is made. */
export function makeOrca(root: string = process.env.TEAM_DASHBOARD_TEST_TMP ?? tmpdir()): FakeOrca {
  const folder = mkdtempSync(join(root, 'team-dashboard-'))
  const paths: DataPaths = { appData: join(folder, 'app-data'), orcaHome: join(folder, 'orca-home') }
  mkdirSync(paths.appData)
  mkdirSync(paths.orcaHome)
  const open = (file: FakeFile): DatabaseSync => new DatabaseSync(join(paths.appData, file))
  return {
    paths,
    bot(id, name) {
      const home = join(paths.orcaHome, 'bots', `bot-${id.replace(/[^a-z0-9-]/gi, '-')}`)
      mkdirSync(home, { recursive: true })
      writeFileSync(join(home, 'bot.json'), JSON.stringify({ id, name, agent: 'opencode' }), 'utf8')
    },
    write(file, tables) {
      const db = open(file)
      try {
        db.exec(SCHEMA[file])
        for (const [table, rows] of Object.entries(tables)) {
          for (const row of rows) {
            const columns = Object.keys(row)
            db.prepare(
              `insert into ${table} (${columns.join(', ')}) values (${columns.map(() => '?').join(', ')})`
            ).run(...columns.map((column) => row[column]))
          }
        }
      } finally {
        db.close()
      }
    },
    exec(file, sql) {
      const db = open(file)
      try {
        db.exec(sql)
      } finally {
        db.close()
      }
    },
    remove() {
      rmSync(folder, { recursive: true, force: true })
    }
  }
}

export const json = (value: unknown): string => JSON.stringify(value)
