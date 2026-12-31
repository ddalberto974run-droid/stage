// The picture of Stage's webcam (camera.ts): the output page (stage/src/Output.tsx, isCamera) drawn into memory, in a window
// that is never shown and has a clock of its own. It draws the characters itself, by the poses the editor sends.
import { BrowserWindow } from 'electron'
import { HEIGHT, RATE, WIDTH } from './camera'
import { APP_ORIGIN } from './config'
import { guard, webPreferences } from './security'

export function cameraPage(frame: (pixels: Buffer) => void, gone: () => void): { close(): void } {
  // Windows makes a window no larger than its screen, seen or not, unless that is its least size: 1024 x 720 on one of 1024 x 768
  const win = new BrowserWindow({ width: WIDTH, height: HEIGHT, minWidth: WIDTH, minHeight: HEIGHT, useContentSize: true, show: false, frame: false, skipTaskbar: true, webPreferences: webPreferences({ offscreen: { deviceScaleFactor: 1 }, backgroundThrottling: false }) })
  const page = win.webContents
  guard(page, 'main', () => {})
  page.setAudioMuted(true); page.setFrameRate(RATE)
  page.on('dom-ready', () => page.setFrameRate(RATE))  // the first page of an app has been seen to go on at 60
  // Windows makes the window a pixel or two larger where the screen's scale is no whole number (1922 x 1081 at 125, 150 and
  // 175 %): the page keeps to its own size at the top left (stage/src/styles.css, .app.camera), and that is cut out
  let small = false
  page.on('paint', (_event, _dirty, image) => { const { width, height } = image.getSize(); if (width >= WIDTH && height >= HEIGHT) frame(image.crop({ x: 0, y: 0, width: WIDTH, height: HEIGHT }).toBitmap()); else if (!small) { small = true; console.error(`[camera] a picture of ${width} x ${height}, less than ${WIDTH} x ${HEIGHT}`) } })
  // whatever ends it but close() below: its page crashed, or never came
  let ended = false
  win.on('closed', () => { if (!ended) { ended = true; gone() } })
  page.on('render-process-gone', () => { if (!win.isDestroyed()) win.destroy() })
  page.on('did-fail-load', (_event, code, _what, _url, main) => { if (main && code !== -3 && !win.isDestroyed()) win.destroy() })
  void win.loadURL(`${APP_ORIGIN}/?output=1&camera=1`).catch(() => {})
  // its page says goodbye (Output.tsx) as it closes
  return { close() { ended = true; if (!win.isDestroyed()) win.close() } }
}
