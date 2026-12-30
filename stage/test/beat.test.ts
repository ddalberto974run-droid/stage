import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Beat } from '../src/beat.ts'

/** `rate` frames a second for `seconds`, looked at every 33 ms as outputFeed.ts does; when it changed its mind, in s */
function run(beat: Beat, from: number, seconds: number, rate: number) {
  const was = beat.stopped; let next = from + 1000 / rate, changed: number | null = null
  for (let now = from; now < from + seconds * 1000; now += 33) { for (; next <= now; next += 1000 / rate) beat.frame(); if (beat.look(now) !== was && changed === null) changed = (now - from) / 1000; else if (changed !== null) assert.notEqual(beat.stopped, was, 'once') }
  return changed
}
test('a page given a frame a second has stopped within a second, and goes on within one of its frames coming back', () => {
  const beat = new Beat(0); assert.equal(run(beat, 0, 10, 60), null)
  const stopped = run(beat, 10_000, 30, 1); assert.ok(stopped !== null && stopped <= 1.1, String(stopped)); assert.equal(beat.stopped, true)
  const back = run(beat, 40_000, 10, 60); assert.ok(back !== null && back <= 1.1, String(back)); assert.equal(beat.stopped, false)
})
test('a slow page is not a stopped one: a computer short of power is given nothing more to draw', () => {
  for (const rate of [144, 30, 12, 7]) assert.equal(run(new Beat(0), 0, 20, rate), null, rate + ' a second')
})
