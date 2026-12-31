// What a session may spend: model calls (generations) and time. 持续聊天, AI 直播 and a realtime call count every
// generation against their limit and end there; 对谈 ends after its lines (turnLimit); every timed session ends at its
// minutes (deadline). Limits from settings and the start options are kept within bounds here.
import type { AiriGameConfig } from '../../../protocol/src/airiGame'
import { clock } from './clock'

/** the session made all the model calls it may */
export class GenerationLimit extends Error {}

export type Budget = { generations: number; generationLimit: number }
/** no generation left */
export const spent = (budget: Budget) => budget.generationLimit > 0 && budget.generations >= budget.generationLimit
/** the count with one more generation */
export const counted = (budget: Budget) => ({ generations: budget.generations + 1 })
/** one more generation, or GenerationLimit when none is left: the count to set */
export function spend(budget: Budget) {
  if (spent(budget)) throw new GenerationLimit()
  return counted(budget)
}

/** AI 直播's start options: how long, how many generations, a warm-up line after so many quiet seconds (null:
 *  automatic, warmupNow), subtitles only, and AIRI's window or game */
export type LiveOptions = {
  minutes: number; maxGenerations: number; warmupSeconds: number | null; textOnly: boolean
  airi?: { windowId: string; game?: AiriGameConfig; actorId?: string; shareVision?: boolean }
}
/** AI 直播's options: 0 minutes or 0 generations means no cap; otherwise at least 1. A warm-up of 30, 60 or 120 s,
 *  none, or automatic (null) */
export function liveLimits(options: LiveOptions): LiveOptions {
  const warmup = options.warmupSeconds
  const minutes = Math.round(options.minutes), generations = Math.round(options.maxGenerations)
  return {
    minutes: minutes === 0 ? 0 : Math.max(1, minutes || 30), maxGenerations: generations === 0 ? 0 : Math.max(1, generations || 100),
    warmupSeconds: warmup === null ? null : [30, 60, 120].includes(warmup) ? warmup : 0, textOnly: options.textOnly, airi: options.airi,
  }
}
/** the warm-up in effect: the one chosen, else (automatic) a line every 30 seconds while no chat source (Twitch) is
 *  connected, so a 直播间 without one doesn't sit silent, and none while one is */
export const warmupNow = (seconds: number | null, chatConnected: boolean) => seconds ?? (chatConnected ? 0 : 30)
/** 持续聊天's limits from the stage's talk settings. 0 means no cap. Unset stays 60 minutes and 100 generations. */
export function chatLimits(talk: { chatMinutes?: number; chatGenerations?: number }) {
  const minutes = talk.chatMinutes ?? 60, generations = talk.chatGenerations ?? 100
  return { minutes: minutes === 0 ? 0 : Math.max(1, Math.round(minutes) || 60), generations: generations === 0 ? 0 : Math.max(1, Math.round(generations) || 100) }
}
/** 对谈's line limit as set: 0 means no cap, otherwise at least 1 */
export const lineLimit = (lines: number) => Math.round(lines) === 0 ? Number.POSITIVE_INFINITY : Math.max(1, Math.round(lines) || 1)
/** the lines a 对谈 runs to: a prepared demo always reaches its ending (its script's lines), else the limit set */
export const turnLimit = (demoLines: number | undefined, limit: number) => demoLines ?? limit

/** `end` is called at `until` (milliseconds since the epoch, as Date.now()), at once if that has passed; the function
 *  returned cancels it */
export function deadline(until: number, end: () => void, now: () => number = clock.now) {
  const timer = clock.timeout(end, Math.max(0, until - now()))
  return () => clock.clear(timer)
}

/** AI 直播 rides out a busy or slow service: a failed turn is tried again after these seconds, and the session stops at
 *  LIVE_FAILURES failed turns in a row */
export const RETRY_SECONDS = [5, 15]
export const LIVE_FAILURES = RETRY_SECONDS.length + 1
/** a turn that got no answer (the network down, the service busy or down: errors.ts failureKind 'outage') is tried
 *  again after these seconds instead: about five minutes in all */
export const OUTAGE_SECONDS = [5, 15, 30, 60, 60, 60, 60]
