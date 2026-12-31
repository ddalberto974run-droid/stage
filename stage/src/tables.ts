// Conversation tables: subsets of the cast, each with a topic. One table keeps the ordinary debate. Several tables
// talk in parallel; while the user is watching, only the followed table is fully audible.
import { readDebate, type DebateGroup } from './debate'
import { store } from './scene'

export type TableLine = { t: number; who: string; name: string; text: string; audio?: string }
export type TableLog = { id: string; lines: TableLine[]; summary: string }

const KEY = 'livliv-stage:tables'
const logs = new Map<string, TableLog>()
const subs = new Set<() => void>()
const changed = () => subs.forEach((f) => f())
export const onTables = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }

function load() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || 'null') as TableLog[] | null
    if (Array.isArray(raw)) for (const log of raw) if (log?.id) logs.set(log.id, { id: log.id, lines: Array.isArray(log.lines) ? log.lines.slice(-400) : [], summary: String(log.summary ?? '') })
  } catch { /* private mode */ }
}
if (typeof localStorage !== 'undefined') load()

function save() {
  try { localStorage.setItem(KEY, JSON.stringify([...logs.values()])) } catch { /* private mode */ }
}

export const tableLogs = () => [...logs.values()]
export const tableLog = (id: string) => logs.get(id) ?? { id, lines: [], summary: '' }

export function noteTableLine(id: string, line: TableLine) {
  const log = logs.get(id) ?? { id, lines: [], summary: '' }
  log.lines.push(line)
  if (log.lines.length > 400) log.lines.splice(0, log.lines.length - 400)
  logs.set(id, log)
  save(); changed()
}

export function setTableSummary(id: string, summary: string) {
  const log = logs.get(id) ?? { id, lines: [], summary: '' }
  log.summary = summary.slice(0, 800)
  logs.set(id, log)
  save(); changed()
}

export function debateGroups() {
  const d = readDebate(store.get().debate)
  return d.on ? d.groups.filter((g) => g.members.length) : []
}

export function groupOf(character: string): DebateGroup | null {
  return debateGroups().find((g) => g.members.includes(character)) ?? null
}

/** followed table: the one chosen, else the one the user is talking into, else the most recently active */
export function followedTable(): DebateGroup | null {
  const groups = debateGroups()
  if (groups.length <= 1) return groups[0] ?? null
  const d = readDebate(store.get().debate)
  return groups.find((g) => g.id === d.followed) ?? groups[0]
}

export function followTable(id: string) {
  const d = readDebate(store.get().debate)
  if (!d.groups.some((g) => g.id === id)) return
  store.setDebate({ followed: id })
  refreshVolumes()
}

export function cycleTable(dir: 1 | -1) {
  const groups = debateGroups()
  if (groups.length < 2) return
  const at = Math.max(0, groups.findIndex((g) => g.id === followedTable()?.id))
  followTable(groups[(at + dir + groups.length) % groups.length].id)
}

/** gain for a character: full on the followed table; murmur or silence on the others while the user is watching */
export function tableGain(character: string) {
  const groups = debateGroups()
  if (groups.length <= 1) return 1
  const d = readDebate(store.get().debate)
  if (d.away) return 1
  const group = groupOf(character)
  if (!group || group.id === followedTable()?.id) return 1
  return d.side === 'pause' ? 0 : d.murmur
}

export function tableHears(character: string) {
  const groups = debateGroups()
  if (groups.length <= 1) return true
  const d = readDebate(store.get().debate)
  if (d.away || d.side !== 'pause') return true
  return groupOf(character)?.id === followedTable()?.id
}

function refreshVolumes() {
  changed()
  // actors re-read gain on the next sync; a store tick is enough for React, volume is applied by the runner
}

export function extractSummary(id: string) {
  const lines = tableLog(id).lines.slice(-8)
  return lines.map((l) => `${l.name}: ${l.text}`).join('\n')
}
