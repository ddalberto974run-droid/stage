// This fork: AIRI still runs a chat on a model of one's own; livliv.ai's text is not the default.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { freePort, startVite, testTimeout } from './vite.mjs'

const asked = []
let server, browser
try {
  const port = await freePort(); server = await startVite({ port })
  const origin = `http://127.0.0.1:${port}`
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await context.addInitScript(() => { localStorage.setItem('livliv-stage:locale', 'zh-Hans'); localStorage.setItem('livliv-stage:coached', '1') })
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/fixture-ai/chat/completions') {
      asked.push(route.request().postDataJSON())
      const sse = 'data: ' + JSON.stringify({ id: 'm', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: '你好。' }, finish_reason: null }] }) + '\n\ndata: ' + JSON.stringify({ id: 'm', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }) + '\n\ndata: [DONE]\n\n'
      if (route.request().postDataJSON()?.stream) return route.fulfill({ contentType: 'text/event-stream', body: sse })
      return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify({ text: '你好。', emotion: 'happy', action: 'none', to: null, look: null }) } }] } })
    }
    if (url.hostname === '127.0.0.1' || ['blob:', 'data:'].includes(url.protocol)) return route.continue()
    return route.abort()
  })
  const page = await context.newPage(); page.setDefaultTimeout(testTimeout(30000))
  await page.goto(origin + '/', { waitUntil: 'networkidle' })
  await page.waitForFunction(() => window.__stage?.store)
  await page.evaluate(async (origin) => {
    const b = await import('/src/brain.ts')
    b.saveBrainConfig({ kind: 'openai', provider: 'custom', base: origin + '/fixture-ai', key: 'test-only', model: 'fixture-model', airi: true })
  }, origin)
  assert.equal(await page.evaluate(async () => (await import('/src/brain.ts')).livlivNow().text), false)
  console.log(JSON.stringify({ ok: true, asked: asked.length }))
} finally {
  await browser?.close(); server?.kill('SIGTERM')
}
