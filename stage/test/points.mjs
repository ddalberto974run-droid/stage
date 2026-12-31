// This personal fork: no livliv.ai points, even on a site-named build. The demo stays free; own keys are the default.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { freePort, startVite, testTimeout } from './vite.mjs'

const errors = [], paid = []
let server, browser
try {
  const port = await freePort(); server = await startVite({ port, env: { VITE_STAGE_HOST: 'livliv' } })
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript(() => { localStorage.setItem('livliv-stage:locale', 'zh-Hans'); localStorage.setItem('livliv-stage:coached', '1') })
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) { paid.push(url.pathname); return route.fulfill({ json: { signed_in: true, points: 10 } }) }
    if (url.hostname === '127.0.0.1' || ['blob:', 'data:'].includes(url.protocol)) return route.continue()
    return route.abort()
  })
  const page = await context.newPage(); page.setDefaultTimeout(testTimeout(30000)); page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__stage?.store)
  assert.equal(await page.evaluate(async () => (await import('/src/core/platform.ts')).features.points), false)
  assert.equal(await page.evaluate(async () => (await import('/src/recording.ts')).takeLimit().mark), false)
  assert.equal(await page.evaluate(async () => (await import('/src/recording.ts')).takeLimit().seconds), Infinity)
  await page.evaluate(async () => (await import('/src/shell/ui.ts')).ui.openModels('chat'))
  await page.locator('.settings').waitFor()
  assert.equal(await page.locator('.connect-section.livliv').count(), 0, 'no points switch')
  assert.equal(await page.locator('.account-tab').count(), 0, 'no account tab')
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ ok: true, paid }))
} finally {
  await browser?.close(); server?.kill('SIGTERM')
}
