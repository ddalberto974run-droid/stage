// A whole scene drawn on a 2D canvas, back to front, for a video (render.ts) and a picture of it (scenePicture.ts): the
// two can't come apart.
import type { AnchorSource } from './attachments'
import { imageGeometry } from './attachments'
import { openPath } from './hole'
import { font, paintBackground, paintCharacter, paintImage, paintSubtitle, paintText, subtitleAt, type Spans } from './paint'
import type { Scene } from './scene'
import type { Conv } from './tape'
import type { Live } from './widgetFeed'
import { paintWidget } from './widgetPaint'
import { cropIsWide, type Crop } from './debate'

/** at a moment: each character's canvas as drawn then (none: it isn't there), where its head and hands are, what the
 *  lines and the overlays show; t: seconds on the lines' clock, now: the overlays' clock. clear: a transparent stage
 *  stays transparent (a video has no transparency: green) */
export type Moment = {
  pictures: Map<string, HTMLImageElement>; canvas: (id: string) => HTMLCanvasElement | undefined; parts: (id: string) => AnchorSource | undefined
  conv: Conv; spans: Spans; t: number; live: Live; now: number; clear?: boolean
  /** debate camera: a crop of the stage, same aspect; omitted or wide: the whole stage */
  crop?: Crop
}
export function paintScene(g: CanvasRenderingContext2D, scene: Scene, m: Moment) {
  const crop = m.crop
  if (crop && !cropIsWide(crop, scene.width, scene.height)) {
    g.save()
    g.beginPath(); g.rect(0, 0, scene.width, scene.height); g.clip()
    const z = scene.width / crop.w
    g.scale(z, z); g.translate(-crop.x, -crop.y)
    paintStage(g, scene, m)
    g.restore()
    return
  }
  paintStage(g, scene, m)
}
function paintStage(g: CanvasRenderingContext2D, scene: Scene, m: Moment) {
  if (!m.clear || scene.background !== 'transparent') paintBackground(g, scene.background, scene.width, scene.height, m.pictures)
  for (const it of scene.items) {
    if (it.hidden) continue
    if (it.kind === 'character') { const canvas = m.canvas(it.id); if (canvas) paintCharacter(g, it, canvas) }
    else if (it.kind === 'text') paintText(g, it)
    else if (it.kind === 'image') paintImage(g, it, m.pictures, imageGeometry(it, scene, m.parts), openPath(it, scene.items))
    else if (it.kind === 'widget') { g.save(); g.translate(it.x, it.y); paintWidget(g, it, m.live, m.now, font(), undefined, (p) => m.pictures.get(p.url)); g.restore() }
    else { const s = subtitleAt(it, scene, m.conv, m.spans, m.t); if (s) paintSubtitle(g, it, s, m.t) }
  }
}
