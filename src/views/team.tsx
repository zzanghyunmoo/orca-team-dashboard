// One team: its work as a board by status, its discussion, its mail and its bots.
import {
  Badge,
  Button,
  Callout,
  Card,
  Collapsible,
  EmptyState,
  Grid,
  Heading,
  IconButton,
  List,
  ListItem,
  Markdown,
  read,
  RelativeTime,
  Row,
  set,
  Spinner,
  Stack,
  Tab,
  Tabs,
  Text,
  type OrcaNode
} from 'orca'
import { formatDateTime, oneLine, summary } from '../format'
import { t } from '../i18n'
import { OPEN_STATUSES, UNASSIGNED_TEAM } from '../protocol'
import {
  checkedAt,
  leaveTeam,
  loadTeam,
  openItem,
  section,
  showMore,
  team,
  teamBusy,
  teamError,
  teamId
} from '../state'
import { isOpen, speaker, StatusBadge, StatusBadges } from '../ui'

export function TeamView(): OrcaNode {
  const detail = read(team)
  const error = read(teamError)
  const busy = read(teamBusy)
  const id = read(teamId) ?? ''
  // Until the team is read, the pseudo-team still has a name to head it with.
  const name = detail?.team.name || (id === UNASSIGNED_TEAM ? t.unassigned : '')
  const open: TdStatusCounts = { planned: 0, working: 0, waiting: 0, needs_you: 0, done: 0, canceled: 0 }
  for (const item of detail?.items ?? []) {
    if (isOpen(item.status)) open[item.status] += 1
  }
  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Button variant="ghost" size="sm" onPress={leaveTeam}>
          {t.back}
        </Button>
        <Row gap="xs" align="center">
          <Text size="xs" muted>
            {`${t.checked} `}
            <RelativeTime at={read(checkedAt) ?? Date.now()} />
          </Text>
          <IconButton icon="refresh" label={t.refresh} onPress={() => void loadTeam()} disabled={busy} />
        </Row>
      </Row>
      {name ? <Heading level={2}>{name}</Heading> : null}
      {detail ? (
        <Stack gap="xs">
          <Text muted size="xs">
            {`${t.membersCount(detail.members.length)}${
              detail.team.createdAt ? ` · ${t.since(formatDateTime(detail.team.createdAt))}` : ''
            }`}
          </Text>
          <StatusBadges counts={open} />
          {/* The counts the tabs would otherwise carry: four tabs with them do not fit a narrow sidebar. */}
          <Text size="xs" muted>
            {`${t.closed(detail.closedTotal)} · ${t.discussion} ${detail.discussionTotal} · ${t.mail} ${detail.mailTotal}`}
          </Text>
        </Stack>
      ) : null}
      {detail && detail.warnings.length > 0 ? (
        <Callout tone="warning" title={t.warnings}>
          {detail.warnings.map((warning) => (
            <Text key={warning} size="xs">
              {warning}
            </Text>
          ))}
        </Callout>
      ) : null}
      {error ? (
        <Callout tone="danger" title={t.loadFailed}>
          <Text size="sm">{error}</Text>
        </Callout>
      ) : null}
      {!detail && busy ? <Spinner label={t.loading} /> : null}
      {detail ? <Sections detail={detail} /> : null}
    </Stack>
  )
}

function Sections({ detail }: { detail: TdTeamDetail }): OrcaNode {
  return (
    <Tabs label={t.sections} value={read(section)} onChange={(value) => set(section, value)}>
      <Tab value="work" label={t.board}>
        <Board detail={detail} />
      </Tab>
      <Tab value="discussion" label={t.discussion}>
        <Discussion detail={detail} />
      </Tab>
      <Tab value="mail" label={t.mail}>
        <Mail detail={detail} />
      </Tab>
      <Tab value="members" label={t.members}>
        <Members detail={detail} />
      </Tab>
    </Tabs>
  )
}

// The board.

function sharedBotsOf(detail: TdTeamDetail): ReadonlySet<string> {
  return new Set(detail.members.filter((member) => member.shared).map((member) => member.botId))
}

/** The open work as a column per status, the ones that need a person first; closed work folded under. */
function Board({ detail }: { detail: TdTeamDetail }): OrcaNode {
  const shared = sharedBotsOf(detail)
  const columns = OPEN_STATUSES.map((status) => ({
    status,
    items: detail.items.filter((item) => item.status === status)
  })).filter((column) => column.items.length > 0)
  const closed = detail.items.filter((item) => !isOpen(item.status))
  return (
    <Stack gap="sm">
      {columns.length === 0 ? (
        <EmptyState icon="check" title={t.noOpenWork} />
      ) : (
        // As many columns side by side as fit, each at least a card wide: stacked in a narrow
        // sidebar, a board in a wide one.
        <Grid minItemWidth="lg" gap="sm">
          {columns.map((column) => (
            <Stack key={column.status} gap="xs">
              <Row gap="xs" align="center">
                <StatusBadge status={column.status} />
                <Text size="xs" muted>
                  {String(column.items.length)}
                </Text>
              </Row>
              <List label={`${t.status[column.status]} ${column.items.length}`}>
                {column.items.map((item) => (
                  <WorkRow key={item.uid} item={item} shared={shared.has(item.ownerBotId)} />
                ))}
              </List>
            </Stack>
          ))}
        </Grid>
      )}
      {closed.length > 0 ? (
        /* With nothing open, the closed work is what there is to see: shown, not folded. */
        <Collapsible title={t.closed(detail.closedTotal)} defaultOpen={columns.length === 0}>
          <List label={t.closed(detail.closedTotal)}>
            {closed.map((item) => (
              <WorkRow key={item.uid} item={item} shared={shared.has(item.ownerBotId)} />
            ))}
          </List>
          {detail.closedTotal > closed.length ? (
            <Text muted size="xs">
              {t.moreClosed(detail.closedTotal - closed.length)}
            </Text>
          ) : null}
        </Collapsible>
      ) : null}
    </Stack>
  )
}

/** One work item: its title, whose it is, and the latest report on it. Its column says its status. */
function WorkRow({ item, shared }: { item: TdWorkItem; shared: boolean }): OrcaNode {
  return (
    <ListItem onPress={() => void openItem(item.uid)}>
      <Text weight="semibold" size="sm">{`${t.number(item.number)} ${item.title}`}</Text>
      <Row gap="xs" wrap align="center">
        <Text size="xs" muted>
          {shared ? `${item.ownerName} · ${t.shared}` : item.ownerName}
        </Text>
        <Text size="xs" muted>
          <RelativeTime at={item.lastActivityAt} />
        </Text>
      </Row>
      {item.report ? (
        <Text size="sm">
          {`${t.report} · ${speaker(item.report.actorKind, item.report.actor)}: ${summary(item.report.text, 200)}`}
        </Text>
      ) : null}
    </ListItem>
  )
}

// Discussion.

function Discussion({ detail }: { detail: TdTeamDetail }): OrcaNode {
  if (detail.discussion.length === 0) return <EmptyState icon="book" title={t.noDiscussion} />
  return (
    <Stack gap="sm">
      {detail.discussion.map((line) => (
        <Message key={line.id} line={line} />
      ))}
      {detail.discussion.length < detail.discussionTotal ? (
        <Button variant="outline" size="sm" onPress={() => void showMore('discussion')}>
          {t.more}
        </Button>
      ) : null}
      <Text muted size="xs">
        {t.showing(detail.discussion.length, detail.discussionTotal)}
      </Text>
    </Stack>
  )
}

/** Who asked whom inside the group. A bot that answered has its reply under the line, and one
 *  that was only told something owes none: only a question still waiting is marked. */
function requestLine(line: TdDiscussionMessage, author: string): OrcaNode {
  const answered = line.request?.answeredBy
  const replied = line.replies.some((reply) => reply.text !== null)
  const after = answered ? ` · ${t.answeredBy(answered)}` : replied ? '' : ` · ${t.unanswered}`
  return (
    <Text size="sm" tone={answered || replied ? 'neutral' : 'warning'}>
      {`${t.request(line.request?.from ?? '', author)}${after}`}
    </Text>
  )
}

/** One line of a group's discussion. What the owner wrote is content; what Orca writes beside a
 *  bot's turn is narration, so only the bot's reply is drawn as content. */
function Message({ line }: { line: TdDiscussionMessage }): OrcaNode {
  const author = speaker(line.authorKind, line.author)
  const ownWords = line.authorKind === 'owner'
  return (
    <Card>
      <Row gap="xs" wrap align="center">
        <Badge tone={line.authorKind === 'owner' ? 'accent' : 'neutral'}>
          {author || 'Orca'}
        </Badge>
        <Text size="xs" muted>
          <RelativeTime at={line.at} />
        </Text>
        {line.automation ? (
          <Text size="xs" muted>{`${t.automation}: ${line.automation}`}</Text>
        ) : null}
      </Row>
      {line.request ? requestLine(line, author) : null}
      {line.text ? (
        ownWords ? (
          <Markdown content={line.text} />
        ) : line.request ? null : (
          <Text size="xs" muted>
            {summary(line.text, 160)}
          </Text>
        )
      ) : null}
      {line.replies.map((reply, index) => (
        <Stack key={`${line.id}:${index}`} gap="xs">
          <Text size="xs" muted>
            {reply.text ? reply.botName : `${reply.botName} · ${t.noReply}`}
          </Text>
          {reply.error ? (
            <Text size="xs" tone="danger">
              {reply.error}
            </Text>
          ) : null}
          {reply.text ? <Markdown content={reply.text} /> : null}
          {reply.handedOffTo.length > 0 ? (
            <Text size="xs" muted>
              {t.handedOffTo(reply.handedOffTo.join(', '))}
            </Text>
          ) : null}
        </Stack>
      ))}
    </Card>
  )
}

// Mail.

function address(kind: TdMailKind, who: string): string {
  const short = who.slice(0, 8)
  switch (kind) {
    case 'bot':
      return who
    case 'items':
      return t.sender.items
    case 'run':
      return t.sender.run(who)
    case 'worker':
      return t.sender.worker(short)
    case 'session':
      return t.sender.session(short)
    default:
      return who
  }
}

/** One line under a mail's subject: its type, who it is from and to, and whether it was read. */
function mailLine(mail: TdMail): string {
  const type = (t.mailType as Record<string, string>)[mail.type] ?? mail.type
  const unread = mail.read ? '' : ` · ${t.unread}`
  return `${type} · ${address(mail.fromKind, mail.from)} → ${address(mail.toKind, mail.to)}${unread}`
}

function Mail({ detail }: { detail: TdTeamDetail }): OrcaNode {
  if (detail.mail.length === 0) return <EmptyState icon="bell" title={t.noMail} />
  return (
    <Stack gap="sm">
      {detail.mail.map((mail) => (
        <Collapsible
          key={mail.id}
          title={oneLine(mail.subject, 120) || t.noSubject}
          description={mailLine(mail)}
        >
          {mail.at > 0 ? (
            <Text size="xs" muted>
              {formatDateTime(mail.at)}
            </Text>
          ) : null}
          {mail.body ? <Markdown content={mail.body} /> : null}
        </Collapsible>
      ))}
      {detail.mail.length < detail.mailTotal ? (
        <Button variant="outline" size="sm" onPress={() => void showMore('mail')}>
          {t.more}
        </Button>
      ) : null}
      <Text muted size="xs">
        {t.showing(detail.mail.length, detail.mailTotal)}
      </Text>
    </Stack>
  )
}

// Members.

function Members({ detail }: { detail: TdTeamDetail }): OrcaNode {
  return (
    <List label={t.members}>
      {detail.members.map((member) => {
        const open = detail.items.filter(
          (item) => item.ownerBotId === member.botId && isOpen(item.status)
        ).length
        return (
          <ListItem
            key={member.botId}
            title={member.name}
            icon="bot"
            description={`${open > 0 ? t.openCount(open) : t.noOpenWork}${
              member.shared ? ` · ${t.shared}` : ''
            }`}
          />
        )
      })}
    </List>
  )
}
