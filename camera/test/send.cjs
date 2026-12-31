// node test/send.cjs <seconds> [crash]: a picture with a colour in each quarter and a bar that moves, 30 times a second.
// crash: ends without letting go of the camera, as a process that is killed does
const camera = require('../addon/build/Release/stage_camera.node'), W = 1920, H = 1080
const quarters = [[0xe0, 0x30, 0x30], [0x30, 0xc0, 0x40], [0x30, 0x50, 0xe0], [0xf0, 0xd0, 0x30]]  // red, green, blue, yellow
const still = Buffer.alloc(W * H * 4)
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [r, g, b] = quarters[(y >= H / 2 ? 2 : 0) + (x >= W / 2 ? 1 : 0)], i = (y * W + x) * 4; still[i] = b; still[i + 1] = g; still[i + 2] = r; still[i + 3] = 255 }
const from = Date.now(), seconds = Number(process.argv[2]), frame = Buffer.alloc(still.length)
let tries = 0, sent = 0, spent = 0
while (!camera.open(W, H, 30)) { if (++tries > 100) { console.log(JSON.stringify({ error: 'not opened' })); process.exit(1) } Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50) }
const go = setInterval(() => {
  still.copy(frame); const x = (sent * 16) % (W - 40); for (let y = 20; y < 60; y++) frame.fill(255, (y * W + x) * 4, (y * W + x + 40) * 4)
  const t = performance.now(); camera.send(frame); spent += performance.now() - t; sent++
  if (Date.now() - from < seconds * 1000) return
  clearInterval(go); console.log(JSON.stringify({ sent, 'ms a frame': +(spent / sent).toFixed(2), watched: camera.watched(), tries }))
  if (process.argv[3] === 'crash') process.kill(process.pid, 'SIGKILL'); else { camera.close(); process.exit(0) }
}, 1000 / 30)
