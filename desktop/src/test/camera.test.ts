import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { CameraState } from '#protocol/camera'
import { cameraHost, HEIGHT, WIDTH } from '../camera'
import { place } from '../cameraInstall'

const QUICK = { LOOK: 20, LINGER: 80, AGAIN: 15, TRIES: 150, COMES: 100 }, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
function made(t: TestContext, o: { busy?: number; registers?: boolean } = {}) {
  const at = { sent: [] as Buffer[], open: false, watched: false, kept: [] as boolean[], told: [] as CameraState[], pages: 0, live: 0, busy: o.busy ?? 0, frame: (_: Buffer) => {}, gone: () => {} }
  const host = cameraHost({
    native: { open: () => { if (at.busy-- > 0) return false; at.open = true; return true }, send: (b) => { assert.ok(at.open); at.sent.push(b); return true }, watched: () => at.watched, close: () => { at.open = false } },
    register: async () => o.registers ?? true, keep: (on) => { at.kept.push(on) }, tell: (s) => { at.told.push(s) }, times: QUICK,
    picture: (frame, gone) => { at.pages++; at.live++; at.frame = frame; at.gone = gone; return { close: () => { at.live-- } } },
  })
  t.after(() => host.close())
  const until = async (what: () => boolean, why: string) => { for (let i = 0; i < 300; i++) { if (what()) return; await wait(5) } assert.fail(why) }
  return { host, at, until }
}

test('on, it is a camera at once, and draws only while an app watches', async (t) => {
  const { host, at, until } = made(t)
  assert.deepEqual(await host.set(true), { on: true, watched: false, failed: null })
  assert.equal(at.sent.length, 1); assert.deepEqual([at.sent[0].length, ...at.sent[0].subarray(0, 4)], [WIDTH * HEIGHT * 4, 0xe6, 0xec, 0xef, 0xff], 'a plain picture, blue first')
  await wait(60); assert.equal(at.pages, 0, 'no one watches: nothing is drawn')
  at.watched = true; await until(() => at.live === 1, 'no picture'); assert.equal(host.state().watched, true)
  const one = Buffer.from('one'); at.frame(one); await wait(60)
  assert.ok(at.sent.filter((b) => b === one).length >= 3, 'a still stage is sent again')
  // left for a moment, it stays; for longer, it goes, and the last frame with it
  at.watched = false; await wait(40); assert.equal(at.live, 1); await until(() => at.live === 0, 'still drawing'); await wait(10); assert.notEqual(at.sent.at(-1), one)
  const late = at.sent.length; at.frame(one); assert.equal(at.sent.length, late, 'a frame of a page that is gone')
  at.watched = true; await until(() => at.live === 1, 'back')
  assert.deepEqual(await host.set(false), { on: false, watched: false, failed: null }); assert.deepEqual([at.live, at.open, at.kept], [0, false, [true, false]])
})
test('a camera an app has not let go of yet is asked for again; one that stays taken, or is refused, is said', async (t) => {
  const soon = made(t, { busy: 1 }); assert.equal((await soon.host.set(true)).on, true)
  const taken = made(t, { busy: 1e9 }); assert.deepEqual(await taken.host.set(true), { on: false, watched: false, failed: 'busy' }); assert.deepEqual(taken.at.kept, [true, false])
  const refused = made(t, { registers: false }); assert.deepEqual(await refused.host.set(true), { on: false, watched: false, failed: 'register' }); assert.equal(refused.at.open, false)
  // turned off while it was still being asked for
  const given = made(t, { busy: 1e9 }), going = given.host.set(true); await wait(20); await given.host.set(false); await going; assert.deepEqual(given.host.state(), { on: false, watched: false, failed: null })
})
test('a picture whose page crashes comes back, but not for ever', async (t) => {
  const { host, at, until } = made(t); await host.set(true); at.watched = true
  await until(() => at.live === 1, 'no picture'); at.live--; at.gone(); await until(() => at.pages === 2, 'not back'); at.frame(Buffer.from('x'))
  for (let n = 2; n < 5; n++) { await until(() => at.pages === n, 'page ' + n); at.gone() }
  await until(() => host.state().failed === 'picture', 'never said'); assert.equal(host.state().on, false)
  // a page that is there and gives nothing is no better
  at.live = at.pages = 0; await host.set(true); await until(() => host.state().failed === 'picture', 'waited for ever'); assert.deepEqual([at.pages, at.live, at.kept.at(-1)], [3, 0, false])
})
test('its files get a folder by what is in them; older ones go', () => {
  const root = mkdtempSync(join(tmpdir(), 'stage-camera-')), from = join(root, 'app'), home = join(root, 'home'), files = { from, home, system: '' }
  const write = (text: string) => { for (const side of ['x64', 'x86']) { mkdirSync(join(from, side), { recursive: true }); writeFileSync(join(from, side, 'livliv-stage-camera.dll'), text + side) } }
  write('one'); const first = place(files); assert.equal(place(files), first); assert.equal(readFileSync(join(first, 'x86', 'livliv-stage-camera.dll'), 'utf8'), 'onex86')
  write('two'); const second = place(files); assert.notEqual(second, first); assert.equal(existsSync(first), false); assert.equal(readdirSync(home).length, 1)
})
