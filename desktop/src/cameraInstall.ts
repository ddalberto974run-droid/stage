// Stage's webcam in Windows (camera.ts): a DLL that other apps load, 64-bit and 32-bit, registered for this user alone, so
// nobody is asked for an administrator. An app that has the camera open holds the file, and an update of Stage could not
// replace it: it is copied to a folder of its own first, one for each version, by what is in it. build/stage/installer.nsh
// takes all of it away with Stage.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { CameraModule } from './camera'

const DLL = 'livliv-stage-camera.dll', SIDES = ['x64', 'x86'] as const
export type CameraFiles = { from: string; home: string; system: string }

/** the native side, or null where this app has none; name: a stand-in's, in development (test/camera-stage.mjs) */
export function cameraModule(from: string, name = 'stage_camera.node'): CameraModule | null {
  const file = join(from, name)
  if (!existsSync(file) || !SIDES.every((side) => existsSync(join(from, side, DLL)))) return null
  try { return require(file) as CameraModule } catch (error) { console.error('[camera]', error); return null }
}

/** puts this version's files in their folder; older ones go, unless an app still holds them (then the next time) */
export function place({ from, home }: CameraFiles): string {
  const hash = createHash('sha256')
  for (const side of SIDES) hash.update(readFileSync(join(from, side, DLL)))
  const name = hash.digest('hex').slice(0, 12), folder = join(home, name)
  for (const side of SIDES) {
    const to = join(folder, side, DLL)
    if (existsSync(to)) continue
    mkdirSync(join(folder, side), { recursive: true })
    copyFileSync(join(from, side, DLL), to + '.part'); renameSync(to + '.part', to)
  }
  for (const other of readdirSync(home)) if (other !== name) try { rmSync(join(home, other), { recursive: true, force: true }) } catch { /* in use */ }
  return folder
}

const run = (file: string, args: string[]) => new Promise<boolean>((done) => {
  const child = spawn(file, args, { windowsHide: true, stdio: 'ignore' }), late = setTimeout(() => { child.kill(); done(false) }, 20_000)
  child.on('error', () => { clearTimeout(late); done(false) }); child.on('exit', (code) => { clearTimeout(late); done(code === 0) })
})
/** each side by the regsvr32 of its own: the 32-bit one is in SysWOW64 */
export async function registerCamera(files: CameraFiles): Promise<boolean> {
  const folder = place(files)
  for (const side of SIDES) if (!(await run(join(files.system, side === 'x64' ? 'System32' : 'SysWOW64', 'regsvr32.exe'), ['/s', '/n', '/i:user', join(folder, side, DLL)]))) return false
  return true
}
