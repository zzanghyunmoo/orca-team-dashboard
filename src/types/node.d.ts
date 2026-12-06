// The Node built-ins the worker's data layer uses, declared as narrowly as it calls them: the
// plugin carries no Node typings, and the panel never loads this file.

declare const process: {
  env: Record<string, string | undefined>
  platform: string
}

declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string, options?: { readOnly?: boolean })
    prepare(sql: string): { all(...params: unknown[]): unknown[]; run(...params: unknown[]): void }
    exec(sql: string): void
    close(): void
  }
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function writeFileSync(path: string, data: string, encoding?: 'utf8'): void
  export function readdirSync(path: string): string[]
  export function statSync(path: string): { size: number; mtimeMs: number }
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function mkdtempSync(prefix: string): string
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
}

declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
}

declare module 'node:path' {
  export function join(...parts: string[]): string
}
