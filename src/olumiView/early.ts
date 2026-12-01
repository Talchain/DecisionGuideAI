import { pressFieldOf, type TurnPress } from './press'
import type { ViewTurn } from './client'

/**
 * Olumi's early answer (shared contract with core, 14 Nov): `view.draft.early` while a first draft builds or after it failed, and
 * `view.chat[i].early` on a turn, each `{ text }` in plain text: a blank line is a new paragraph, a line starting "- " is a list item.
 * Additive on olumi.view/3 and not yet in the generated types, so it is read here, defensively; absent or empty means today's rendering.
 */
/** The early answer's caption (UI chrome: core sends `early` as text only): what it is and what it draws on, true while the model builds, after a
 *  failed build and on a saved turn. It never narrates the order of work ("written before the model", "not checked": DL and Codex, 18 Nov). */
export const EARLY_LABEL = 'A first answer from your brief and general knowledge.'
export const EARLY_FAILED = 'The model could not be built this time. You can try again, or keep talking below.'

/** The early text of a draft or a chat turn, or null where there is none. */
export const earlyOf = (holder: unknown): string | null => {
  const e = typeof holder === 'object' && holder !== null ? (holder as { early?: unknown }).early : undefined
  const text = typeof e === 'object' && e !== null ? (e as { text?: unknown }).text : undefined
  return typeof text === 'string' && text.trim() !== '' ? text : null
}

/** Paragraphs and "- " list lines of a plain text, in order: `{ list: false, lines: [...] }` or `{ list: true, lines: [...items] }`. */
export const earlyBlocks = (text: string): { list: boolean; lines: string[] }[] => {
  const out: { list: boolean; lines: string[] }[] = []
  let breakBefore = true
  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    if (raw.trim() === '') { breakBefore = true; continue }
    const item = /^\s*- (.*)$/.exec(raw), last = out[out.length - 1]
    const list = item !== null, line = item === null ? raw : item[1]!
    if (!breakBefore && last !== undefined && last.list === list) last.lines.push(line); else out.push({ list, lines: [line] })
    breakBefore = false
  }
  return out
}

/** One kept reply on a scenario that has no model (core `view.floor[i]`): who said what, and Olumi's plain answer. */
export type FloorTurn = { job: number; at: string; by: string; by_id: string; said: string; text: string; /** Olumi's own typed prose blocks of this reply (words-start CONTRACT 4, `floor[].prose`): what can be kept; absent on legacy or untyped replies. */ prose?: string[]; /** A plain message whose reply failed or was lost (core `floor[].unanswered`, sx-team 08:51Z): core's status and its own sentence for that job, verbatim; `words` null where core has none. Such a row has no reply, no prose and no Keep. */ unanswered?: Unanswered; /** The reply's short lead (core `floor[].lead`, Paul 11:02Z): drawn first, the full text folded under it. */ lead?: ReplyLead; /** Core's `lead.not_held` where the lead itself is not drawn (K1): said once under the reply. */ lead_not_held?: string; /** Core's note that this reply ran on less than usual (`floor[].degraded`), verbatim; absent otherwise. */ degraded?: { text: string; title: string }; /** A message sent by a press on the canvas (typed fields 13b, `floor[].press` on an unanswered turn); absent otherwise. */ press?: TurnPress }
/** A reply's short lead (View v3, additive; DL 11:06:45Z): one or two opening sentences and its points, in Olumi's words as core serves them.
 *  The page draws it and folds the full answer beneath; it never cuts, counts or writes one. Absent: the reply is drawn as before. */
export type LeadActionOn = { finding: string } | { record: string } | { world: true }
/** One thing core suggests doing (`lead.actions[]`, harness slice 3): its words, what it is about (a finding, a record, or the world outside the model) and its basis, all core's. */
export type LeadAction = { text: string; on: LeadActionOn; basis: string }
/** `actions`: at most three, in core's order; the key is absent when there are none. */
export type ReplyLead = { opening: string; points: string[]; actions?: LeadAction[]; /** K1 (core c918fe31): what the reply mentions that the model does not hold, one line in core's words; where present, the turn's `not_held` is absent. */ not_held?: string; status?: string }
const MAX_ACTIONS = 3
const nonEmpty = (v: unknown): v is string => typeof v === 'string' && v.trim() !== ''
const actionOnOf = (on: unknown): LeadActionOn | null => {
  if (on === null || typeof on !== 'object' || Array.isArray(on)) return null
  const { finding, record, world } = on as { finding?: unknown; record?: unknown; world?: unknown }
  const shapes = [finding !== undefined, record !== undefined, world !== undefined].filter(Boolean).length
  if (shapes !== 1) return null
  if (nonEmpty(finding)) return { finding }
  if (nonEmpty(record)) return { record }
  return world === true ? { world: true } : null
}
/** Core's `lead.actions`, read defensively: well-formed items only (words, a basis, and an `on` of exactly one of the three shapes), the first three in core's order; none where absent. */
const actionsOf = (a: unknown): LeadAction[] => {
  if (!Array.isArray(a)) return []
  const out: LeadAction[] = []
  for (const item of a) {
    if (item === null || typeof item !== 'object') continue
    const { text, on, basis } = item as { text?: unknown; on?: unknown; basis?: unknown }
    const o = actionOnOf(on)
    if (!nonEmpty(text) || o === null || typeof basis !== 'string') continue
    out.push({ text, on: o, basis })
    if (out.length === MAX_ACTIONS) break
  }
  return out
}
const squash = (s: string) => s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/^\s*#{2,6}\s+/, '').replace(/^\s*[-*•]\s+/, '').replace(/\*\*([^*\n]+)\*\*/g, '$1')).join(' ').replace(/\s+/g, ' ').trim()
/** A well-formed lead on `holder` (a turn's answer or a floor row), or null: a non-empty opening and points that are each non-empty words. `full`
 *  is the whole answer's text: a lead that says all of it (the same words) folds nothing, so the reply is drawn as before. */
export const leadOf = (holder: unknown, full: string): ReplyLead | null => {
  const l = typeof holder === 'object' && holder !== null ? (holder as { lead?: unknown }).lead : undefined
  if (l === null || typeof l !== 'object') return null
  const { opening, points, actions, not_held: notHeld, status } = l as { opening?: unknown; points?: unknown; actions?: unknown; not_held?: unknown; status?: unknown }
  if (typeof opening !== 'string' || opening.trim() === '' || !Array.isArray(points) || !points.every((p) => typeof p === 'string' && p.trim() !== '')) return null
  const acts = actionsOf(actions)
  const lead: ReplyLead = { opening, points: points as string[], ...(acts.length === 0 ? {} : { actions: acts }), ...(typeof notHeld === 'string' && notHeld.trim() !== '' ? { not_held: notHeld } : {}), ...(nonEmpty(status) ? { status } : {}) }
  return squash(full) === squash([opening, ...lead.points].join('\n')) ? null : lead
}
/** Core's `lead.not_held` read on its own (K1, c918fe31), for a reply whose lead is not drawn (it repeats the whole answer): the line must still show, since core then
 *  sends no `chat[].not_held`. Null where absent or empty. */
export const leadNotHeldOf = (answer: unknown): string | null => {
  const l = typeof answer === 'object' && answer !== null ? (answer as { lead?: unknown }).lead : undefined
  const n = typeof l === 'object' && l !== null ? (l as { not_held?: unknown }).not_held : undefined
  return typeof n === 'string' && n.trim() !== '' ? n : null
}
export type Unanswered = { status: 'failed' | 'lost'; words: string | null }
const unansweredOf = (u: unknown): Unanswered | null => {
  if (u === null || typeof u !== 'object') return null
  const { status, words } = u as { status?: unknown; words?: unknown }
  return (status === 'failed' || status === 'lost') && (words === null || typeof words === 'string') ? { status, words } : null
}

/** The model-less conversation (`view.floor`, additive, read defensively like `early`): well-formed entries only, in core's order; none where absent. */
export const floorOf = (view: unknown, alreadyShown?: { job?: number | null; text: string }): FloorTurn[] => {
  const f = typeof view === 'object' && view !== null ? (view as { floor?: unknown }).floor : undefined
  if (!Array.isArray(f)) return []
  const rows: FloorTurn[] = []
  for (const row of f) {
    if (row === null || typeof row !== 'object' || typeof row.text !== 'string' ||
      typeof row.said !== 'string' || typeof row.job !== 'number' || typeof row.at !== 'string') continue
    const by = typeof row.by === 'string' ? row.by : '', by_id = typeof row.by_id === 'string' ? row.by_id : ''
    // A saved message whose reply failed stays in the conversation (sx-team 08:51Z): core says so by a typed `unanswered` on an empty reply,
    // never by reading words. Its own text and any prose are not drawn: there is no reply to draw or keep.
    const unanswered = row.text.trim() === '' && row.said.trim() !== '' ? unansweredOf(row.unanswered) : null
    // A pressed message (typed fields 13b, `press` on an unanswered turn), read by type; absent on an older core.
    if (unanswered !== null) { const press = pressFieldOf(row); rows.push({ job: row.job, at: row.at, by, by_id, said: row.said, text: '', unanswered, ...(press === null ? {} : { press }) }); continue }
    if (!row.text.trim()) continue
    if (alreadyShown && row.job === alreadyShown.job && row.text === alreadyShown.text) continue
    const prose = Array.isArray(row.prose) && row.prose.length > 0 && row.prose.every((p: unknown) => typeof p === 'string') ? { prose: row.prose as string[] } : {}
    const lead = leadOf(row, row.text)
    // Honest degradation (core `floor[].degraded`, optional): kept only when well formed, drawn by the reply's own note (ViewChat DegradedLine).
    const d = row.degraded
    const degraded = d !== null && typeof d === 'object' && typeof d.text === 'string' && d.text !== '' ? { degraded: { text: d.text as string, title: typeof d.title === 'string' ? d.title as string : d.text as string } } : {}
    // K1: a lead not drawn (it repeats the reply) keeps core's not-held line, said under the reply as the chat's turn does (leadNotHeldOf).
    const notHeld = lead === null ? leadNotHeldOf(row) : null
    // L47b: a build press rides an answered row too (Core read-view.ts floor site); read by type like the unanswered one.
    const press = pressFieldOf(row)
    rows.push({ job: row.job, at: row.at, by, by_id, said: row.said, text: row.text, ...(press === null ? {} : { press }), ...prose, ...(lead === null ? {} : { lead }), ...(notHeld === null ? {} : { lead_not_held: notHeld }), ...degraded })
  }
  return rows
}

type Holder = { version?: unknown; proposal?: unknown; brief?: unknown; draft?: { status?: unknown } | null } | null

/**
 * The scenario has no model and the person is talking to Olumi anyway: its first model is building (a message then is a message, never a
 * second scenario), or the build failed, was lost or was stopped and core kept Olumi's answer to the brief (`draft.early`) or a reply of the
 * floor. Then the composer takes a message to THIS scenario, not a new brief. A failed draft with nothing kept keeps today's rule.
 */
export const onFloor = (view: Holder & object | null): boolean => {
  if (view === null || view.version != null || view.proposal != null) return false
  const s = view.draft?.status
  if (s === 'drafting') return true
  // A failed, lost or stopped first draft of a scenario core holds a brief for: the next ordinary message stays in THIS scenario (Codex, 14 Nov),
  // whether or not Olumi's answer was kept. A scenario with no draft at all (set aside) and no brief keeps the old rule: a message is a new brief.
  const hasBrief = typeof view.brief === 'string' && view.brief.trim() !== ''
  return (s === 'failed' || s === 'lost' || s === 'stopped') && (hasBrief || earlyOf(view.draft) !== null || floorOf(view).length > 0)
}

/** The conversation sequence is the acceptance row id. floor.job and chat.id identify its replies. */
type Entry = { seq: number; kind: string; by_id: string; job: number | null; proposal: number | null; /** Core's typed kind of the ask (`conversation[].ask`), where it sends one. */ ask: string | null }
export function entriesOf(draft: unknown): Entry[] | null {
  const entries = (draft as { conversation?: unknown } | null)?.conversation
  if (!Array.isArray(entries) || entries.length === 0) return null
  const known: Entry[] = []
  for (const e of entries) {
    if (e == null || !Number.isSafeInteger(e.seq) || typeof e.kind !== 'string' || !e.kind.trim() || typeof e.by_id !== 'string' || !e.by_id.trim()) continue
    // The ordering and identity fields also apply to a newer kind. Only a known brief shares its first answer with the drafting board.
    if (e.job == null && e.proposal == null) continue
    if ((e.job != null && !Number.isSafeInteger(e.job)) || (e.proposal != null && !Number.isSafeInteger(e.proposal))) continue
    known.push({ seq: e.seq, kind: e.kind, by_id: e.by_id, job: e.job ?? null, proposal: e.proposal ?? null, ask: typeof e.ask === 'string' ? e.ask : null })
  }
  return known.length ? known : null
}

/** The board draws the brief's early answer. Only its actual job can refer to that same brief. */
export const floorShown = (view: { draft?: unknown; turn?: { job?: unknown } | null } | null): FloorTurn[] => {
  const boardAnswer = earlyOf(view?.draft)
  const briefJob = boardAnswer === null ? undefined : entriesOf(view?.draft)?.find(e => e.kind === 'brief')?.job ?? (view?.draft as { job?: number } | null)?.job
  const rows = boardAnswer === null ? floorOf(view) : floorOf(view, { job: briefJob, text: boardAnswer })
  // The newest turn draws its own message, status and the one Try again (`turn`). Core never serves that job in the floor as well; if it did,
  // the floor's copy is dropped by job identity (never by words), so the message shows once and only the newest keeps its retry.
  const turnJob = view?.turn?.job
  return typeof turnJob === 'number' ? rows.filter(f => !(f.unanswered !== undefined && f.job === turnJob)) : rows
}

type ThreadRow = { seq: number; index: number | null; floor: FloorTurn | null }

/** Edits saved directly on the canvas have a chat row but no turn job. Their own row id orders the edit among accepted contributions. */
export function threadRows(chat: readonly ViewTurn[], floors: readonly FloorTurn[], entries: readonly Entry[] | null): ThreadRow[] {
  const saved = chat.map((t, index) => ({ seq: t.id, index, floor: null }))
  const plain = floors.map(floor => ({ seq: floor.job, index: null, floor }))
  if (entries === null) return [...saved, ...plain]
  const byProposal = new Map(saved.map(row => [row.seq, row]))
  const byJob = new Map(plain.map(row => [row.seq, row]))
  const rows: ThreadRow[] = []
  for (const entry of entries) {
    const savedRow = entry.proposal === null ? undefined : byProposal.get(entry.proposal)
    const floorRow = entry.job === null ? undefined : byJob.get(entry.job)
    const t = savedRow && chat[savedRow.index]!.by_id === entry.by_id ? savedRow : undefined
    const f = floorRow && floorRow.floor.by_id === entry.by_id ? floorRow : undefined
    if (!t && !f) continue
    if (t) byProposal.delete(t.seq)
    if (f) byJob.delete(f.seq)
    // A saved brief's early answer is already projected inside its chat turn. A follow-up's floor reply is a distinct stage of its job.
    rows.push({ seq: entry.seq, index: t?.index ?? null, floor: entry.kind === 'brief' && t && f && earlyOf(chat[t.index]) === f.floor.text ? null : f?.floor ?? null })
  }
  return [...rows, ...byProposal.values(), ...byJob.values()].sort((a, b) => a.seq - b.seq)
}

/** The lead a saved turn DRAWS (core `answer.lead`), or null: the one definition Turn draws by and the finding's place is decided by. `floor` is the
 *  floor reply that rides the same row (its text is part of the whole answer a lead must not merely repeat). */
export const drawnLeadOf = (t: ViewTurn, floor: FloorTurn | null | undefined): ReplyLead | null =>
  t.answer === null ? null : leadOf(t.answer, [earlyOf(t) ?? '', floor?.text ?? '', ...t.answer.answer.map((p) => ('text' in p ? p.text : ''))].join('\n'))

type ThreadView = { chat: readonly ViewTurn[]; draft?: unknown; turn?: { job?: unknown } | null }
/** The lead drawn by the newest answered turn in thread order, or null where that reply draws none.
 * The question card also considers standalone floor replies. */
export const newestLeadDrawn = (view: ThreadView | null, { includeFloor = false } = {}): ReplyLead | null => {
  if (view === null) return null
  const rows = threadRows(view.chat, floorShown(view), entriesOf(view.draft))
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i]!
    const t = row.index === null ? undefined : view.chat[row.index]
    if (t !== undefined && t.answer !== null) return drawnLeadOf(t, row.floor)
    if (includeFloor) {
      if (row.floor !== null && row.floor.unanswered === undefined) return t === undefined ? row.floor.lead ?? null : null
      if (t !== undefined && earlyOf(t) !== null) return null
    }
  }
  return null
}

const NO_FINDINGS: readonly string[] = []

// L34 F1: only the newest answered chat turn in display order supplies its rendered finding tags.
export function newestFindingsSaid(view: ThreadView | null): readonly string[] {
  if (view === null) return NO_FINDINGS
  const rows = threadRows(view.chat, floorShown(view), entriesOf(view.draft))
  for (let i = rows.length - 1; i >= 0; i--) {
    const { index } = rows[i]!
    const answer = index === null ? null : view.chat[index]?.answer
    if (answer != null) return answer.findings ?? NO_FINDINGS
  }
  return NO_FINDINGS
}

/**
 * How a saved turn was asked, by core's typed `draft.conversation[].ask` of the entry that names this turn (`proposal` is the chat row's id, same
 * `by_id`): 'challenge' or 'method' is a press the person made on a control, whose question is the page's template, not words they typed. Null
 * for a plain message or where core sends no entry. Never read from the words. (The chat row itself carries no ask kind.)
 */
export const pressOf = (draft: unknown, turn: { id: number; by_id: string | null }): 'challenge' | 'method' | null => {
  const e = entriesOf(draft)?.find((x) => x.proposal === turn.id && x.by_id === turn.by_id)
  return e?.ask === 'challenge' || e?.ask === 'method' ? e.ask : null
}
