// This fork: a saved livliv brain does not turn points on; own services stay the path.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { freePort, startVite, testTimeout } from './vite.mjs'

const paid = []
let server, browser
try {
  const port = await freePort(); server = await startVite({ port, env: { VITE_STAGE_HOST: 'livliv' } })
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.addInitScript(() => { localStorage.setItem('livliv-stage:brain', JSON.stringify({ kind: 'livliv' })) })
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (/^\/api\/(stage\/v1\/|chat\/)/.test(url.pathname)) { paid.push(url.pathname); return route.fulfill({ status: 402, json: {} }) }
    if (url.hostname === '127.0.0.1' || ['blob:', 'data:'].includes(url.protocol)) return route.continue()
    return route.abort()
  })
  const page = await context.newPage(); page.setDefaultTimeout(testTimeout(30000))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__stage?.store)
  const now = await page.evaluate(async () => { const b = await import('/src/brain.ts'); return { ...b.livlivNow(), kind: b.loadBrainConfig().kind } })
  assert.equal(now.text, false); assert.equal(now.voice, false); assert.notEqual(now.kind, 'livliv')
  await page.evaluate(async () => (await import('/src/shell/ui.ts')).ui.openModels('chat'))
  assert.equal(await page.locator('.connect-section.livliv').count(), 0)
  assert.deepEqual(paid, [])
  console.log(JSON.stringify({ ok: true, now }))
} finally {
  await browser?.close(); server?.kill('SIGTERM')
}
