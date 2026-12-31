// LivLiv Stage's own webcam, as the desktop app (desktop/src/camera.ts) tells the editor about it.
export type CameraState = {
  /** on: other apps have a webcam called LivLiv Stage; until one opens it nothing is drawn for it */
  on: boolean
  /** an app has it open now */
  watched: boolean
  /** why the last start came to nothing: another Stage has it, Windows would not register it, or its picture didn't come */
  failed: 'busy' | 'register' | 'picture' | null
}
