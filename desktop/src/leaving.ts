// The Stage editor asks before it goes while something would be lost: a recording, a video being made, a live session,
// a picture being drawn (stage/src/leaving.ts, its beforeunload). Electron then keeps the window as it is (closing,
// quitting or reloading) unless main lets the page go (will-prevent-unload): mainWindow.ts asks this question, in the
// system's language as the shell's other questions are. Plain Node: mainWindow.ts gives it the locale.

const TEXT = {
  'zh-Hans': { message: '正在录制、做视频、画图或直播，要离开吗？', detail: '离开后它们会停下，还没保存的视频和正在画的图会丢失。', leave: '离开', stay: '留下' },
  'zh-Hant': { message: '正在錄製、製作影片、畫圖或直播，要離開嗎？', detail: '離開後它們會停下，還沒儲存的影片和正在畫的圖會遺失。', leave: '離開', stay: '留下' },
  en: { message: 'Leave while recording, making a video, drawing or live?', detail: 'If you leave, it stops. A video that isn\'t saved yet, or a picture still being drawn, is lost.', leave: 'Leave', stay: 'Stay' },
  ja: { message: '録画、動画の作成、画像の描画、または配信の途中です。離れますか？', detail: '離れると止まり、まだ保存していない動画と、描いている途中の画像は失われます。', leave: '離れる', stay: 'とどまる' },
  fr: { message: 'Quitter pendant un enregistrement, une vidéo, un dessin ou un direct ?', detail: 'Si vous partez, cela s’arrête. Une vidéo pas encore enregistrée, ou une image encore en cours, est perdue.', leave: 'Quitter', stay: 'Rester' },
}

/** the question in the system's language (app.getLocale()): Chinese, Japanese, French, or else English */
export function leaveText(locale: string) {
  const l = locale.toLowerCase()
  return l.startsWith('zh') ? (/hant|tw|hk|mo/.test(l) ? TEXT['zh-Hant'] : TEXT['zh-Hans']) : l.startsWith('ja') ? TEXT.ja : l.startsWith('fr') ? TEXT.fr : TEXT.en
}
