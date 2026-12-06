// The plugin's own worker. Orca starts it on the panel's first plugin.request and transpiles
// this file when it loads: no build step. A save restarts it and drops its in-memory state,
// which is nothing: every answer is read fresh from Orca's data, read-only.
import type { OrcaWorkerApi } from 'orca/worker'

import { resolvePaths } from './data/paths.ts'
import { readItem, readOverview, readStamp, readTeam } from './data/read.ts'

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('dashboard.overview', async () => readOverview(resolvePaths()))
  orca.panels.handle('dashboard.team', async (input) => readTeam(resolvePaths(), input))
  orca.panels.handle('dashboard.item', async (input) => readItem(resolvePaths(), input))
  orca.panels.handle('dashboard.stamp', async () => readStamp(resolvePaths()))
}
