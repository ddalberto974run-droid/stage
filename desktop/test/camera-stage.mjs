// Stage's own webcam through the real app, with a stand-in for the native module (so on a Mac too): turned on in the output
// panel it draws nothing until an app watches; then its frames come at their full size and rate, a see-through scene on
// green; it stops once nobody watches, is remembered over a restart, and never keeps the app running. The editor minimised in
// Windows, whose page gets a frame a second, doesn't hold it up. The real camera is tried on Windows (camera/test/).
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { _electron as electron } from '../../stage/node_modules/playwright-core/index.mjs'

const root = fileURLToPath(new URL('..', import.meta.url)), work = await mkdtemp(join(tmpdir(), 'stage-camera-')), dir = join(work, 'camera'), errors = [], report = { work }
const executablePath = createRequire(import.meta.url)('electron'), wait = (s) => new Promise((r) => setTimeout(r, s * 1000))
for (const side of ['x64', 'x86']) { await mkdir(join(dir, side), { recursive: true }); await writeFile(join(dir, side, 'livliv-stage-camera.dll'), side) }
await writeFile(join(dir, 'fake.cjs'), `const c = globalThis.fakeCamera = { opened: null, watching: false, frames: 0, last: null, times: [] }
module.exports = { open: (...a) => { c.opened = a; return true }, send: (b) => { c.frames++; c.last = b; c.times.push(performance.now()); return true }, watched: () => c.watching, close: () => { c.opened = null } }`)
const open = async () => {
  const app = await electron.launch({ executablePath, args: [...(process.env.STAGE_TEST_PRELOAD ? ['-r', process.env.STAGE_TEST_PRELOAD] : []), root, '--app=stage', '--user-data=' + join(work, 'profile'), '--api=http://127.0.0.1:9', '--camera-dir=' + dir, '--camera-module=fake.cjs', '--mute', ...(process.env.STAGE_TEST_RESOURCES ? ['--stage-dir=' + process.env.STAGE_TEST_RESOURCES] : [])], timeout: 30000 })
  const page = await app.firstWindow(); page.setDefaultTimeout(20000); page.on('pageerror', (e) => errors.push(e.message))
  const camera = (f, arg) => app.evaluate((_, [f, arg]) => new Function('c', 'arg', 'return (' + f + ')(c, arg)')(globalThis.fakeCamera, arg), [String(f), arg])
  const until = async (what, why) => { for (let i = 0; i < 150; i++) { if (await what()) return; await wait(.1) } await page.screenshot({ path: join(work, 'failed.png') }); assert.fail(why) }
  const windows = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => [w.webContents.getURL().includes('camera=1'), w.isVisible()]))
  return { app, page, camera, until, windows }
}
let now
try {
  now = await open(); let { app, page, camera, until, windows } = now
  await page.evaluate(() => { localStorage.setItem('livliv-stage:locale', 'zh-Hans'); localStorage.setItem('livliv-stage:coached', '1') }); await page.reload()
  await page.locator('.start-page .goal-tile', { hasText: '和角色聊天' }).click(); await page.waitForFunction(() => document.querySelector('canvas.character') && !document.querySelector('.badge'))
  await page.locator('.popover [data-close]:visible').first().click({ timeout: 2000 }).catch(() => {})
  await page.locator('.output-button').click(); const card = page.locator('.webcam'), toggle = card.locator('label.switch')
  await card.getByText('给只能用摄像头的软件用', { exact: false }).waitFor(); await card.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(work, '1 off.png') })
  await toggle.click(); await card.getByText('摄像头选「LivLiv Stage」', { exact: false }).waitFor(); await page.screenshot({ path: join(work, '2 on.png') })
  assert.deepEqual(await camera((c) => [c.opened, c.frames, c.last.length]), [[1920, 1080, 30], 1, 1920 * 1080 * 4]); await wait(1.5)
  assert.equal(await camera((c) => c.frames), 1, 'no one watches: nothing drawn'); assert.deepEqual(await windows(), [[false, true]])

  await camera((c) => { c.watching = true }); await card.getByText('正在使用', { exact: false }).waitFor()
  await until(async () => (await windows()).sort().join() === 'false,true,true,false', 'its page is there, and never shown')
  const colour = (x, y) => camera((c, [x, y]) => { const i = (y * 1920 + x) * 4; return [c.last[i + 2], c.last[i + 1], c.last[i]] }, [x, y])
  /** how much of the picture is neither the paper nor green: the character */
  const drawn = () => camera((c) => { let n = 0; for (let i = 0; i < c.last.length; i += 4 * 97) { const b = c.last[i], g = c.last[i + 1], r = c.last[i + 2]; if (Math.abs(r - g) + Math.abs(g - b) > 40 && !(r < 10 && g > 170 && b < 75)) n++ } return n / (c.last.length / 4 / 97) })
  await until(async () => await drawn() > .05, 'the character never came')
  await camera((c) => { c.times.length = 0 }); await wait(4)
  report.rate = await camera((c) => { const t = c.times, gaps = t.slice(1).map((v, i) => v - t[i]).sort((a, b) => a - b); return { perSecond: +((t.length - 1) / (t.at(-1) - t[0]) * 1000).toFixed(1), 'gap 95%': Math.round(gaps[Math.floor(gaps.length * .95)]), longest: Math.round(gaps.at(-1)) } })
  assert.ok(report.rate.perSecond > 25 && report.rate.perSecond < 33, JSON.stringify(report.rate))
  const save = async (name) => writeFile(join(work, name + '.png'), Buffer.from(await app.evaluate(({ nativeImage }) => nativeImage.createFromBitmap(globalThis.fakeCamera.last, { width: 1920, height: 1080 }).resize({ width: 960 }).toPNG().toString('base64')), 'base64'))
  await save('3 camera'); const before = await colour(20, 20)
  assert.equal(await page.getByText('输出窗口已打开', { exact: true }).count(), 0, 'the webcam is no output window')
  await page.getByRole('button', { name: '透明背景', exact: true }).click(); await until(async () => (await colour(20, 20)).join() === '0,177,64', 'a see-through scene is on green'); await card.getByText('垫上绿色背景', { exact: false }).waitFor()
  await save('4 camera, see-through'); await page.screenshot({ path: join(work, '5 in use.png') }); report.paper = before

  // the main window minimised: Windows gives its page a frame a second (here macOS, which gives it all: so by hand)
  const pictures = (s) => camera(async (c, s) => { const seen = new Set(), from = performance.now(); let last = null; while (performance.now() - from < s * 1000) { if (c.last !== last) { last = c.last; let h = 0; for (let i = 0; i < last.length; i += 4 * 61) h = (h * 31 + last.readUInt32LE(i)) | 0; seen.add(h) } await new Promise((r) => setTimeout(r, 4)) } return +(seen.size / s).toFixed(1) }, s)
  await page.evaluate(() => { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 1000); window.cancelAnimationFrame = (id) => clearTimeout(id) })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.isVisible()).minimize()); await wait(3); report.minimised = await pictures(4)
  assert.ok(report.minimised > 15, `the character stands still with the main window minimised: ${report.minimised} pictures a second`)
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.isMinimized()).restore())

  await camera((c) => { c.watching = false }); await until(async () => (await windows()).length === 1, 'its page stays'); const quiet = await camera((c) => c.frames); await wait(1.2); assert.equal(await camera((c) => c.frames), quiet)
  // remembered; and with its page open, closing the editor leaves nothing behind
  await wait(.8); await app.evaluate(({ app }) => app.quit()).catch(() => {}); await app.waitForEvent('close', { timeout: 10000 }).catch(() => {})
  now = await open(); ({ app, page, camera, until, windows } = now); await page.waitForFunction(() => document.querySelector('canvas.character') && !document.querySelector('.badge'))
  await until(() => camera((c) => !!c.opened), 'not on again after a restart'); await camera((c) => { c.watching = true }); await until(async () => (await windows()).some(([camera]) => camera), 'no page')
  // (closing the last one may bring a new editor on macOS: activate, main.ts)
  await app.evaluate(({ BrowserWindow }) => { const all = BrowserWindow.getAllWindows(); globalThis.were = all.map((w) => w.id); all.find((w) => w.isVisible()).close() })
  await until(async () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().every((w) => !globalThis.were.includes(w.id))).catch(() => true), 'its page outlived the editor')
  assert.equal(JSON.parse(await readFile(join(work, 'profile/settings.json'), 'utf8')).camera, true)
  assert.deepEqual(errors, []); console.log(JSON.stringify({ ok: true, ...report }))
} catch (error) { console.error('artifacts', work, errors); throw error } finally { await now?.app.evaluate(({ app }) => app.exit(0)).catch(() => {}); await now?.app.close().catch(() => {}) }
