// Camera director: four shots on the debate stage. WIDE, CLOSE on the voice playing, REACTION on the addressed
// listener, DUO for a back-and-forth. Eyelines and the 180-degree rule keep left looking right and right looking left.
import { readDebate, wideCrop, type Crop, type DebateShot, type DebateStage } from './debate'

type Figure = DebateStage['items'][number]
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const ease = (t: number) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x) }
const lerp = (a: Crop, b: Crop, t: number): Crop => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, w: a.w + (b.w - a.w) * t, h: a.h + (b.h - a.h) * t,
})
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

const figure = (scene: DebateStage, id: string | null | undefined) =>
  id ? scene.items.find((i) => i.kind === 'character' && i.id === id && !i.hidden) : undefined

/** which side of the arc a character stands on, for the eyeline */
export function sideOf(scene: DebateStage, c: Figure): 'left' | 'right' | 'center' {
  const cast = scene.items.filter((i) => i.kind === 'character' && !i.hidden)
  if (cast.length < 2) return 'center'
  const mid = scene.width / 2, x = c.x + c.w / 2
  return x < mid - scene.width * 0.08 ? 'left' : x > mid + scene.width * 0.08 ? 'right' : 'center'
}

/** medium close-up with room on the side the character looks toward (180-degree rule) */
export function speakerCrop(c: Pick<Figure, 'x' | 'y' | 'w' | 'h'>, W: number, H: number, side: 'left' | 'right' | 'center' = 'center'): Crop {
  const aspect = W / H
  const maxW = W * (W >= H ? 0.48 : 0.96)
  let h = Math.min(H, Math.max(c.h * 0.58, H * (H > W ? 0.42 : 0.52)))
  let w = h * aspect
  if (w > maxW) { w = maxW; h = Math.min(H, w / aspect) }
  if (w > W) { w = W; h = w / aspect }
  if (h > H) { h = H; w = h * aspect }
  const faceX = c.x + c.w / 2, faceY = c.y + c.h * 0.2
  const bias = side === 'left' ? 0.38 : side === 'right' ? 0.62 : 0.5
  const x = clamp(faceX - w * bias, 0, W - w)
  const y = clamp(faceY - h * 0.28, 0, H - h)
  return { x, y, w, h }
}

export function duoCrop(a: Figure, b: Figure, W: number, H: number): Crop {
  const left = a.x <= b.x ? a : b, right = a.x <= b.x ? b : a
  const aspect = W / H
  const x0 = Math.min(left.x, right.x), x1 = Math.max(left.x + left.w, right.x + right.w)
  const y0 = Math.min(left.y, right.y)
  let w = Math.min(W, Math.max(x1 - x0 + W * 0.06, H * aspect * 0.55))
  let h = w / aspect
  if (h > H) { h = H; w = h * aspect }
  const x = clamp((x0 + x1) / 2 - w / 2, 0, W - w)
  const y = clamp(y0 - h * 0.04, 0, H - h)
  return { x, y, w, h }
}

export type CameraCue = { speaker: string | null; to: string | null; playingFor: number }

export type ManualShot = { shot: DebateShot; who?: string | null } | null
let manual: ManualShot = null
const manualSubs = new Set<() => void>()
export const cameraManual = () => manual
export function setCameraManual(next: ManualShot) { manual = next; manualSubs.forEach((f) => f()) }
export function onCameraManual(f: () => void) { manualSubs.add(f); return () => { manualSubs.delete(f) } }

/** the followed table, framed together; null when there is only one table or none */
export function groupCrop(scene: DebateStage): Crop | null {
  const debate = readDebate(scene.debate)
  const groups = debate.groups.filter((g) => g.members.length)
  if (groups.length < 2) return null
  const group = groups.find((g) => g.id === debate.followed) ?? groups[0]
  const cast = scene.items.filter((i) => i.kind === 'character' && !i.hidden && group.members.includes(i.id))
  if (!cast.length) return null
  if (cast.length === 1) return speakerCrop(cast[0], scene.width, scene.height, sideOf(scene, cast[0]))
  const left = cast.reduce((a, b) => a.x <= b.x ? a : b), right = cast.reduce((a, b) => a.x + a.w >= b.x + b.w ? a : b)
  return duoCrop(left, right, scene.width, scene.height)
}

export function shotCrop(scene: DebateStage, shot: DebateShot, who: string | null, other: string | null): Crop {
  const W = scene.width, H = scene.height
  if (shot === 'wide') return groupCrop(scene) ?? wideCrop(W, H)
  if (shot === 'duo') {
    const a = figure(scene, who), b = figure(scene, other)
    if (a && b) return duoCrop(a, b, W, H)
  }
  const c = figure(scene, who)
  return c ? speakerCrop(c, W, H, sideOf(scene, c)) : wideCrop(W, H)
}

export function cropFor(scene: DebateStage, who: string | null): Crop {
  const debate = readDebate(scene.debate)
  if (!debate.on || !debate.follow || !who) return wideCrop(scene.width, scene.height)
  return shotCrop(scene, 'close', who, null)
}

/** chooses the shot from playback, then eases the crop. Manual control overrides until released. */
export class CameraDirector {
  shot: DebateShot = 'wide'
  who: string | null = null
  other: string | null = null
  private shotAt = 0
  private silentSince: number | null = 0
  private lastPair: [string, string] | null = null
  private from: Crop | null = null
  private to: Crop | null = null
  private started = 0
  private last: Crop | null = null
  private playStart: number | null = null
  private playWho: string | null = null

  reset() {
    this.shot = 'wide'; this.who = this.other = null; this.shotAt = 0; this.silentSince = 0
    this.lastPair = null; this.from = this.to = this.last = null; this.started = 0
    this.playStart = null; this.playWho = null
  }

  step(t: number, cue: CameraCue, scene: DebateStage): Crop {
    const debate = readDebate(scene.debate)
    const wide = wideCrop(scene.width, scene.height)
    if (!debate.on || (!debate.follow && !manual)) { this.reset(); return wide }
    // a speaker outside the followed table does not steal the shot
    const groups = debate.groups.filter((g) => g.members.length)
    if (groups.length > 1 && cue.speaker) {
      const group = groups.find((g) => g.id === debate.followed) ?? groups[0]
      if (!group.members.includes(cue.speaker)) cue = { ...cue, speaker: null }
    }

    if (cue.speaker && cue.speaker !== this.playWho) { this.playWho = cue.speaker; this.playStart = t }
    if (!cue.speaker) { this.playWho = null; this.playStart = null }
    const playingFor = cue.speaker && this.playStart !== null ? t - this.playStart : 0

    const want = manual ? this.manualWant(scene) : this.autoWant(t, { ...cue, playingFor }, debate, scene)
    const changed = want.shot !== this.shot || want.who !== this.who || want.other !== this.other
    const held = t - this.shotAt + 1e-6 >= debate.minHold
    // a wide shot may leave as soon as a voice has played; any other shot holds for minHold
    if (changed && (manual || held || this.shot === 'wide')) this.take(t, want, scene)
    const target = this.to ?? shotCrop(scene, this.shot, this.who, this.other)
    const cut = debate.transition === 'cut' || debate.easeMs <= 0 || reduced()
    const crop = !this.from || cut ? target : lerp(this.from, target, ease((t - this.started) / (debate.easeMs / 1000)))
    this.last = crop
    return crop
  }

  private manualWant(_scene: DebateStage) {
    const shot = manual!.shot
    const who = manual!.who ?? this.who
    return { shot, who, other: shot === 'duo' ? this.other : null }
  }

  private autoWant(t: number, cue: CameraCue, debate: ReturnType<typeof readDebate>, scene: DebateStage) {
    if (!cue.speaker) {
      if (this.silentSince === null) this.silentSince = t
      if (t - this.silentSince >= debate.silenceWide) return { shot: 'wide' as const, who: null, other: null }
      return { shot: this.shot, who: this.who, other: this.other }
    }
    this.silentSince = null
    // very short lines stay on the wide shot
    if (cue.playingFor < debate.minHold) return { shot: 'wide' as const, who: null, other: null }

    const prev = this.lastPair
    const backAndForth = !!(prev && cue.to && ((prev[0] === cue.speaker && prev[1] === cue.to) || (prev[1] === cue.speaker && prev[0] === cue.to)))
    if (cue.to && figure(scene, cue.to)) this.lastPair = [cue.speaker, cue.to]

    if (backAndForth && cue.to) return { shot: 'duo' as const, who: cue.speaker, other: cue.to }
    // after the close has held, look at the addressed listener
    if (cue.to && figure(scene, cue.to) && this.shot === 'close' && this.who === cue.speaker && t - this.shotAt >= debate.minHold)
      return { shot: 'reaction' as const, who: cue.to, other: cue.speaker }
    return { shot: 'close' as const, who: cue.speaker, other: cue.to }
  }

  private take(t: number, want: { shot: DebateShot; who: string | null; other: string | null }, scene: DebateStage) {
    this.from = this.last ?? shotCrop(scene, this.shot, this.who, this.other)
    this.shot = want.shot; this.who = want.who; this.other = want.other
    this.to = shotCrop(scene, want.shot, want.who, want.other)
    this.started = t; this.shotAt = t
  }
}

/** previous name used by the stage and the recorder */
export { CameraDirector as DebateCamera }
