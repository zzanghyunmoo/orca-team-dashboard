// `orca plugin check` renders the panel once per scenario, each with the worker on a fresh host.
// `teams` answers with what the real readers make of the sample (src/testing/sample.ts), so check
// shows the shapes the worker really sends; none of it is anyone's real data.
import { defineCheck, hostError } from 'orca/testing'
import { readOverview } from './data/read'
import { makeOrca } from './testing/fixtures'
import { seedSample } from './testing/sample'

const orca = makeOrca()
seedSample(orca)
const overview = readOverview(orca.paths)
orca.remove()

const NO_COUNTS = { planned: 0, working: 0, waiting: 0, needs_you: 0, done: 0, canceled: 0 }

export default defineCheck({
  empty: {
    requests: {
      'dashboard.overview': {
        teams: [],
        unassigned: { counts: NO_COUNTS, openCount: 0, total: 0, lastReport: null },
        decisions: [],
        generatedAt: Date.now(),
        stamp: 'empty',
        warnings: []
      }
    }
  },
  teams: { requests: { 'dashboard.overview': overview } },
  warned: {
    requests: {
      'dashboard.overview': { ...overview, warnings: ['mail: no such table: messages'] }
    }
  },
  failed: {
    results: {
      'plugin.request': () => {
        throw hostError('unavailable', 'The worker is not running.')
      }
    }
  },
  dark: { requests: { 'dashboard.overview': overview }, theme: 'dark' }
})
