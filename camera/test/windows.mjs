// The camera end to end on Windows, on a throwaway machine (the windows-installer job in .github/workflows/ci.yml): registered for the computer and for
// one user, listed and opened by 64-bit and 32-bit apps and by Chrome, with Stage sending, not sending, and killed, and
// nothing left after. Every step is written down (out/report.json); it goes on after a failed one and fails at the end.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

if (process.platform !== 'win32' || !process.env.CI) throw new Error('it registers a camera for the whole computer: only on a throwaway Windows machine with CI set')
const NAME = 'LivLiv Stage', ID = '{5B7728FF-7893-4B22-8D32-DB0BC9DC6262}', VIDEO = '{860BB310-5D01-11D0-BD3B-00A0C911CE86}'
const out = resolve('out'), report = [], failed = []
mkdirSync(out, { recursive: true })
const system = join(process.env.SystemRoot, 'System32'), wow = join(process.env.SystemRoot, 'SysWOW64')
const bits = { 64: { dll: resolve('build64/Release/livliv-stage-camera.dll'), probe: resolve('build64/Release/probe.exe'), regsvr: join(system, 'regsvr32.exe') }, 32: { dll: resolve('build32/Release/livliv-stage-camera.dll'), probe: resolve('build32/Release/probe.exe'), regsvr: join(wow, 'regsvr32.exe') } }
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000))
const step = async (name, what) => { try { const got = await what(); report.push({ step: name, ok: true, got }); console.log('ok   ', name, JSON.stringify(got)) } catch (e) { failed.push(name); report.push({ step: name, ok: false, error: String(e?.message ?? e) }); console.log('FAIL ', name, String(e?.message ?? e)) } }
const must = (ok, why) => { if (!ok) throw new Error(typeof why === 'string' ? why : JSON.stringify(why)) }
const json = (text) => { try { return JSON.parse(text) } catch { throw new Error('not JSON: ' + text) } }
const probe = (b, ...args) => { const r = spawnSync(bits[b].probe, args, { encoding: 'utf8', timeout: 60_000 }); return json(r.stdout || `{"error":"exit ${r.status} ${r.signal}"}`) }
const listed = (r) => r.cameras.filter((c) => c.name === NAME).length
const register = (b, ...how) => { const r = spawnSync(bits[b].regsvr, ['/s', ...how, bits[b].dll], { timeout: 60_000 }); must(r.status === 0, `regsvr32 ${b}: exit ${r.status}`) }
const start = (...args) => { const child = spawn(process.execPath, ['test/send.cjs', ...args.map(String)], { stdio: ['ignore', 'pipe', 'inherit'] }); let said = ''; child.stdout.on('data', (d) => { said += d }); child.done = new Promise((r) => child.on('exit', () => r(said.trim()))); return child }
const near = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 12)
const SENT = ['#e03030', '#30c040', '#3050e0', '#f0d030'], FIELD = '#efece6', quarters = (r, want) => must(r.quarters?.length === 4 && r.quarters.every((c, i) => near(c, Array.isArray(want) ? want[i] : want)), r)
const reg = (...args) => spawnSync('reg', args, { encoding: 'utf8' })
const left = () => ['HKLM', 'HKCU'].flatMap((h) => ['/reg:64', '/reg:32'].flatMap((v) => [`${h}\\Software\\Classes\\CLSID\\${ID}`, `${h}\\Software\\Classes\\CLSID\\${VIDEO}\\Instance\\${ID}`].filter((k) => reg('query', k, v).status === 0).map((k) => k + ' ' + v)))
/** as an ordinary app, not as the administrator this machine runs everything as */
async function ordinary(b, ...args) {
  const file = join(out, `ordinary-${b}-${args[0]}.json`), bat = join(out, `ordinary-${b}-${args[0]}.cmd`)
  writeFileSync(bat, `@"${bits[b].probe}" ${args.map((a) => `"${a}"`).join(' ')} > "${file}.part" 2>&1\r\n@move /y "${file}.part" "${file}" > nul\r\n`)
  const r = spawnSync(join(system, 'runas.exe'), ['/trustlevel:0x20000', bat], { encoding: 'utf8' })
  for (let i = 0; i < 60 && !existsSync(file); i++) await wait(.5)
  must(existsSync(file), 'did not run as an ordinary user: ' + r.stdout + r.stderr)
  return json(readFileSync(file, 'utf8'))
}
async function chrome(name) {
  const { chromium } = await import('../../stage/node_modules/playwright-core/index.mjs')
  const browser = await chromium.launch({ channel: 'chrome', args: ['--use-fake-ui-for-media-stream'] })
  try {
    const page = await (await browser.newContext({ permissions: ['camera'] })).newPage(); await page.goto('https://example.com')
    return await page.evaluate(async (name) => {
      const first = await navigator.mediaDevices.getUserMedia({ video: true }).catch((e) => String(e)); if (first.getTracks) first.getTracks().forEach((t) => t.stop())
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'), one = all.find((d) => d.label.startsWith(name))
      if (!one) return { listed: all.map((d) => d.label), first: String(first) }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: one.deviceId }, width: 1920, height: 1080 } }), video = document.createElement('video'); video.muted = true; video.srcObject = stream; await video.play()
      let frames = 0; const count = () => { frames++; video.requestVideoFrameCallback(count) }; video.requestVideoFrameCallback(count); await new Promise((r) => setTimeout(r, 3000))
      const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; const g = c.getContext('2d'); g.drawImage(video, 0, 0)
      const at = (x, y) => '#' + [...g.getImageData(c.width * x, c.height * y, 1, 1).data].slice(0, 3).map((v) => v.toString(16).padStart(2, '0')).join('')
      const settings = stream.getVideoTracks()[0].getSettings(); stream.getTracks().forEach((t) => t.stop())
      return { label: one.label, width: c.width, height: c.height, rate: settings.frameRate, perSecond: +(frames / 3).toFixed(1), quarters: [at(.25, .25), at(.75, .25), at(.25, .75), at(.75, .75)] }
    }, name)
  } finally { await browser.close() }
}

await step('nothing there before', () => { must(left().length === 0, left()); const r = probe(64, 'list'); must(!listed(r), r); return r })

// ---------------------------------------------------------------- for the computer
await step('registered for the computer', () => { register(64); register(32); return left() })
for (const b of [64, 32]) await step(`listed once by a ${b}-bit app`, () => { const r = probe(b, 'list'); must(listed(r) === 1, r); return r.cameras })
const data = (hive) => /FilterData\s+REG_BINARY\s+(\w+)/.exec(reg('query', `${hive}\\Software\\Classes\\CLSID\\${VIDEO}\\Instance\\${ID}`, '/reg:64').stdout)?.[1]
let written; await step('what the system wrote for it', () => { written = data('HKLM'); must(written, 'no FilterData'); writeFileSync(join(out, 'filter-data.txt'), written); return written.length / 2 + ' bytes' })
await step('no one sends: a picture, and no error', () => { const r = probe(64, 'grab', NAME, '2', join(out, 'idle.bmp')); quarters(r, FIELD); must(r.width === 1920 && r.height === 1080 && Math.abs(r.rate - 30) < .1 && r.perSecond > 20, r); return r })
await step('Stage sends: 64-bit and 32-bit at once', async () => {
  const sender = start(9); await wait(1.5)
  const both = await Promise.all([64, 32].map((b) => new Promise((done) => { const c = spawn(bits[b].probe, ['grab', NAME, '4', join(out, `live-${b}.bmp`)]); let s = ''; c.stdout.on('data', (d) => { s += d }); c.on('exit', () => done(json(s))) })))
  for (const r of both) { quarters(r, SENT); must(r.perSecond > 27 && r.perSecond < 33, r) }
  const sent = json(await sender.done); return { both, sent }
})
await step('Stage starts and ends while an app watches', async () => {
  const watch = spawn(bits[64].probe, ['grab', NAME, '9', join(out, 'after.bmp')]); let s = ''; watch.stdout.on('data', (d) => { s += d }); const done = new Promise((r) => watch.on('exit', r))
  await wait(1.5); const sender = json(await start(3).done); must(sender.watched, sender); await done; const r = json(s); quarters(r, FIELD); must(r.longest < 700, r); return { r, sender }
})
await step('Stage is killed while two apps watch, then starts again', async () => {
  const watchers = [1, 2].map(() => { const c = spawn(bits[64].probe, ['grab', NAME, '9']); let s = ''; c.stdout.on('data', (d) => { s += d }); return new Promise((r) => c.on('exit', () => r(json(s)))) })
  await wait(1); await start(2, 'crash').done; await wait(2); const again = start(6); const seen = await Promise.all(watchers); for (const r of seen) quarters(r, SENT); return { seen, again: json(await again.done) }
})
await step('Chrome has it as a camera', async () => { const sender = start(25); await wait(1); try { const r = await chrome(NAME); quarters(r, SENT); must(r.perSecond > 25, r); return r } finally { sender.kill() } })
await step('taken away from the computer', () => { register(64, '/u'); register(32, '/u'); must(left().length === 0, left()); const r = probe(64, 'list'); must(!listed(r), r) })

// ---------------------------------------------------------------- for one user, with no administrator
await step('registered for one user', () => { register(64, '/n', '/i:user'); register(32, '/n', '/i:user'); const now = left(); must(now.length === 4 && now.every((k) => k.startsWith('HKCU')), now); must(data('HKCU') === written, 'its FilterData is not what the system writes: filter/filter-data.inc'); return now })
for (const b of [64, 32]) await step(`one user: listed by an ordinary ${b}-bit app`, async () => { const r = await ordinary(b, 'list'); must(listed(r) === 1, r); return r.cameras })
await step('one user: whether an app run as administrator lists it', () => ({ listed: listed(probe(64, 'list')) }))
await step('one user: an ordinary app has the picture', async () => { const sender = start(12); await wait(1); try { const r = await ordinary(64, 'grab', NAME, '3'); quarters(r, SENT); must(r.perSecond > 27, r); return r } finally { sender.kill() } })
await step('one user: taken away', () => { register(64, '/n', '/u', '/i:user'); register(32, '/n', '/u', '/i:user'); must(left().length === 0, left()) })

writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1))
console.log(failed.length ? `\n${failed.length} failed: ${failed.join('; ')}` : '\nall passed'); process.exit(failed.length ? 1 : 0)
