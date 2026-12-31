import { useEffect, useState } from 'react'
import { tr } from './i18n'
import { readDebate } from './debate'
import { useScene, store } from './scene'
import { cycleTable, followTable, onTables, tableLog, tableLogs } from './tables'
import { replayTable, summariseTables, tablesRunning } from './tableRun'
import { useConversation } from './conversation'

export function TableBar() {
  const { scene } = useScene()
  const debate = readDebate(scene.debate)
  const [, bump] = useState(0)
  const conv = useConversation()
  useEffect(() => onTables(() => bump((n) => n + 1)), [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!debate.on || debate.groups.length < 2) return
      if (e.target instanceof HTMLElement && (e.target.closest('input, textarea, select, [contenteditable=true]'))) return
      if (e.key === ']' || e.key === '[') { e.preventDefault(); cycleTable(e.key === ']' ? 1 : -1) }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [debate.on, debate.groups.length])
  if (!debate.on || debate.groups.filter((g) => g.members.length).length < 2) return null
  const followed = debate.followed ?? debate.groups[0]?.id
  return (
    <div className="table-bar" role="tablist" aria-label={tr('各桌')}>
      {debate.groups.filter((g) => g.members.length).map((g) => {
        const log = tableLog(g.id)
        const last = log.lines.at(-1)
        const names = g.members.map((id) => scene.items.find((i) => i.id === id && i.kind === 'character')).filter(Boolean).map((c) => (c as { name: string }).name)
        return (
          <button key={g.id} role="tab" aria-selected={g.id === followed} className={`table-chip${g.id === followed ? ' on' : ''}`} onClick={() => followTable(g.id)}>
            <b>{g.name}</b>
            <span>{g.topic || tr('没有话题')}</span>
            <small>{names.join(' · ')}</small>
            {g.id !== followed && last && <em>{last.name}: {last.text}</em>}
            {g.id === followed && conv.speaking && <em>{conv.speaking.name}: {conv.speaking.text}</em>}
          </button>
        )
      })}
      {debate.away && <button className="table-chip" onClick={() => { store.setDebate({ away: false }); void summariseTables() }}>{tr('回来：各桌摘要')}</button>}
      {tableLogs().some((l) => l.summary) && debate.groups.map((g) => tableLog(g.id).summary && <p key={g.id} className="table-summary"><b>{g.name}</b> {tableLog(g.id).summary}</p>)}
      {!tablesRunning() && debate.groups.some((g) => tableLog(g.id).lines.length > 0) && <button className="table-chip" onClick={() => void replayTable(followed!)}>{tr('重放这一桌')}</button>}
    </div>
  )
}
