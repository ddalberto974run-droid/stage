import { tr } from '../../i18n'
// A chat with you (和角色聊天): a character answers what you say and then waits for you; it may speak up once after a
// quiet while (proactiveSeconds), and answers an event (in public) or the character you pick: the one named in your
// last line, else one picked freely. It runs within its time (a turn in hand is cut when it is up) and its
// generations (sessions/budget.ts), on AIRI when the one rule says so (sessions/airiBinding.ts).
import { namedIn } from '../../core/names'
import { clock } from '../clock'
import type { Run } from '../run'
import { freely, picked, takePick } from '../speakers'
import type { Env, Policy } from '../runner'

export function chatPolicy(run: Run, env: Env, setup: { until?: number; close(): void }): Policy {
  // your line answered next; your last line is what it answers (an engine that streams); a word of its own after a
  // quiet while, once. With several characters bound, the one an answer turns to may say one line before you are waited for
  let requested = false, replyToOwner = false, followUps = 0, lastReply = 0, nudges = 0
  return {
    kind: 'chat', waitsWhileHeld: true,
    // the record and the cast were opened when it started: a chat begun with nothing said starts with a line
    async open() { requested = !env.state().lines.length; lastReply = clock.now() },
    limits: { until: setup.until, timeUp: 'cut', generations: { again: true } },
    heard(n) { if (n) { requested = true; replyToOwner = true; followUps = 0; nudges = 0 } },
    next() {
      run.event = env.state().scope === 'public' && !(run.bound && replyToOwner) ? env.inbox.take(['external', 'game'])?.event ?? null : null
      if (run.event) requested = true
      if (picked()) requested = true
      if (!requested) {
        env.set({ waitingInput: true })
        env.waitingForYou()
        const seconds = env.talk().proactiveSeconds ?? 0
        const remaining = seconds && nudges < 1 ? lastReply + seconds * 1000 - clock.now() : Infinity
        if (remaining > 0) return { wait: true, ms: Number.isFinite(remaining) ? remaining : undefined }
        requested = true; nudges++
      }
      env.set({ waitingInput: false })
      const pool = env.cast().filter((character) => character.lines === 'ai')
      const lastLine = env.state().lines.findLast((line) => !line.cut && !line.audience)
      const addressedCoStar = !replyToOwner && lastLine && !lastLine.human && lastLine.to
        ? pool.find((character) => character.name === lastLine.to && character.id !== lastLine.who)
        : undefined
      const lastHuman = [...env.state().lines].reverse().find((line) => line.human && !line.audience)
      const named = namedIn(lastHuman?.text ?? '', pool.map((character) => character.name))
      // the event's character, else your explicit pick, else an addressed co-star follow-up, else whom your line names, else one picked freely
      const choice = takePick()
      const speaker = pool.find((character) => character.id === (run.event?.character ?? choice))
        ?? addressedCoStar
        ?? (replyToOwner ? pool.find((character) => named.has(character.name)) : undefined)
        ?? freely(pool.filter((character) => pool.length === 1 || character.id !== lastLine?.who), env.state().lines)
        ?? freely(pool, env.state().lines)
      if (!speaker) throw new Error(tr('舞台上没有已就绪的 AI 角色'))
      return { speak: speaker, viewer: null, replyToOwner }
    },
    after({ said, input }, turn) {
      // cut off by you (you spoke, or skipped): what you say next is answered; cut off otherwise: tried again
      const wasOwnerReply = replyToOwner
      requested = !said && !input
      replyToOwner &&= requested
      if (said && !input && run.bound && wasOwnerReply && followUps < 1) {
        const pool = env.cast().filter((character) => character.lines === 'ai')
        const last = env.state().lines.findLast((line) => !line.cut && !line.human)
        if (pool.length > 1 && last?.who === turn.speak.id && last.to && pool.some((c) => c.name === last.to && c.id !== turn.speak.id)) {
          requested = true
          followUps++
        }
      }
      run.event = null; lastReply = clock.now()
    },
    ended: {
      limit: tr('已达到本次生成次数上限'), failure: (error) => ({ error: error instanceof Error ? error.message : String(error) }),
      reset: { speaking: null, waitingInput: false, engine: undefined }, silence: 'actors',
    },
    close: setup.close,
  }
}
