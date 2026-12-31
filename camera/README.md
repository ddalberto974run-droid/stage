# Stage's webcam for Windows

A webcam called LivLiv Stage, for apps that take nothing but a camera. In the desktop app it is the 虚拟摄像头 switch under 输出到 OBS, off at first. No OBS and no administrator needed; picture only, no sound.

- `filter/`: the camera, a DirectShow source filter that the other app loads into itself (64-bit and 32-bit). 1920 × 1080, 30 frames a second. While Stage isn't sending it shows Stage's name.
- `addon/`: Stage's side, a Node-API module: `open`, `send`, `watched`, `close`. What draws the picture and registers the camera is in `desktop/src/camera*.ts`.
- `softcam/`: the core both share, from [softcam](https://github.com/tshino/softcam) (MIT, `softcam/LICENSE`) at 35349254, with Microsoft's DirectShow base classes (MIT). Changed here: the names of the shared memory; one fixed size and rate; a picture of its own instead of an error when no one sends, and after the sender goes; a sender that was killed is marked as gone; frames of four bytes a pixel. Both notices are in `desktop/build/stage/camera-notices.txt` and go with every installer.

It is registered for the person who turned it on, and goes when Stage is uninstalled. Turned off it stays in the lists of cameras, with Stage's name for a picture. An app run as administrator doesn't see it.

## Building

On Windows, with Visual Studio's C++ tools and Node:

```
cmake -S . -B build64 -A x64 && cmake --build build64 --config Release
cmake -S . -B build32 -A Win32 && cmake --build build32 --config Release
cd addon && npx node-gyp rebuild && cd ..
node pack.mjs
```

`pack.mjs` puts the three files where the installer takes them from (`desktop/build/stage/camera/`). An installer built without them has no switch.

## Tests

`test/windows.mjs` is the camera by itself, `test/stage.mjs` Stage's installer with the camera inside, from the last release to removing it. Both run on GitHub's Windows machine with every change (`.github/workflows/ci.yml`). `npm run test:camera-stage` in `desktop/` is the app's part with a stand-in for the camera, on a Mac too.

Not tried yet: Zoom, Discord, WeChat, Tencent Meeting and the live-streaming tools; an antivirus or Smart App Control in the way (nothing here is signed).
