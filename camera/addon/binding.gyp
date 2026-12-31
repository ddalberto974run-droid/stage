{ "targets": [ {
  "target_name": "stage_camera",
  "sources": [ "camera.cc", "../softcam/softcamcore/FrameBuffer.cpp", "../softcam/softcamcore/Misc.cpp", "../softcam/softcamcore/Watchdog.cpp" ],
  "include_dirs": [ "../softcam" ],
  "defines": [ "NAPI_VERSION=8", "NOMINMAX" ],
  "libraries": [ "winmm.lib" ],
  "msvs_settings": { "VCCLCompilerTool": { "ExceptionHandling": 1, "RuntimeLibrary": 0, "AdditionalOptions": [ "/std:c++17" ] } }
} ] }
