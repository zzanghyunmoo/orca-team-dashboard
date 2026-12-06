// Runs src/worker.ts's activate(orca) with the orca object Orca passes, over a mock host, on a
// made-up Orca in a temporary folder.
import { assert, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { UNASSIGNED_TEAM } from './protocol'
import { makeOrca } from './testing/fixtures'
import { seedSample } from './testing/sample'

const refused = (code: string) => (error: unknown): boolean => (error as { code?: string }).code === code

test('answers the panel from what Orca keeps, and refuses what is not there', async () => {
  const orca = makeOrca()
  seedSample(orca)
  const before = {
    data: process.env.ORCA_DATA_DIR,
    home: process.env.ORCA_HOME_DIR
  }
  process.env.ORCA_DATA_DIR = orca.paths.appData
  process.env.ORCA_HOME_DIR = orca.paths.orcaHome
  try {
    const worker = await mountWorker(main)
    const overview = await worker.request('dashboard.overview')
    assert.deepEqual(
      overview.teams.map((team) => team.name),
      ['Team Two', 'Team One', 'Team Quiet']
    )
    assert.equal(overview.unassigned.openCount, 1)

    const team = await worker.request('dashboard.team', { teamId: 'g1' })
    assert.deepEqual(
      team.items.map((item) => item.number),
      [1, 3, 5]
    )
    const loose = await worker.request('dashboard.team', { teamId: UNASSIGNED_TEAM })
    assert.deepEqual(
      loose.items.map((item) => item.number),
      [4]
    )
    const { item } = await worker.request('dashboard.item', { uid: 'i2' })
    assert.equal(item?.report?.text, 'Waiting for Gamma Editor.')
    assert.equal((await worker.request('dashboard.item', { uid: 'nope' })).item, null)
    // What Orca's files hold, without opening them: unchanged by the reads just made.
    assert.equal((await worker.request('dashboard.stamp')).stamp, overview.stamp)

    await assert.rejects(
      () => worker.request('dashboard.team', { teamId: 'nope' }),
      refused('invalid_params')
    )
    await assert.rejects(
      // A panel that sends nothing: the bridge hands the handler null.
      () => worker.request('dashboard.item', null as unknown as { uid: string }),
      refused('invalid_params')
    )
    assert.deepEqual(worker.refusals, [])
    await worker.deactivate()
  } finally {
    if (before.data === undefined) delete process.env.ORCA_DATA_DIR
    else process.env.ORCA_DATA_DIR = before.data
    if (before.home === undefined) delete process.env.ORCA_HOME_DIR
    else process.env.ORCA_HOME_DIR = before.home
    orca.remove()
  }
})
