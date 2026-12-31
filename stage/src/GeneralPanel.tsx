import { PRODUCT } from './core/product'
import { Download, ExternalLink } from 'lucide-react'
import { NetworkPanel } from './NetworkPanel'
import { StageApiPanel } from './StageApiPanel'
import { features } from './core/platform'
import { useScene, participants } from './scene'
import { talk } from './conversation'
import { NeuroPanel } from './NeuroPanel'
import { setAiLabel, useAiLabel } from './aiLabel'
import { QUALITIES, setQuality, useQuality, type Quality } from './quality'
import { LANGUAGES, setLocale, tr, useLocale, type Locale } from './i18n'
import { ResetPreferences } from './ResetPreferences'
import { appUpdate, useAppUpdate } from './appUpdate'
import { SITE } from './host'
import { readDebate } from './debate'
import { store } from './scene'
import { Seg, Switch } from './controls'

/** stage/package.json's version, set by vite.config.ts */
declare const __STAGE_VERSION__: string
const REPO = 'https://github.com/livliv-dev/stage'
const RELEASES = 'https://github.com/livliv-dev/stage/releases/latest'

function DebatePrefs({ debate }: { debate: ReturnType<typeof readDebate> }) {
  return <>
    <Switch label={tr("辩论模式")} on={debate.on} set={(on) => store.setDebate({ on })} hint={tr("台上围成半圆，镜头跟着说话的人；关掉后仍可改回原来的一排")} />
    {debate.on && <>
      <div className="field"><span>{tr("站位")}</span><Seg value={debate.layout} options={[{ id: 'circle' as const, label: '半圆' }, { id: 'line' as const, label: '一排' }]} set={(layout) => store.setDebate({ layout })} /></div>
      <Switch label={tr("镜头跟随说话的人")} on={debate.follow} set={(follow) => store.setDebate({ follow })} hint={tr("没人说话时回到全景；很短的一句不会切镜头")} />
      {debate.follow && <div className="field"><span>{tr("转场")}</span><Seg value={debate.transition} options={[{ id: 'ease' as const, label: '平滑' }, { id: 'cut' as const, label: '切换' }]} set={(transition) => store.setDebate({ transition })} /></div>}
    </>}
  </>
}

export function GeneralPanel({ onDesktop, onResetLayout }: { onDesktop?: () => void; onResetLayout: () => void }) {
  const locale = useLocale(), quality = useQuality(), aiLabel = useAiLabel(), { scene } = useScene(), update = useAppUpdate()
  return <div className="general-panel">
    <section className="general-preferences">
      <label className="general-language"><span>{tr("界面语言")}</span><select className="language-select" value={locale} onChange={(event) => setLocale(event.target.value as Locale)}>{LANGUAGES.map((language) => <option key={language.id} value={language.id}>{language.label}</option>)}</select></label>
      <label className="general-language"><span>{tr("画面质量")}</span><select value={quality} onChange={(event) => setQuality(event.target.value as Quality)}>{QUALITIES.map((q) => <option key={q.id} value={q.id}>{tr(q.label)}</option>)}</select></label>
      {features.host !== 'site' && <><label className="switch"><span>{tr('标出「AI 主播」')}</span><input type="checkbox" checked={aiLabel} onChange={(event) => setAiLabel(event.target.checked)} /><i /></label>
        <p className="hint">{tr('台上有 AI 角色时，在画面左上角标出来，OBS 和录像里也有。有的直播平台要求这样做。')}</p></>}
      <DebatePrefs debate={readDebate(scene.debate)} />
    </section>
    {features.shell ? <>
      <NetworkPanel />
      <StageApiPanel />
      <NeuroPanel characters={participants(scene).filter((character) => character.lines === 'ai' && !character.remote)} onStart={(character) => talk.startChat('public', character)} />
    </> : <section className="desktop-more">
      <h3>{tr("桌面版更多能力")}</h3>
      <p className="hint">{tr("手机与 VMC/OSC 面捕、全局热键、外部控制 API、游戏互动，以及 Ollama / Voicebox 等本机服务。")}</p>
      <div className="row">
        <a className="button" href={RELEASES} target="_blank" rel="noopener noreferrer"><Download size={14} />{tr("下载桌面版")}</a>
        {onDesktop && <button onClick={onDesktop}>{tr("查看网页版与桌面版区别")}</button>}
      </div>
    </section>}
    <ResetPreferences onResetLayout={onResetLayout} />
    <section className="general-about">
      <h3>{tr("关于")}</h3>
      <div className="about-brand"><img src={`${import.meta.env.BASE_URL}${PRODUCT.full}`} alt={PRODUCT.name} style={{ width: PRODUCT.fullWidth }} /><span className="about-version num">v{__STAGE_VERSION__}{!features.shell && ` · ${tr("网页版")}`}</span></div>
      <p>{tr("面捕出镜、AI 互动和朋友同台。")}</p>
      {/* the desktop app's check for a newer release (appUpdate.ts) */}
      {update && <><label className="switch about-updates"><span>{tr("有新版本时提醒我")}</span><input type="checkbox" checked={update.check} onChange={(event) => appUpdate.check(event.target.checked)} /><i /></label>
        <p className="hint">{tr("每天在 GitHub 上看一次有没有新版本，只给出下载页的链接，不会自己下载或安装。")}</p></>}
      <span className="about-player">{tr("由 LivLiv Player 驱动")}</span>
      <p className="about-legal">© LivLiv (livliv.ai)<br />{tr("代码采用 Apache 2.0 许可，精选角色另有自己的许可。")}</p>
      <div className="about-links"><a href={SITE.url} target="_blank" rel="noopener noreferrer">{SITE.name}<ExternalLink size={12} /></a><a href={REPO} target="_blank" rel="noopener noreferrer">{tr("项目源码")}<ExternalLink size={12} /></a><a href={`${REPO}/blob/main/stage/public/characters/LICENSE.md`} target="_blank" rel="noopener noreferrer">{tr("角色许可")}<ExternalLink size={12} /></a><a href={`${import.meta.env.BASE_URL}licenses/THIRD-PARTY-NOTICES.txt`} target="_blank" rel="noopener noreferrer">{tr("第三方许可")}<ExternalLink size={12} /></a><a href="https://github.com/livliv-dev/player" target="_blank" rel="noopener noreferrer">LivLiv Player<ExternalLink size={12} /></a></div>
    </section>
  </div>
}
