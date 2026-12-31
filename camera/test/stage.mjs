// LivLiv Stage itself with its camera, on a throwaway Windows machine (the windows-installer job in .github/workflows/ci.yml):
// the last release updated to this one, the camera turned on, watched by ordinary apps while Stage runs, turned off, after
// Stage is killed and after it is removed. A character on it is not tried here: the machine has no graphics card.
//   node test/stage.mjs <LivLiv-Stage-Setup-x.exe> [the last release's]
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

if (process.platform !== 'win32' || !process.env.CI) throw new Error('it installs and removes LivLiv Stage: only on a throwaway Windows machine with CI set')
const NAME = 'LivLiv Stage', ID = '{5B7728FF-7893-4B22-8D32-DB0BC9DC6262}', VIDEO = '{860BB310-5D01-11D0-BD3B-00A0C911CE86}', [setup, older] = process.argv.slice(2).map((path) => resolve(path)), wants = /Setup-(.+)\.exe$/.exec(setup)?.[1]
const out = resolve('out'), report = [], failed = [], probes = { 64: resolve('build64/Release/probe.exe'), 32: resolve('build32/Release/probe.exe') }
mkdirSync(out, { recursive: true })
const wait = (s) => new Promise((r) => setTimeout(r, s * 1000)), must = (ok, why) => { if (!ok) throw new Error(typeof why === 'string' ? why : JSON.stringify(why)) }
const step = async (name, what) => { try { const got = await what(); report.push({ step: name, ok: true, got }); console.log('ok   ', name, JSON.stringify(got)) } catch (e) { failed.push(name); report.push({ step: name, ok: false, error: String(e?.message ?? e) }); console.log('FAIL ', name, String(e?.message ?? e)) } }
const probe = (b, ...args) => { const r = spawnSync(probes[b], args, { encoding: 'utf8', timeout: 180_000 }); try { return JSON.parse(r.stdout) } catch { return { error: `exit ${r.status} ${r.stdout}` } } }
const listed = (b) => (probe(b, 'list').cameras ?? []).filter((c) => c.name === NAME).length
const near = (a, b) => [1, 3, 5].every((i) => Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)) <= 3)
const until = async (what, why, seconds = 60) => { for (let i = 0; i < seconds * 2; i++) { if (await what()) return i / 2; await wait(.5) } throw new Error(why) }
const reg = (...a) => spawnSync('reg', a, { encoding: 'utf8' }), left = () => ['/reg:64', '/reg:32'].flatMap((v) => [`HKCU\\Software\\Classes\\CLSID\\${ID}`, `HKCU\\Software\\Classes\\CLSID\\${VIDEO}\\Instance\\${ID}`].filter((k) => reg('query', k, v).status === 0).map((k) => k + ' ' + v))
const home = join(process.env.LOCALAPPDATA, 'LivLiv', 'Stage Camera'), PAPER = '#f7f4ef', IDLE = '#efece6', TOKEN = 'a'.repeat(32), file = join(process.env.APPDATA, NAME, 'settings.json')
/** Stage's own answer (its local API): its version, and that its page is up with the settings kept */
const answers = async () => { try { const h = await (await fetch('http://127.0.0.1:21480/api/health', { signal: AbortSignal.timeout(4000) })).json(), r = await fetch('http://127.0.0.1:21480/api/stage/state', { headers: { Authorization: 'Bearer ' + TOKEN }, signal: AbortSignal.timeout(8000) }); return r.status === 200 ? h.version : null } catch { return null } }
/** the whole screen, to see what the editor shows */
const screen = (name) => spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Left, $b.Top, 0, 0, $i.Size); $i.Save('${join(out, name)}', [System.Drawing.Imaging.ImageFormat]::Png)`], { timeout: 30_000 })
const find = (dir, name, deep = 3) => { for (const e of existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : []) { const p = join(dir, e.name); if (e.isFile() && e.name === name) return p; if (e.isDirectory() && deep) { const f = find(p, name, deep - 1); if (f) return f } } return null }
let exe, app
const launch = (...args) => { const env = { ...process.env, ELECTRON_ENABLE_LOGGING: '1' }; app = spawn(exe, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [app.stdout, app.stderr]) s.on('data', (d) => { report.log = ((report.log ?? '') + d).slice(-20000) }) }
const kill = () => spawnSync('taskkill', ['/f', '/t', '/im', 'LivLiv Stage.exe'])

const install = (file) => { const r = spawnSync(file, ['/S'], { timeout: 600_000 }); must(r.status === 0, 'exit ' + r.status); exe = find(join(process.env.LOCALAPPDATA, 'Programs'), 'LivLiv Stage.exe'); must(exe, 'no app') }
const settings = (change) => { mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, JSON.stringify({ ...(existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { format: 4, token: TOKEN, stageApi: { enabled: true, port: 21480 } }), ...change })) }
const up = async () => { launch(); let version; await until(async () => (version = await answers()), 'Stage does not answer', 120); return version }
const again = async (change) => { kill(); await wait(2); settings(change); return up() }

if (older) await step('the last release, started once', async () => { install(older); settings({}); const version = await up(); await wait(3); kill(); await wait(2); return version })
await step('this one, over it: its settings kept, and no camera nobody asked for', async () => { install(setup); if (!older) settings({}); const version = await up(); must(version === wants, version); must(!listed(64) && !left().length, 'a camera nobody asked for'); return version })
await step('turned on, it is there within a minute, without an administrator\'s doing', async () => {
  await again({ camera: true }); const seconds = await until(() => listed(64), 'not listed'); must(listed(32) === 1, 'not in 32-bit apps'); const now = left(); must(now.length === 4 && now.every((k) => k.startsWith('HKCU')), now); return { seconds, files: readdirSync(home) }
})
await step('the stage is what an app sees', async () => { await wait(5); const r = probe(64, 'grab', NAME, '15', join(out, 'stage.bmp')); screen('stage.png'); must(r.quarters?.every((c) => near(c, PAPER)) && r.width === 1920, r); return r })
await step('a 32-bit app too', async () => { const r = probe(32, 'grab', NAME, '12'); must(r.quarters?.every((c) => near(c, PAPER)), r); return r })
await step('turned off: Stage\'s name, and nothing of the stage', async () => { await again({ camera: false }); const r = probe(64, 'grab', NAME, '5', join(out, 'off.bmp')); must(r.quarters?.every((c) => near(c, IDLE)), r); return r })
await step('on again, then Stage is killed: a picture, and no error', async () => { await again({ camera: true }); await wait(5); const on = probe(64, 'grab', NAME, '12'); must(on.quarters?.every((c) => near(c, PAPER)), on); kill(); await wait(2); const r = probe(64, 'grab', NAME, '3', join(out, 'stage-gone.bmp')); must(r.quarters?.every((c) => near(c, IDLE)), r); return r })
await step('removed: nothing left', async () => {
  const un = find(join(process.env.LOCALAPPDATA, 'Programs'), 'Uninstall LivLiv Stage.exe'); must(un, 'no uninstaller'); spawnSync(un, ['/currentuser', '/S'], { timeout: 300_000 })
  await until(() => !existsSync(exe), 'the app stays'); await until(() => !left().length, () => left()); must(!listed(64) && !listed(32), 'still listed'); must(!existsSync(home), 'its files stay: ' + (existsSync(home) ? readdirSync(home) : '')); return 'clean'
})
writeFileSync(join(out, 'stage-report.json'), JSON.stringify(report, null, 1)); writeFileSync(join(out, 'app.log'), report.log ?? '')
console.log(failed.length ? `\n${failed.length} failed: ${failed.join('; ')}` : '\nall passed'); process.exit(failed.length ? 1 : 0)
