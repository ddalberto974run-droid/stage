// Real playback events: a character's audio or caption actually starts or ends. The speech director counts played
// seconds from these; the camera director cuts on them. One speaker at a time.
export type SpeechCue = {
  who: string | null
  playing: boolean
  to: string | null
  at: number
  human?: boolean
}

const listeners = new Set<(cue: SpeechCue) => void>()
let last: SpeechCue = { who: null, playing: false, to: null, at: 0 }

export const speechNow = () => last
export function onSpeechCue(f: (cue: SpeechCue) => void) { listeners.add(f); return () => { listeners.delete(f) } }

export function noteSpeech(cue: Omit<SpeechCue, 'at'> & { at?: number }) {
  last = { ...cue, at: cue.at ?? (typeof performance !== 'undefined' ? performance.now() : 0) }
  listeners.forEach((f) => f(last))
}
