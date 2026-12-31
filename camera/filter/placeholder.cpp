// The picture while no one sends: the wordmark (placeholder.bin, art/make.mjs) in the middle of its own background.
#include <windows.h>
#include <cstdint>
#include <cstring>
#include <softcamcore/DShowSoftcam.h>
#include "resource.h"

extern HINSTANCE g_hInst;  // baseclasses/dllentry.cpp

void softcam::drawPlaceholder(uint8_t* dib)
{
    const uint8_t field[3] = { 0xe6, 0xec, 0xef };  // #efece6
    const int stride = CAMERA_WIDTH * 3;            // 5760: a multiple of four
    for (int i = 0; i < CAMERA_WIDTH * CAMERA_HEIGHT; i++) std::memcpy(dib + i * 3, field, 3);
    HRSRC found = FindResourceW(g_hInst, MAKEINTRESOURCEW(IDR_PLACEHOLDER), MAKEINTRESOURCEW(10));  // RT_RCDATA
    HGLOBAL loaded = found ? LoadResource(g_hInst, found) : nullptr;
    const uint8_t* mark = loaded ? static_cast<const uint8_t*>(LockResource(loaded)) : nullptr;
    if (!mark) return;
    const int w = *reinterpret_cast<const int32_t*>(mark), h = *reinterpret_cast<const int32_t*>(mark + 4);
    if (w < 1 || h < 1 || w > CAMERA_WIDTH || h > CAMERA_HEIGHT || SizeofResource(g_hInst, found) < 8u + 3u * w * h) return;
    const int left = (CAMERA_WIDTH - w) / 2, top = (CAMERA_HEIGHT - h) / 2;
    for (int y = 0; y < h; y++) std::memcpy(dib + (CAMERA_HEIGHT - 1 - top - y) * stride + left * 3, mark + 8 + y * w * 3, w * 3);
}
