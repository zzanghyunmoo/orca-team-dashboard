// One work item: who owns it, what done means, and everything that happened to it, newest first.
import {
  Button,
  Callout,
  Code,
  Collapsible,
  EmptyState,
  Heading,
  IconButton,
  KeyValue,
  Markdown,
  read,
  RelativeTime,
  Row,
  Spinner,
  Stack,
  Text,
  type OrcaNode
} from 'orca'
import { formatDateTime, oneLine } from '../format'
import { t } from '../i18n'
import { item, itemBusy, itemError, leaveItem, loadItem } from '../state'
import { Question, speaker, StatusBadge } from '../ui'

/** What an event did, in the panel's words; `summary` is the worker's, in English. */
function eventLine(event: TdItemEvent): string {
  const line =
    event.kind === 'status' && event.change?.from && event.change.to
      ? `${t.event.status}: ${t.status[event.change.from]} → ${t.status[event.change.to]}`
      : event.kind === 'commented'
        ? t.event.commented
        : event.kind === 'made'
          ? t.event.made
          : event.kind === 'edited'
            ? `${t.event.edited}: ${oneLine(event.summary.replace(/^edited /, ''), 60)}`
            : event.summary
  return event.forOwner ? `${line} ${t.forOwner}` : line
}

function Labeled({ label, children }: { label: string; children: OrcaNode }): OrcaNode {
  return (
    <Stack gap="xs">
      <Text size="sm" weight="semibold">
        {label}
      </Text>
      {children}
    </Stack>
  )
}

export function ItemView(): OrcaNode {
  const current = read(item)
  const error = read(itemError)
  const busy = read(itemBusy)
  const work = current?.item
  const events = current?.events ?? []
  // While the owner's decision is waited for, the question that waits is put first.
  const pending = work?.status === 'needs_you' ? events.find((event) => event.ask) : undefined
  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Button variant="ghost" size="sm" onPress={leaveItem}>
          {t.back}
        </Button>
        <IconButton icon="refresh" label={t.refresh} onPress={() => void loadItem()} disabled={busy} />
      </Row>
      {error ? (
        <Callout tone="danger" title={t.loadFailed}>
          <Text size="sm">{error}</Text>
        </Callout>
      ) : null}
      {!work && busy ? <Spinner label={t.loading} /> : null}
      {work ? (
        <Stack gap="md">
          <Heading level={2}>{`${t.number(work.number)} ${work.title}`}</Heading>
          <Row gap="xs" wrap align="center">
            <StatusBadge status={work.status} />
            <Text size="xs" muted>
              <RelativeTime at={work.lastActivityAt} />
            </Text>
            {work.status === 'waiting' ? (
              <Text size="xs" muted>
                {t.hintWaiting}
              </Text>
            ) : null}
            {work.status === 'needs_you' ? (
              <Text size="xs" tone="danger">
                {t.hintNeedsYou}
              </Text>
            ) : null}
          </Row>
          {pending?.ask ? (
            <Callout tone="warning" title={t.asks}>
              {pending.ask.map((question, index) => (
                <Question key={index} question={question} />
              ))}
              <Text size="xs" muted>
                {t.decisionHow}
              </Text>
            </Callout>
          ) : null}
          <KeyValue
            items={[
              { label: t.field.owner, value: work.ownerName },
              {
                label: t.field.source,
                value: `${t.sourceKind[work.sourceKind]}${
                  work.source ? ` · ${work.source}` : ''
                }`
              },
              { label: t.field.created, value: formatDateTime(work.createdAt) },
              { label: t.field.lastActivity, value: formatDateTime(work.lastActivityAt) },
              {
                label: t.field.closedAt,
                value: work.closedAt === null ? null : formatDateTime(work.closedAt)
              }
            ]}
          />
          {work.doneMeans ? (
            <Labeled label={t.doneMeans}>
              <Markdown content={work.doneMeans} />
            </Labeled>
          ) : null}
          {work.description ? (
            <Labeled label={t.description}>
              <Markdown content={work.description} />
            </Labeled>
          ) : null}
          {work.closeNote ? (
            <Callout tone="success" title={t.closeNote}>
              <Markdown content={work.closeNote} />
            </Callout>
          ) : null}
          {work.links.length > 0 ? (
            <Labeled label={t.links}>
              <Stack gap="xs">
                {work.links.map((link, index) => (
                  <Code key={`${link.kind}:${index}`} block>
                    {`${link.kind}: ${link.ref}`}
                  </Code>
                ))}
              </Stack>
            </Labeled>
          ) : null}
          <Collapsible title={t.history(work.eventsTotal ?? events.length)} defaultOpen>
            {events.length === 0 ? (
              <Text muted size="sm">
                {t.noHistory}
              </Text>
            ) : (
              <Stack gap="sm">
                {events.map((event) => (
                  <Stack key={event.id} gap="xs">
                    <Row gap="xs" wrap align="center">
                      <Text size="xs" muted>
                        <RelativeTime at={event.at} />
                      </Text>
                      <Text size="xs" muted>
                        {speaker(event.actorKind, event.actor)}
                      </Text>
                      <Text size="xs">{eventLine(event)}</Text>
                    </Row>
                    {event.detail ? <Markdown content={event.detail} /> : null}
                    {event.ask && event !== pending ? (
                      <Callout tone="warning" title={t.asks}>
                        {event.ask.map((question, index) => (
                          <Question key={index} question={question} />
                        ))}
                      </Callout>
                    ) : null}
                  </Stack>
                ))}
                {(work.eventsTotal ?? events.length) > events.length ? (
                  <Text muted size="xs">
                    {t.moreHistory((work.eventsTotal ?? events.length) - events.length)}
                  </Text>
                ) : null}
              </Stack>
            )}
          </Collapsible>
        </Stack>
      ) : null}
      {!work && !busy && !error ? (
        <EmptyState icon="file-text" title={t.gone}>
          <Button variant="outline" size="sm" onPress={leaveItem}>
            {t.back}
          </Button>
        </EmptyState>
      ) : null}
    </Stack>
  )
}
