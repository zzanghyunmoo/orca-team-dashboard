# Team Dashboard

An Orca sidebar panel that shows every bot group in one view: what is in progress in each, the
latest report on it, and what waits on the owner; and one level down a group's board, discussion,
mail and bots.

## What it shows

- **Overview**: one row per bot group, in the order of Orca's sidebar, with a badge per status
  (`Needs you`, `Working`, `Waiting`, `Planned`, `Done`), how many bots it has, when something last
  happened, and the newest word on it: the latest report on one of its items, else the latest line
  of its discussion. Work of bots that belong to no group is listed apart as "In no group".
- **Waiting on you**: above the groups, every work item that needs the owner's answer, with the
  question the bot put and the answers it offers. One press opens the item in its team.
- **A group**, in four sections. *Board* is the open work as a column per status (`Needs you`,
  `Working`, `Waiting`, `Planned`), each card with its owner and the latest report on it:
  stacked in a narrow sidebar, side by side where there is room. With nothing open, the closed
  work is shown unfolded. *Chat* is the group's conversation, the owner's words with each bot's
  reply under them, newest first. *Mail* is the orchestration mail to, from or about the group's
  bots, folded until opened. *Bots* says who has work open, and which bot other groups share.
- **A work item**: who owns it, what done means, its description and links, and everything that
  happened to it, newest first: status changes with the bot's note, comments, and the questions a
  bot put to the owner with their answers.

The panel reads; it never writes.

## Refreshing

Refresh reads again. On its own the panel looks every thirty seconds at what Orca's files hold,
and reads the open view again only when that changed. The select in the header sets the interval
(ten seconds, thirty, a minute) or turns it off; a hidden panel looks at nothing, and looks at
once when shown again. Going back reads the view it returns to.

## Answering where Orca answers

The panel shows what waits on the owner and what each bot asks. The answer is given in Orca's own
bot panel, because Orca keeps it there: an owner's answer is a `bots.items.owner.*` call, which
Orca lets only its own desktop window or a paired phone make. Anything that reaches Orca from
outside, the `orca` CLI and a plugin's worker alike, counts as an agent's call and is refused
with "Only your owner changes items this way, in Orca". This plugin does not get around that.

## Where the data comes from

Orca has no public API for bot groups, so the plugin's worker reads the files Orca keeps on this
computer, each opened read-only:

| File | What it holds |
| --- | --- |
| `<app data>/orca/orchestration.db` | `bot_groups`, `bot_group_messages`, `bot_requests` and `messages` (mail) |
| `<app data>/orca/bot-items.sqlite` | `items`, `item_events`, `item_links` |
| `<app data>/orca/bot-work.sqlite` | `bot_work`: which bot ran which dispatch (optional) |
| `<orca home>/bots/*/bot.json` | every bot's id and name |

These are Orca's internals. When a new version stores them differently, the panel names what it
could not read in a warning and shows the rest. On Windows the folders are the ones a running Orca
writes; macOS and Linux follow the platforms' conventions and were not checked against one.
`ORCA_DATA_DIR` and `ORCA_HOME_DIR` name other folders.

Two things to know when reading it:

- A bot that belongs to several groups has its work counted in each of them; it is marked
  *shared bot*.
- Mail is addressed by chat session. The panel names a session it has seen a bot speak from;
  another one shows as `Session` and the start of its id.

## Develop

```sh
orca plugin validate .
orca plugin test .     # the readers, the worker and the panel, on a made-up Orca in a temporary folder
orca plugin check .    # renders each scenario in src/panel.check.ts
npx tsc -p .           # type-checks: transpiling never does
orca plugin dev load . # loads it into Orca; code that runs needs your approval, which it prints
```

No build step: Orca transpiles `src/worker.ts` and `src/panel.tsx` when they load. A save reloads
a panel and restarts the worker, which keeps nothing in memory, so nothing is lost.

- `src/protocol.ts`: the contract between the panel and the worker, and the constants both use.
- `src/data/`: `read.ts` opens the databases read-only and loads rows, `model.ts` maps them to the
  contract with no I/O, `names.ts` reads the bot registry.
- `src/state.ts`: what the panel holds, how it moves between its three views, and when it looks
  for a change.
- `src/views/`: the overview, a group, a work item.
- `src/i18n.ts`: the panel's words, Korean in a Korean Orca and English everywhere else.
- `src/testing/`: a made-up Orca with the same tables, for the tests and the check scenarios.

The plugin asks for no capability: it calls none of Orca's host APIs, and reads Orca's files as the
Node process it is approved to run.

Orca names the publisher after where the plugin is installed from: the GitHub or GitLab owner of
its repository, or `local` for a folder. See
https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md.
