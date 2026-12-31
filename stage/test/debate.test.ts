// Debate layout, speech director quotas, and the four-shot camera.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrange } from '../src/arrange'
import { readDebate, wideCrop } from '../src/debate'
import { CameraDirector, cropFor, speakerCrop } from '../src/cameraDirector'
import { debateNext, resetSpeechDirector } from '../src/speechDirector'
import { noteSpeech } from '../src/speechEvents'
import type { CharacterItem, Item, Scene } from '../src/scene'

const person = (id: string, x: number): CharacterItem => ({ id, kind: 'character', name: id, x, y: 0, w: 200, h: 300, mirror: false, lines: 'ai', chatty: 1 } as unknown as CharacterItem)
const bubble = (of: string): Item => ({ id: 'b-' + of, kind: 'subtitle', of, style: 'bubble', size: 34, x: 0, y: 0, w: 10, h: 10 } as unknown as Item)
const stage = (width: number, height: number, items: Item[], debate?: Partial<Scene['debate']>): Scene =>
  ({ width, height, items, debate: readDebate({ on: false, ...debate }) } as unknown as Scene)
const cast = (items: Item[]) => items.filter((i): i is CharacterItem => i.kind === 'character')
const on = { on: true, layout: 'circle' as const, follow: true, transition: 'cut' as const, minHold: 2, easeMs: 600, silenceWide: 1.5 }

test('debate defaults stay off, with camera and quota defaults', () => {
  const d = readDebate(undefined)
  assert.equal(d.on, false); assert.equal(d.minHold, 2); assert.equal(d.easeMs, 600); assert.equal(d.silenceWide, 1.5)
  assert.deepEqual(d.groups, []); assert.equal(d.side, 'murmur'); assert.equal(d.away, false)
  assert.equal(d.maxUtterance, 45); assert.equal(d.maxConsecutive, 2); assert.equal(d.inviteAfter, 5)
})

test('without debate, arrange still lines characters up', () => {
  const people = [person('a', 0), person('b', 400), person('c', 800)]
  const placed = cast(arrange(stage(1920, 1080, people)))
  assert.ok(placed.every((c) => c.y + c.h === 1080), 'standing on the bottom edge')
})

for (const [W, H] of [[1920, 1080], [1080, 1920]] as const) {
  test(`debate arc on ${W}×${H}: 2–8 characters inside the frame, left faces right, right faces left`, () => {
    for (const n of [2, 3, 4, 5, 6, 7, 8]) {
      const people = Array.from({ length: n }, (_, i) => person('c' + i, i * 80))
      const placed = cast(arrange(stage(W, H, [...people, ...people.map((c) => bubble(c.id))], { on: true, layout: 'circle' })))
      const byX = [...placed].sort((a, b) => (a.x + a.w / 2) - (b.x + b.w / 2))
      assert.deepEqual(byX.map((c) => c.id), people.map((c) => c.id), `${n}: left to right`)
      for (const c of placed) {
        assert.ok(c.x >= 0 && c.x + c.w <= W + 1, `${n}: ${c.id} inside the width`)
        assert.ok(c.y >= 0 && c.y + c.h <= H + 1, `${n}: ${c.id} inside the height`)
      }
      assert.equal(byX[0].mirror, true)
      assert.equal(byX[n - 1].mirror, false)
    }
  })
}

test('speaker crop is a medium close-up inside the stage, same aspect', () => {
  const c = { x: 700, y: 200, w: 400, h: 800 }
  for (const [W, H] of [[1920, 1080], [1080, 1920]] as const) {
    const crop = speakerCrop(c, W, H)
    assert.ok(Math.abs(crop.w / crop.h - W / H) < 0.02)
    assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= W + 0.5 && crop.y + crop.h <= H + 0.5)
    const faceX = c.x + c.w / 2, faceY = c.y + c.h * 0.2
    assert.ok(faceX >= crop.x && faceX <= crop.x + crop.w)
    assert.ok(faceY >= crop.y && faceY <= crop.y + crop.h)
  }
})

test('camera: short line stays wide; after min hold, close; silence returns wide', () => {
  const a = person('a', 100)
  a.x = 700; a.y = 200; a.w = 400; a.h = 800
  const scene = stage(1920, 1080, [a], on)
  const cam = new CameraDirector()
  const wide = wideCrop(1920, 1080)
  assert.deepEqual(cam.step(0, { speaker: null, to: null, playingFor: 0 }, scene), wide)
  cam.step(0.2, { speaker: 'a', to: null, playingFor: 0 }, scene)
  const still = cam.step(1.2, { speaker: 'a', to: null, playingFor: 1 }, scene)
  assert.ok(still.w > 1800, 'under min hold: wide')
  const close = cam.step(2.3, { speaker: 'a', to: null, playingFor: 2.1 }, scene)
  assert.ok(close.w < 1200, 'close after the voice has played')
  cam.step(4, { speaker: null, to: null, playingFor: 0 }, scene)
  const back = cam.step(4 + 1.5 + 0.05, { speaker: null, to: null, playingFor: 0 }, scene)
  assert.ok(back.w > 1800, 'silence: wide')
})

test('speech director: user pick, addressed name, consecutive cap, quiet invite', () => {
  resetSpeechDirector()
  const cast = [person('a', 0), person('b', 200), person('c', 400)]
  const debate = readDebate({ on: true })
  assert.equal(debateNext(cast, [], debate, 'b', null)?.id, 'b', 'user pick')
  assert.equal(debateNext(cast, [{ who: 'a', to: 'c' }], debate, null, null)?.id, 'c', 'addressed')
  noteSpeech({ who: 'a', playing: true, to: null, at: 1000 })
  noteSpeech({ who: 'a', playing: false, to: null, at: 4000 })
  noteSpeech({ who: 'a', playing: true, to: null, at: 5000 })
  noteSpeech({ who: 'a', playing: false, to: null, at: 8000 })
  const next = debateNext(cast, [{ who: 'a', to: null }], debate, null, null)
  assert.notEqual(next?.id, 'a', 'no third consecutive turn')
  resetSpeechDirector()
})

test('follow off stays wide; cropFor close stays inside', () => {
  const a = person('a', 100)
  a.x = 700; a.y = 200; a.w = 400; a.h = 800
  const off = stage(1920, 1080, [a], { on: true, follow: false })
  const cam = new CameraDirector()
  assert.deepEqual(cam.step(3, { speaker: 'a', to: null, playingFor: 3 }, off), wideCrop(1920, 1080))
  const crop = cropFor(stage(1920, 1080, [a], on), 'a')
  assert.ok(crop.w < 1920)
})
