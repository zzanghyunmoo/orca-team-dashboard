// What more than one view draws the same way.
import { Badge, Row, Stack, Text, type OrcaNode, type Tone } from 'orca'
import { summary } from './format'
import { t } from './i18n'
import { OPEN_STATUSES, STATUS_ORDER } from './protocol'

/** How each status reads: the ones that need a person stand out. */
const TONE: Record<TdItemStatus, Tone> = {
  needs_you: 'danger',
  working: 'accent',
  waiting: 'warning',
  planned: 'neutral',
  done: 'success',
  canceled: 'neutral'
}

export function isOpen(status: TdItemStatus): boolean {
  return (OPEN_STATUSES as readonly string[]).includes(status)
}

/** Who said something: the owner, or the bot by name. */
export function speaker(kind: string, name: string): string {
  return kind === 'owner' ? t.owner : name
}

export function StatusBadge({ status }: { status: TdItemStatus }): OrcaNode {
  return <Badge tone={TONE[status]}>{t.status[status]}</Badge>
}

/** One badge per status the count has, the ones that need a person first, then its children. */
export function StatusBadges({
  counts,
  children
}: {
  counts: TdStatusCounts
  children?: OrcaNode
}): OrcaNode {
  return (
    <Row gap="xs" wrap>
      {STATUS_ORDER.filter((status) => counts[status] > 0).map((status) => (
        <Badge key={status} tone={TONE[status]}>
          {`${t.status[status]} ${counts[status]}`}
        </Badge>
      ))}
      {children}
    </Row>
  )
}

/** A question a bot put to the owner, and the answers it offers; the one it recommends stands out. */
export function Question({ question }: { question: TdQuestion }): OrcaNode {
  return (
    <Stack gap="xs">
      <Text size="sm">{summary(question.prompt, 200)}</Text>
      {question.options.length > 0 ? (
        <Row gap="xs" wrap>
          {question.options.map((option, index) => (
            <Badge key={`${index}:${option}`} tone={option === question.recommended ? 'accent' : 'neutral'}>
              {option}
            </Badge>
          ))}
        </Row>
      ) : null}
    </Stack>
  )
}
