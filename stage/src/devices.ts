import { tr } from './i18n'
import { useSyncExternalStore } from 'react'

export type InputSettings = { camera: string; microphone: string }
type SavedInputs = InputSettings & { microphoneChosen?: boolean; recordMic?: boolean }
type Inputs = { settings: InputSettings; devices: MediaDeviceInfo[]; error: string }
const KEY = 'livliv-stage:inputs'
const defaults: InputSettings = { camera: '', microphone: '' }
function restore(): SavedInputs {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || 'null') } }
  catch { return defaults }
}
const saved = restore()
let microphoneChosen = saved.microphoneChosen ?? !!saved.microphone
let recordMic: boolean | undefined = typeof saved.recordMic === 'boolean' ? saved.recordMic : undefined
let state: Inputs = { settings: { camera: saved.camera || '', microphone: saved.microphone || '' }, devices: [], error: '' }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((f) => f())
export const inputs = () => state.settings
export const onInputs = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
export const useInputs = () => useSyncExternalStore(onInputs, () => state)

function persist() {
  const value: SavedInputs = { ...state.settings, ...(microphoneChosen ? { microphoneChosen: true } : {}), ...(recordMic !== undefined ? { recordMic } : {}) }
  try { localStorage.setItem(KEY, JSON.stringify(value)) }
  catch { state = { ...state, error: tr("设备已切换，但无法保存；下次打开需要重新选择") } }
}

/** a loopback input whose name contains BlackHole, preferring the 2-channel device Denis records with */
export function blackHoleInput(devices: readonly Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>[]) {
  const hits = devices.filter((d) => d.kind === 'audioinput' && /blackhole/i.test(d.label) && d.deviceId && d.deviceId !== 'default')
  return hits.find((d) => /2ch/i.test(d.label)) ?? hits[0] ?? null
}

export function labelsReadable(devices: readonly Pick<MediaDeviceInfo, 'kind' | 'label'>[]) {
  return devices.some((d) => d.kind === 'audioinput' && d.label)
}

/** include the recording input: a saved on/off wins; otherwise on only when BlackHole is the chosen input */
export function recordMicDefault(savedChoice: boolean | undefined, blackHoleSelected: boolean) {
  return savedChoice ?? blackHoleSelected
}

export function loopbackCapture(label: string) {
  return /blackhole/i.test(label)
}

function selectedLabel() {
  const id = state.settings.microphone
  return state.devices.find((d) => d.kind === 'audioinput' && d.deviceId === id)?.label ?? ''
}

export function blackHoleSelected() {
  return loopbackCapture(selectedLabel())
}

/** pick BlackHole when its name is readable and the user has not chosen another input */
export function applyBlackHole(devices = state.devices) {
  if (microphoneChosen) return false
  const found = blackHoleInput(devices)
  if (!found || state.settings.microphone === found.deviceId) return !!found
  state = { ...state, settings: { ...state.settings, microphone: found.deviceId } }
  persist()
  emit()
  return true
}

export function setRecordMic(on: boolean) {
  recordMic = on
  persist()
  emit()
}

export function includeMicByDefault() {
  return recordMicDefault(recordMic, blackHoleSelected())
}

/** `chosen`: the user picked this input, so BlackHole is not applied over it later */
export function setInput(change: Partial<InputSettings>, chosen = false) {
  if (change.microphone !== undefined && chosen) microphoneChosen = true
  state = { ...state, settings: { ...state.settings, ...change } }
  persist()
  emit()
}
export function resetInputs() {
  localStorage.removeItem(KEY)
  microphoneChosen = false
  recordMic = undefined
  state = { ...state, settings: { ...defaults }, error: '' }
  applyBlackHole()
  emit()
}

let watching = false
/** the devices, and from then on as they come and go. Not before something asks: listening alone has Chromium start its
 *  audio and camera services, which stay for good */
export async function refreshDevices() {
  if (!watching && navigator.mediaDevices) { watching = true; navigator.mediaDevices.addEventListener('devicechange', () => void refreshDevices()) }
  try { state = { ...state, devices: await navigator.mediaDevices.enumerateDevices(), error: '' } }
  catch (e) { state = { ...state, error: deviceError(tr("设备列表"), e as Error) } }
  applyBlackHole()
  emit()
}

/** read device names when the browser already allows it. Does not prompt: labels stay hidden until a mic permission grant. */
export async function prepareRecordingInput() {
  await refreshDevices()
  if (labelsReadable(state.devices)) return
  try {
    const permission = await navigator.permissions?.query({ name: 'microphone' as PermissionName })
    if (permission?.state === 'granted') await refreshDevices()
  } catch { /* this browser has no microphone permission query: names appear after the next grant */ }
}

export const microphoneConstraints = (): MediaTrackConstraints => ({
  echoCancellation: !blackHoleSelected(), noiseSuppression: !blackHoleSelected(),
  ...(blackHoleSelected() ? { autoGainControl: false } : {}),
  ...(inputs().microphone ? { deviceId: { exact: inputs().microphone } } : {}),
})

export function deviceError(what: string, e: Error) {
  if (e.name === 'NotFoundError' || e.name === 'OverconstrainedError') return tr("找不到{0}，请选择其他设备", what)
  if (e.name === 'NotAllowedError') return tr("{0}权限未开放，请在系统或浏览器设置里允许", what)
  if (e.name === 'NotReadableError') return tr("{0}无法打开，请检查是否被其他程序占用", what)
  return tr("{0}没有打开：{1}", what, e.message)
}
