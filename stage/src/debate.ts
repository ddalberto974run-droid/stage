// Debate mode settings and the arc layout flag. Speech turns live in speechDirector.ts; shots live in
// cameraDirector.ts. Both listen to real playback events (speechEvents.ts).
export type DebateLayout = 'circle' | 'line'
export type DebateTransition = 'ease' | 'cut'
export type DebateShot = 'wide' | 'close' | 'reaction' | 'duo'
export type TableSide = 'murmur' | 'pause'
export type DebateGroup = { id: string; name: string; topic: string; members: string[] }
export type Debate = {
  on: boolean
  layout: DebateLayout
  follow: boolean
  transition: DebateTransition
  /** seconds a shot stays before another may replace it */
  minHold: number
  /** ease length, milliseconds */
  easeMs: number
  /** continuous silence before the wide shot, seconds */
  silenceWide: number
  targetMin: number
  targetMax: number
  maxUtterance: number
  maxConsecutive: number
  fairnessSec: number
  inviteAfter: number
  groups: DebateGroup[]
  followed: string | null
  side: TableSide
  murmur: number
  away: boolean
}
type Figure = { id: string; kind: string; x: number; y: number; w: number; h: number; hidden?: boolean }
export type DebateStage = { width: number; height: number; items: readonly Figure[]; debate?: Debate }

export const DEBATE_OFF: Debate = {
  on: false, layout: 'circle', follow: true, transition: 'ease',
  minHold: 2, easeMs: 600, silenceWide: 1.5,
  targetMin: 15, targetMax: 25, maxUtterance: 45, maxConsecutive: 2, fairnessSec: 300, inviteAfter: 5,
  groups: [], followed: null, side: 'murmur', murmur: 0.08, away: false,
}

const num = (v: unknown, fallback: number, min: number, max: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

export function readDebate(value: unknown): Debate {
  const v = value && typeof value === 'object' ? value as Partial<Debate> : {}
  return {
    on: v.on === true,
    layout: v.layout === 'line' ? 'line' : 'circle',
    follow: v.follow !== false,
    transition: v.transition === 'cut' ? 'cut' : 'ease',
    minHold: num(v.minHold, 2, 0.4, 8),
    easeMs: num(v.easeMs, 600, 0, 2000),
    silenceWide: num(v.silenceWide, 1.5, 0.3, 8),
    targetMin: num(v.targetMin, 15, 3, 40),
    targetMax: num(v.targetMax, 25, 5, 60),
    maxUtterance: num(v.maxUtterance, 45, 8, 120),
    maxConsecutive: Math.round(num(v.maxConsecutive, 2, 1, 6)),
    fairnessSec: num(v.fairnessSec, 300, 30, 1800),
    inviteAfter: Math.round(num(v.inviteAfter, 5, 2, 12)),
    groups: readGroups(v.groups),
    followed: typeof v.followed === 'string' ? v.followed : null,
    side: v.side === 'pause' ? 'pause' : 'murmur',
    murmur: num(v.murmur, 0.08, 0, 0.4),
    away: v.away === true,
  }
}

function readGroups(value: unknown): DebateGroup[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 8).flatMap((g) => {
    if (!g || typeof g !== 'object') return []
    const o = g as Partial<DebateGroup>
    if (typeof o.id !== 'string' || !o.id) return []
    return [{ id: o.id.slice(0, 40), name: String(o.name ?? '').slice(0, 40) || o.id, topic: String(o.topic ?? '').slice(0, 80), members: Array.isArray(o.members) ? o.members.filter((id) => typeof id === 'string').slice(0, 12) : [] }]
  })
}

/** circle when debate is on and the layout says so; otherwise the original line */
export const debateLayout = (s: { debate?: Debate }) => {
  const d = readDebate(s.debate)
  return d.on && d.layout === 'circle' ? 'circle' as const : 'line' as const
}

export type Crop = { x: number; y: number; w: number; h: number }
export const wideCrop = (W: number, H: number): Crop => ({ x: 0, y: 0, w: W, h: H })
export const cropIsWide = (crop: Crop, W: number, H: number) => crop.w >= W - 0.5 && crop.h >= H - 0.5 && crop.x <= 0.5 && crop.y <= 0.5

/** CSS transform of the stage world: origin top-left, zoom so the crop fills the stage */
export function cropTransform(crop: Crop, W: number) {
  const zoom = W / crop.w
  return { zoom, transform: `translate(${-crop.x}px, ${-crop.y}px) scale(${zoom})` }
}

