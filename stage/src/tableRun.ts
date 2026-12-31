// Parallel tables. Each table picks its next speaker with the debate director, asks the configured model (or a local
// demo line), and plays the voice. Other tables murmur or pause while the user is watching. No paid API.
import { actors } from './actors'
import { loadBrainConfig, makeBrain, brainReady } from './brain'
import { demoVoice } from './demo'
import { readDebate } from './debate'
import { noteSpeech } from './speechEvents'
import { debateNext } from './speechDirector'
import { characters, store, uid } from './scene'
import { conversation, set } from './sessions/state'
import { debateGroups, extractSummary, followedTable, noteTableLine, setTableSummary, tableHears, tableLog } from './tables'
import type { CharacterItem } from './scene'
import type { Line } from './core/lines'

let run: AbortController | null = null
const speaking = new Map<string, Line>()

export const tablesRunning = () => !!run
export const tableSpeaking = (id: string) => speaking.get(id) ?? null

export function stopTables() {
  run?.abort()
  run = null
  speaking.clear()
  if (conversation().mode === 'conversation' && conversation().running && !conversation().lines.length) set({ running: false, speaking: null })
}

export function startTables() {
  const groups = debateGroups()
  if (groups.length < 2 || run) return
  run = new AbortController()
  set({ running: true, mode: 'conversation', speaking: null })
  for (const group of groups) void loop(group.id, run.signal)
}

async function loop(id: string, signal: AbortSignal) {
  while (!signal.aborted) {
    const debate = readDebate(store.get().debate)
    const group = debate.groups.find((g) => g.id === id)
    if (!debate.on || !group) return
    if (!debate.away && debate.side === 'pause' && followedTable()?.id !== id) { await wait(400, signal); continue }
    const cast = characters(store.get()).filter((c) => group.members.includes(c.id) && c.lines === 'ai' && !c.hidden)
    const lines = tableLog(id).lines.map((l) => ({ who: l.who, to: null as string | null, text: l.text }))
    const who = debateNext(cast, lines, debate, null, null)
    if (!who) { await wait(800, signal); continue }
    try { await say(id, who, group.topic || store.get().topic, signal) }
    catch (e) { if (signal.aborted) return; console.warn('table line failed', e) }
    await wait(700, signal)
  }
}

async function say(id: string, who: CharacterItem, topic: string, signal: AbortSignal) {
  const group = readDebate(store.get().debate).groups.find((g) => g.id === id)
  const others = characters(store.get()).filter((c) => group?.members.includes(c.id) && c.id !== who.id)
  const history = tableLog(id).lines.slice(-12).map((l) => ({ id: String(l.t), who: l.who, name: l.name, text: l.text, emotion: 'neutral' as const, action: 'none' as const, to: null }))
  const brain = makeBrain(loadBrainConfig())
  let text = '', to: string | null = others[0]?.name ?? null, audio: string | undefined
  const demo = loadBrainConfig().kind === 'demo' ? demoVoice(who, [who, ...others]) : null
  if (demo) { text = demo.text; audio = demo.audio }
  else if (brainReady(loadBrainConfig())) {
    const reply = await brain.reply({
      me: who, others, humans: [], topic: topic || who.name, lines: history, layout: [who, ...others].map((c) => c.name),
      role: null, cutIn: false, language: store.get().talk.language, viewer: null,
    }, signal)
    text = reply.text; to = reply.to
  } else {
    text = topic ? `${topic}` : '…'
  }
  if (!text.trim()) return
  const line: Line = { id: uid(), who: who.id, name: who.name, text, emotion: 'neutral', action: 'none', to }
  speaking.set(id, line)
  if (followedTable()?.id === id) set({ speaking: line, lines: [...conversation().lines, line] })
  noteSpeech({ who: who.id, playing: true, to })
  const actor = actors.get(who.id)
  const aloud = tableHears(who.id)
  try {
    if (actor?.status === 'ready') {
      const take = await actor.prepare(text, 'neutral', aloud && !who.muted, signal, audio)
      await actor.perform(take, 'neutral', 'none', signal)
    } else await wait(Math.min(8000, 400 + text.length * 80), signal)
  } finally {
    noteSpeech({ who: who.id, playing: false, to })
    speaking.delete(id)
    if (followedTable()?.id === id && conversation().speaking?.id === line.id) set({ speaking: null })
  }
  noteTableLine(id, { t: Date.now(), who: who.id, name: who.name, text, audio })
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason) }, { once: true })
  })
}

export async function summariseTables() {
  const cfg = loadBrainConfig()
  for (const group of debateGroups()) {
    const local = extractSummary(group.id)
    if (!local) { setTableSummary(group.id, ''); continue }
    if (!brainReady(cfg) || cfg.kind === 'demo') { setTableSummary(group.id, local); continue }
    try {
      const brain = makeBrain(cfg)
      const me = characters(store.get()).find((c) => group.members.includes(c.id))
      if (!me) { setTableSummary(group.id, local); continue }
      const reply = await brain.reply({
        me, others: [], humans: [], topic: `Résume cette table en 4 phrases courtes :\n${local}`, lines: [],
        layout: [], role: null, cutIn: false, language: store.get().talk.language, viewer: null,
      }, new AbortController().signal)
      setTableSummary(group.id, reply.text || local)
    } catch { setTableSummary(group.id, local) }
  }
}

export async function replayTable(id: string, from = 0) {
  const lines = tableLog(id).lines.slice(from)
  followForReplay(id)
  for (const entry of lines) {
    const actor = actors.get(entry.who)
    const line: Line = { id: uid(), who: entry.who, name: entry.name, text: entry.text, emotion: 'neutral', action: 'none', to: null }
    set({ speaking: line })
    noteSpeech({ who: entry.who, playing: true, to: null })
    try {
      if (actor?.status === 'ready') {
        const take = await actor.prepare(entry.text, 'neutral', true, undefined, entry.audio)
        await actor.perform(take, 'neutral', 'none')
      }
    } finally { noteSpeech({ who: entry.who, playing: false, to: null }) }
  }
  set({ speaking: null })
}

function followForReplay(id: string) {
  store.setDebate({ followed: id, away: false })
}

