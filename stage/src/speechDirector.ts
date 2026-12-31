// Invisible moderator for debate mode. One decision, no concurrent speakers. Built on LivLiv's turn-taking: a pick
// by hand and an addressed name still win, then quieter characters are invited. Speaking time is what was played.
import type { Line } from './core/lines'
import { readDebate, type Debate } from './debate'
import { onSpeechCue, type SpeechCue } from './speechEvents'

export type DebateSpeaker = { id: string; name: string; lines: 'ai' | 'me' | 'none'; chatty: number }

type Played = { who: string; seconds: number; at: number }
const played: Played[] = []
let open: { who: string; at: number } | null = null
let turns: string[] = []
let asked: string | null = null

export function resetSpeechDirector() { played.length = 0; open = null; turns = []; asked = null }
/** a character asks for the floor (optional; silence / pass stays allowed) */
export const askFloor = (id: string | null) => { asked = id }

onSpeechCue((cue: SpeechCue) => {
  if (cue.playing && cue.who) { open = { who: cue.who, at: cue.at }; return }
  if (open) {
    const seconds = Math.max(0, (cue.at - open.at) / 1000)
    played.push({ who: open.who, seconds, at: cue.at })
    turns.push(open.who)
    if (turns.length > 40) turns.shift()
    open = null
  }
})

const nowMs = () => typeof performance !== 'undefined' ? performance.now() : Date.now()

export function playedSeconds(who: string, windowSec: number, now = nowMs()) {
  const from = now - windowSec * 1000
  return played.filter((p) => p.who === who && p.at >= from).reduce((n, p) => n + p.seconds, 0)
}

function consecutive(who: string) {
  let n = 0
  for (let i = turns.length - 1; i >= 0 && turns[i] === who; i--) n++
  return n
}

function turnsSince(who: string) {
  const i = turns.lastIndexOf(who)
  return i < 0 ? turns.length + 1 : turns.length - 1 - i
}

function named(cast: DebateSpeaker[], name: string | null | undefined, except?: string) {
  return name ? cast.find((c) => c.name === name && c.id !== except) : undefined
}

/** who speaks next in debate mode, or null when nobody can. `forced` is the user's pick; `skipped` passed. */
export function debateNext<T extends DebateSpeaker>(cast: T[], lines: (Pick<Line, 'who' | 'to'> & { text?: string; human?: boolean })[], debate: Debate, forced: string | null, skipped: string | null): T | null {
  const able = cast.filter((c) => c.lines !== 'none' && c.id !== skipped)
  if (!able.length) return null
  const d = readDebate(debate)
  const last = lines.at(-1)
  const blocked = (c: T) => consecutive(c.id) >= d.maxConsecutive

  // 1. the human user's direct intervention
  const pick = forced ? able.find((c) => c.id === forced) : undefined
  if (pick) return pick

  // 2. the character explicitly addressed
  const addressed = named(able, last?.to, last?.who) as T | undefined
  if (addressed && !blocked(addressed)) return addressed

  // 3. a character spontaneously asking to speak
  const bid = asked ? able.find((c) => c.id === asked) : undefined
  if (bid && !blocked(bid)) { asked = null; return bid }

  // 5. invite a quiet character after several turns (checked before a free relevance pick)
  const quiet = [...able].filter((c) => !blocked(c)).sort((a, b) => turnsSince(b.id) - turnsSince(a.id) || playedSeconds(a.id, d.fairnessSec) - playedSeconds(b.id, d.fairnessSec))
  if (quiet[0] && turnsSince(quiet[0].id) >= d.inviteAfter) return quiet[0]

  // 4. relevance: someone named in the last line, else the quietest in the fairness window
  const mentioned = able.find((c) => c.id !== last?.who && !blocked(c) && !!last?.text?.includes(c.name))
  if (mentioned) return mentioned

  const pool = able.filter((c) => !blocked(c) && c.id !== last?.who)
  const ranked = (pool.length ? pool : able.filter((c) => !blocked(c)))
    .sort((a, b) => playedSeconds(a.id, d.fairnessSec) - playedSeconds(b.id, d.fairnessSec) || b.chatty - a.chatty)
  return ranked[0] ?? able[0] ?? null
}

/** true when the line being played has reached the ordinary maximum */
export function overMax(debate: Debate, now = nowMs()) {
  if (!open) return false
  return (now - open.at) / 1000 >= readDebate(debate).maxUtterance
}

/** pre-generate the next line only while the floor is stable */
export function contextStable(lines: Pick<Line, 'cut'>[], interrupt: number) {
  const last = lines.at(-1)
  return !!last && !last.cut && !interrupt
}
