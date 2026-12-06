import { assert, test } from 'orca/testing'
import { join } from 'node:path'

import { resolvePaths } from './paths.ts'

test('finds Orca on each platform, and wherever ORCA_DATA_DIR names', () => {
  const home = join('/', 'home', 'me')
  assert.equal(
    resolvePaths({ APPDATA: join('/', 'roaming') }, 'win32', home).appData,
    join('/', 'roaming', 'orca')
  )
  assert.equal(resolvePaths({}, 'win32', home).appData, join(home, 'AppData', 'Roaming', 'orca'))
  assert.equal(resolvePaths({}, 'darwin', home).appData, join(home, 'Library', 'Application Support', 'orca'))
  assert.equal(resolvePaths({ XDG_CONFIG_HOME: join('/', 'config') }, 'linux', home).appData, join('/', 'config', 'orca'))
  assert.equal(resolvePaths({}, 'linux', home).appData, join(home, '.config', 'orca'))
  assert.deepEqual(
    resolvePaths({ ORCA_DATA_DIR: '/elsewhere/orca', ORCA_HOME_DIR: '/elsewhere/home' }, 'linux', home),
    { appData: '/elsewhere/orca', orcaHome: '/elsewhere/home' }
  )
  assert.equal(resolvePaths({}, 'linux', home).orcaHome, join(home, '.orca'))
})
