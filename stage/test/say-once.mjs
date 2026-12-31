// This fork never bills a livliv.ai voice by the line: own voices or subtitles only.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { freePort, startVite, testTimeout } from './vite.mjs'

const said = []
let server, browser
try {
  const port = await freePort(); server = await startVite({ port, env: { VITE_STAGE_HOST: 'livliv' } })
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (/\/say$/.test(url.pathname)) { said.push(url.pathname); return route.fulfill({ status: 402, json: { detail: 'points' } }) }
    if (url.hostname === '127.0.0.1' || ['blob:', 'data:'].includes(url.protocol)) return route.continue()
    return route.abort()
  })
  const page = await context.newPage(); page.setDefaultTimeout(testTimeout(30000))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__stage?.store)
  assert.equal(await page.evaluate(async () => (await import('/src/brain.ts')).livlivNow().voice), false)
  assert.deepEqual(said, [])
  console.log(JSON.stringify({ ok: true }))
} finally {
  await browser?.close(); server?.kill('SIGTERM')
}
