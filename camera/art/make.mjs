// The picture the camera shows while Stage isn't sending: LivLiv Stage's wordmark, for the middle of a plain field
// (filter/placeholder.cpp). node art/make.mjs ..  →  filter/placeholder.bin: width, height, then BGR, top down
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const stage = resolve(process.argv[2]), { chromium } = await import(pathToFileURL(join(stage, 'stage/node_modules/playwright-core/index.mjs')))
const W = 960, H = 240, svg = readFileSync(join(stage, 'stage/public/wordmark.svg'), 'utf8')
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: W, height: H } })
await page.setContent(`<body style="margin:0;background:#efece6;display:grid;place-items:center;height:100vh"><img style="width:760px" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`)
await page.waitForTimeout(300)
const png = (await page.screenshot()).toString('base64')
const rgba = Buffer.from(await page.evaluate(async (png) => { const i = new Image(); i.src = 'data:image/png;base64,' + png; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let s = ''; for (let k = 0; k < d.length; k += 32768) s += String.fromCharCode(...d.subarray(k, k + 32768)); return btoa(s) }, png), 'base64')
const out = Buffer.alloc(8 + W * H * 3); out.writeUInt32LE(W, 0); out.writeUInt32LE(H, 4)
for (let i = 0; i < W * H; i++) { out[8 + i * 3] = rgba[i * 4 + 2]; out[9 + i * 3] = rgba[i * 4 + 1]; out[10 + i * 3] = rgba[i * 4] }
writeFileSync(new URL('../filter/placeholder.bin', import.meta.url), out); writeFileSync(process.argv[3] ?? '/dev/null', Buffer.from(png, 'base64')); await browser.close()
