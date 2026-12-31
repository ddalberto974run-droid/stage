// This fork: the desktop-style page has no livliv.ai points switch and does not default to livliv.ai's text.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { freePort, startVite, testTimeout } from './vite.mjs'

let server, browser
try {
  const port = await freePort(); server = await startVite({ port, env: { VITE_STAGE_HOST: '' } })
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.addInitScript(() => {
    window.livlivDesktop = { version: 'test', platform: 'darwin', requests: {}, onCommand: () => () => {}, hotkeys: { list: async () => [], set: async () => [], enabled: async () => false, enable: async () => [] } }
  })
  const page = await context.newPage(); page.setDefaultTimeout(testTimeout(30000))
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'networkidle' })
  await page.evaluate(async () => (await import('/src/shell/ui.ts')).ui.openModels('chat'))
  await page.locator('.settings').waitFor()
  assert.equal(await page.locator('.connect-section.livliv').count(), 0)
  assert.equal(await page.evaluate(async () => (await import('/src/brain.ts')).livlivNow().text), false)
  console.log('test:app-livliv passed')
} finally {
  await browser?.close(); server?.kill('SIGTERM')
}
