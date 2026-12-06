// Every bot group in one view: what is in progress in each, the latest word on it, and what
// waits on the owner.
import {
  Callout,
  EmptyState,
  Heading,
  IconButton,
  List,
  ListItem,
  read,
  RelativeTime,
  Row,
  Select,
  set,
  Spinner,
  Stack,
  Text,
  type OrcaNode
} from 'orca'
import { summary } from '../format'
import { t } from '../i18n'
import { UNASSIGNED_TEAM } from '../protocol'
import {
  AUTO_CHOICES,
  AUTO_OFF,
  autoRefresh,
  checkedAt,
  checkSoon,
  loadOverview,
  openDecision,
  openTeam,
  overview,
  overviewBusy,
  overviewError
} from '../state'
import { Question, speaker, StatusBadges } from '../ui'

/** The newest word on a team, as one line: its latest report, else its latest line of discussion. */
function latest(team: TdTeamSummary): string {
  const word = team.lastReport ?? team.lastMessage
  if (!word) return t.nothingNew
  const what = team.lastReport ? t.report : t.lastWord
  return `${what} · ${speaker(word.actorKind, word.actor)}: ${summary(word.text, 160)}`
}

export function Overview(): OrcaNode {
  const data = read(overview)
  const error = read(overviewError)
  const busy = read(overviewBusy)
  const decisions = data?.decisions ?? []
  const hasRows = data !== null && (data.teams.length > 0 || data.unassigned.total > 0)
  const checked = read(checkedAt)
  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Heading>{t.title}</Heading>
        <Row gap="xs" align="center">
          <Select
            label={t.autoRefresh}
            labelHidden
            value={read(autoRefresh)}
            options={AUTO_CHOICES.map((value) => ({
              value,
              label: value === AUTO_OFF ? t.autoOff : t.every(Number(value))
            }))}
            onChange={(value) => {
              set(autoRefresh, value)
              checkSoon()
            }}
          />
          <IconButton icon="refresh" label={t.refresh} onPress={() => void loadOverview()} disabled={busy} />
        </Row>
      </Row>
      {data ? (
        <Text muted size="xs">
          {`${t.checked} `}
          <RelativeTime at={checked ?? data.generatedAt} />
        </Text>
      ) : null}
      {error ? (
        <Callout tone="danger" title={t.loadFailed}>
          <Text size="sm">{error}</Text>
        </Callout>
      ) : null}
      {data && data.warnings.length > 0 ? (
        <Callout tone="warning" title={t.warnings}>
          {data.warnings.map((warning) => (
            <Text key={warning} size="xs">
              {warning}
            </Text>
          ))}
        </Callout>
      ) : null}
      {!data && busy ? <Spinner label={t.loading} /> : null}
      {data && !hasRows ? (
        <EmptyState icon="bot" title={t.noTeams} description={t.noTeamsAbout} />
      ) : null}
      {decisions.length > 0 ? (
        <Stack gap="xs">
          {/* What waits on the owner, in one place. Orca keeps the answering to its own panels. */}
          <Callout tone="warning" title={t.decisions(decisions.length)}>
            <Text size="xs">{t.decisionHow}</Text>
          </Callout>
          <List label={t.decisionsList}>
            {decisions.map((decision) => (
              <ListItem key={decision.uid} onPress={() => void openDecision(decision)}>
                <Text weight="semibold" size="sm">{`${t.number(decision.number)} ${decision.title}`}</Text>
                <Text size="xs" muted>
                  {`${decision.teamName || t.unassigned} · ${decision.ownerName} · `}
                  <RelativeTime at={decision.askedAt ?? decision.lastActivityAt} />
                </Text>
                {decision.questions.length > 0 ? (
                  decision.questions.map((question, index) => <Question key={index} question={question} />)
                ) : (
                  <Text size="sm">{t.noQuestion}</Text>
                )}
              </ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
      {data && hasRows ? (
        <List label={t.teams}>
          {data.teams.map((team) => (
            <ListItem key={team.id} onPress={() => void openTeam(team.id)}>
              <Text weight="semibold">{team.name}</Text>
              <Text size="xs" muted>
                {latest(team)}
              </Text>
              <StatusBadges counts={team.counts} />
              {/* One line, so the badges keep theirs: each badge is a unit that never breaks. */}
              <Text size="xs" muted>
                {team.lastActivityAt ? `${t.membersCount(team.memberCount)} · ` : t.membersCount(team.memberCount)}
                {team.lastActivityAt ? <RelativeTime at={team.lastActivityAt} /> : null}
              </Text>
            </ListItem>
          ))}
          {data.unassigned.total > 0 ? (
            <ListItem key={UNASSIGNED_TEAM} onPress={() => void openTeam(UNASSIGNED_TEAM)}>
              <Text weight="semibold">{t.unassigned}</Text>
              <Text size="xs" muted>
                {data.unassigned.lastReport
                  ? `${t.report} · ${summary(data.unassigned.lastReport.text, 120)}`
                  : t.unassignedAbout}
              </Text>
              <StatusBadges counts={data.unassigned.counts} />
            </ListItem>
          ) : null}
        </List>
      ) : null}
    </Stack>
  )
}
