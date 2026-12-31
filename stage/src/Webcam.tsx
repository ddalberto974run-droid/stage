// Stage's own webcam (the desktop app on Windows; desktop/src/camera.ts), for the apps that take nothing but a camera:
// meetings, chat, some live-streaming tools.
import { useEffect, useState } from 'react'
import type { CameraState } from '../../protocol/src/camera'
import { desktop } from './desktopBridge'
import { tr } from './i18n'

const FAILED: Record<NonNullable<CameraState['failed']>, () => string> = {
  busy: () => tr('摄像头正被另一个 Stage 使用，或刚关掉还没松开，请稍后再试'),
  register: () => tr('Windows 没有装上这个摄像头，可能被杀毒软件拦住了'),
  picture: () => tr('摄像头的画面没有出来，请再试一次'),
}
export function Webcam({ transparent }: { transparent: boolean }) {
  const app = desktop?.camera, [state, setState] = useState<CameraState | null>(null), [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!app) return
    let told = false
    const off = app.onState((now) => { told = true; setState(now) })
    void app.get().then((now) => { if (!told) setState(now) }, () => {})
    return off
  }, [app])
  if (!app || !state) return null
  const turn = async (on: boolean) => { setBusy(true); try { setState(await app.set(on)) } catch { /* what is shown stays */ } finally { setBusy(false) } }
  return <section className="obs-link webcam">
    <label className="switch"><span>{tr('虚拟摄像头')}</span><input type="checkbox" checked={state.on} disabled={busy} onChange={(e) => void turn(e.target.checked)} /><i /></label>
    {state.failed ? <p className="hint error" role="status">{FAILED[state.failed]()}</p>
      : state.watched ? <p className="hint ok" role="status">{tr('正在使用：对方看到的就是现在的镜头')}</p>
        : <p className="hint">{state.on ? tr('已打开。在会议、聊天或直播软件里，摄像头选「LivLiv Stage」。看不到的话，重开一次那个软件') : tr('给只能用摄像头的软件用，比如视频会议。不用装 OBS，只送画面，不送声音')}</p>}
    {state.on && transparent && <p className="hint">{tr('摄像头不能透明，这个镜头会垫上绿色背景')}</p>}
  </section>
}
