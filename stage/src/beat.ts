/** The animation frames the editor's page gets. In Windows a minimised window is given one a second (measured, Electron 45),
 *  while the page still counts as in sight; one minimised in macOS gets all of them. stopped: from fewer than 4 a second
 *  until there are 10 again, over half a second or more */
export class Beat {
  stopped = false
  private since: number
  private n = 0
  constructor(now: number) { this.since = now }
  frame() { this.n++ }
  look(now: number) {
    const s = (now - this.since) / 1000
    if (s < .5) return this.stopped
    const rate = this.n / s
    this.since = now; this.n = 0
    return this.stopped = rate < (this.stopped ? 10 : 4)
  }
}
