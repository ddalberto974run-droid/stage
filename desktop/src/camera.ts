// LivLiv Stage's own webcam (Windows): the apps that take nothing but a camera find one called LivLiv Stage. The camera is
// a small DLL they load themselves (cameraInstall.ts registers it, for this user alone); the frames reach it through shared
// memory, by a native module. The picture is an output page of its own (stage/src/Output.tsx, ?output=1&camera=1) in a
// window nobody sees, 1920 x 1080 and 30 frames a second by its own clock: neither a slow screen nor a window in front holds
// it back. That page is there only while an app has the camera open, so a camera that is on costs next to nothing.
import type { CameraState } from '#protocol/camera'

/** the native side: open is false while another Stage, or an app that hasn't let go of the last one, holds the memory */
export type CameraModule = { open(width: number, height: number, rate: number): boolean; send(pixels: Buffer): boolean; watched(): boolean; close(): void }
export type CameraDeps = {
  native: CameraModule
  register(): Promise<boolean>
  /** opens the page and gives each of its frames, blue green red and one byte unused; close ends it */
  picture(frame: (pixels: Buffer) => void, gone: () => void): { close(): void }
  keep(on: boolean): void
  tell(state: CameraState): void
  times?: Partial<typeof TIMES>
}
export const WIDTH = 1920, HEIGHT = 1080, RATE = 30
/** how often it asks whether an app watches, how long the picture stays after the last one left, how soon a frame is sent
 *  again when nothing on the stage moved (an app may take a silent camera for a broken one), how long the camera is asked for, and how long a
 *  first frame may take (the characters come after it) */
const TIMES = { LOOK: 500, LINGER: 5_000, AGAIN: 100, TRIES: 5_000, COMES: 30_000 }

/** what an app sees until the first frame: Stage's paper colour (stage/src/styles.css) */
function plain() {
  const pixels = Buffer.alloc(WIDTH * HEIGHT * 4)
  for (let i = 0; i < pixels.length; i += 4) pixels.writeUInt32LE(0xffefece6, i)
  return pixels
}

export function cameraHost(deps: CameraDeps) {
  const { native } = deps, { LOOK, LINGER, AGAIN, TRIES, COMES } = { ...TIMES, ...deps.times }
  let state: CameraState = { on: false, watched: false, failed: null }
  const set = (change: Partial<CameraState>) => { const next = { ...state, ...change }; if (JSON.stringify(next) !== JSON.stringify(state)) { state = next; deps.tell(state) } }
  let run = 0, look: NodeJS.Timeout | undefined, again: NodeJS.Timeout | undefined, page: { close(): void } | null = null, last: Buffer | null = null, sent = 0, left = 0, lost = 0, began = 0
  const send = (pixels: Buffer) => { last = pixels; sent = Date.now(); native.send(pixels) }
  function shut() { clearInterval(again); again = undefined; const was = page; page = null; was?.close(); last = null }
  /** its page went (a crash), or gives nothing: once more at the next look, but not for ever */
  function gone() { shut(); if (++lost >= 3) { lost = 0; stop(); deps.keep(false); set({ failed: 'picture' }) } }
  function open(mine: number) {
    left = 0; began = Date.now()
    page = deps.picture((pixels) => { if (mine === run && page) { lost = 0; send(pixels) } }, () => { if (mine === run && page) gone() })
    again = setInterval(() => { if (last && Date.now() - sent >= AGAIN) send(last) }, AGAIN)
  }
  function stop() { run++; clearInterval(look); shut(); native.close(); set({ on: false, watched: false }) }
  return {
    state: () => state,
    async set(on: boolean): Promise<CameraState> {
      if (on === state.on) return state
      deps.keep(on)
      if (!on) { stop(); set({ failed: null }); return state }
      const mine = ++run
      set({ on: true, failed: null })
      if (!(await deps.register().catch(() => false))) { if (mine === run) { stop(); deps.keep(false); set({ failed: 'register' }) } return state }
      for (const until = Date.now() + TRIES; mine === run && !native.open(WIDTH, HEIGHT, RATE);) {
        if (Date.now() > until) { stop(); deps.keep(false); set({ failed: 'busy' }); return state }
        await new Promise((resolve) => setTimeout(resolve, 100))
      }
      if (mine !== run) return state
      native.send(plain())
      look = setInterval(() => {
        const watched = native.watched()
        set({ watched })
        if (watched) { if (!page) open(mine); else if (!last && Date.now() - began >= COMES) gone(); left = 0 }
        else if (page) { left ||= Date.now(); if (Date.now() - left >= LINGER) { shut(); native.send(plain()) } }
      }, LOOK)
      return state
    },
    /** as the app goes; whether it was on is kept */
    close() { run++; clearInterval(look); shut(); native.close() },
  }
}
export type CameraHost = ReturnType<typeof cameraHost>
