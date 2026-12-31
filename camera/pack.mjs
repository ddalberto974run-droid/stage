// node pack.mjs: what was built here goes where Stage's Windows installer takes it from (desktop/electron-builder.stage.yml)
import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const from = (path) => fileURLToPath(new URL(path, import.meta.url)), to = (path) => from('../desktop/build/stage/camera/' + path)
for (const [side, build] of [['x64', 'build64'], ['x86', 'build32']]) { mkdirSync(to(side), { recursive: true }); copyFileSync(from(build + '/Release/livliv-stage-camera.dll'), to(side + '/livliv-stage-camera.dll')) }
copyFileSync(from('addon/build/Release/stage_camera.node'), to('stage_camera.node'))
