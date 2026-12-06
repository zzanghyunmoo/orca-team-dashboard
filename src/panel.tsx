// No build step: Orca strips the types and compiles the JSX when the panel loads.
import { read, type OrcaNode, type PanelContext } from 'orca'
import { attach, itemUid, loadOverview, teamId, watchScreen } from './state'
import { ItemView } from './views/item'
import { Overview } from './views/overview'
import { TeamView } from './views/team'

/** Runs once before the first render; what it needs of the context ends with the panel. */
export function setup(context: PanelContext): void {
  attach(context)
  void loadOverview()
}

/** One of three views: every team, one team, or one work item. */
export default function Panel(): OrcaNode {
  // Reading it here redraws the panel when it is shown again, which reads Orca at once.
  watchScreen()
  if (read(itemUid) !== null) return <ItemView />
  if (read(teamId) !== null) return <TeamView />
  return <Overview />
}
