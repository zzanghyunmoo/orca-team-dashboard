// Where Orca keeps what this plugin reads.

import { homedir } from 'node:os'
import { join } from 'node:path'

/** The app-data folder holds the databases; the `.orca` folder in the home directory, the bots. */
export type DataPaths = { appData: string; orcaHome: string }

/** Bot groups, their discussion and orchestration mail. */
export const ORCHESTRATION_DB = 'orchestration.db'
/** Work items and the report on each. */
export const ITEMS_DB = 'bot-items.sqlite'
/** Which bot ran which orchestration dispatch. */
export const WORK_DB = 'bot-work.sqlite'

/**
 * `ORCA_DATA_DIR` and `ORCA_HOME_DIR` name other folders, for a portable Orca or a test.
 * Only the Windows folders were checked against a running Orca; macOS and Linux follow the
 * platforms' conventions.
 */
export function resolvePaths(
  env: Record<string, string | undefined> = process.env,
  platform: string = process.platform,
  home: string = homedir()
): DataPaths {
  const appData =
    env.ORCA_DATA_DIR ??
    (platform === 'win32'
      ? join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'orca')
      : platform === 'darwin'
        ? join(home, 'Library', 'Application Support', 'orca')
        : join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'orca'))
  return { appData, orcaHome: env.ORCA_HOME_DIR ?? join(home, '.orca') }
}
