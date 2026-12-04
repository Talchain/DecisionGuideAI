import { useRef, useState } from 'react'
import type { CoreEdit } from '../edit/EditForm'

type ChoiceId = 'c1' | 'c2' | 'c3'
export interface AskedQuestion {
  readonly key: string
  readonly view: string
  readonly text: string
  readonly id: string | null
  readonly edit: CoreEdit
  readonly answers?: string | null
  readonly choices?: readonly { id: ChoiceId; label: string; value?: number | null }[] | null
  readonly role?: 'value' | 'due' | 'measure' | 'route_time' | null
  readonly correctDuration?: boolean
}

export interface AskHandlers {
  onAnswer: (q: AskedQuestion, answer: string, notice?: (text: string | null) => void) => Promise<boolean>
  onChoose?: ((q: AskedQuestion, choice: ChoiceId) => Promise<boolean>) | undefined
}

/** A draft belongs to its scenario, question identity and exact words. */
export const draftKeyOf = (scope: string, q: Pick<AskedQuestion, 'key' | 'text'>): string => JSON.stringify([scope, q.key, q.text])

export function useOlumiAsks(questions: readonly AskedQuestion[], scope: string, held: boolean, { onAnswer, onChoose }: AskHandlers) {
  const [requested, request] = useState<string | null>(null)
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set())
  const [drafts, setDrafts] = useState<Readonly<Record<string, string>>>({})
  const [correctionNotice, setCorrectionNotice] = useState<{ key: string; text: string } | null>(null)
  const [custom, setCustom] = useState<ReadonlySet<string>>(new Set())
  const [sending, setSending] = useState(false)
  const inFlight = useRef(false)

  const open = questions.filter((q) => !answered.has(draftKeyOf(scope, q)))
  const q = open.find((item) => item.key === requested) ?? open[0]
  const mine = q === undefined ? '' : draftKeyOf(scope, q)
  const typed = drafts[mine] ?? ''
  const draft = (text: string) => setDrafts((d) => ({ ...d, [mine]: text }))
  const offered = q?.answers != null && onChoose !== undefined ? q.choices ?? [] : []
  // Core's third deadline meaning is offered after the person presses "Something else".
  const choices = offered.filter(({ id }) => id !== 'c3' || custom.has(mine))
  const hasFigure = q?.id != null && q.edit != null
  const canType = !hasFigure && (q?.correctDuration ? onChoose !== undefined
    : q?.role !== 'route_time' && (choices.length === 0 || custom.has(mine)))

  const submit = async (choice?: ChoiceId) => {
    if (q === undefined || held || inFlight.current || (choice === undefined && (!canType || typed.trim() === ''))) return
    if (choice !== undefined && onChoose === undefined) return
    inFlight.current = true
    setSending(true)
    try {
      const note = (text: string | null) => setCorrectionNotice(text === null ? null : { key: mine, text })
      const wrote = choice !== undefined ? await onChoose?.(q, choice)
        : await (q.correctDuration ? onAnswer(q, typed, note) : onAnswer(q, typed))
      if (wrote) {
        draft('')
        // Legacy questions can stay in the View after their answer was sent as a message.
        // Typed questions advance with the View, including when Core changes their order.
        if (q.answers == null) setAnswered((previous) => new Set(previous).add(mine))
        request((key) => key === q.key ? null : key)
      } else if (choice === 'c2' && offered.some((c) => c.id === 'c2' && c.value === null)) {
        setCustom((previous) => new Set(previous).add(mine))
      }
    } finally {
      inFlight.current = false
      setSending(false)
    }
  }

  return { q, open, mine, choices, hasFigure, canType, typed, draft, request, submit, sending, notice: correctionNotice?.key === mine ? correctionNotice.text : null }
}
