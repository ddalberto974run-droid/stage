// This fork: saving a model of one's own is the text path; livliv.ai's text cannot be turned on.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { freePort, startVite, testTimeout } from './vite.mjs'

let server, browser
try {
  const port = await freePort(); server = await startVite({ port, env: { VITE_STAGE_HOST: 'livliv' } })
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage(); page.setDefaultTimeout(testTimeout(30000))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__stage?.store)
  const kind = await page.evaluate(async () => {
    const b = await import('/src/brain.ts')
    b.saveBrainConfig({ kind: 'livliv' })
    return { kind: b.loadBrainConfig().kind, text: b.livlivNow().text }
  })
  assert.equal(kind.text, false)
  assert.notEqual(kind.kind, 'livliv')
  console.log(JSON.stringify({ ok: true, kind }))
} finally {
  await browser?.close(); server?.kill('SIGTERM')
}
