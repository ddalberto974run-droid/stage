cmake_minimum_required(VERSION 3.20)
project(livliv-stage-camera CXX RC)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
# nothing to install beside it: the C++ runtime is inside
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
add_compile_definitions(UNICODE _UNICODE WIN32 _CRT_SECURE_NO_WARNINGS)

file(GLOB BASE softcam/baseclasses/*.cpp)
add_library(baseclasses STATIC ${BASE})
target_include_directories(baseclasses PUBLIC softcam softcam/baseclasses)
target_compile_options(baseclasses PRIVATE /W3)

add_library(core STATIC softcam/softcamcore/DShowSoftcam.cpp softcam/softcamcore/FrameBuffer.cpp softcam/softcamcore/Misc.cpp softcam/softcamcore/Watchdog.cpp)
target_link_libraries(core PUBLIC baseclasses winmm strmiids)

add_library(livliv-stage-camera SHARED filter/camera.cpp filter/placeholder.cpp filter/camera.rc filter/camera.def)
target_link_libraries(livliv-stage-camera PRIVATE core ole32 oleaut32 advapi32 user32 gdi32)
target_compile_options(livliv-stage-camera PRIVATE /W4 /guard:cf)
target_link_options(livliv-stage-camera PRIVATE /guard:cf /DYNAMICBASE /NXCOMPAT)

# looks for the camera as an app does, and takes frames from it (test/)
add_executable(probe test/probe.cpp)
target_link_libraries(probe PRIVATE baseclasses winmm strmiids ole32 oleaut32 advapi32 user32 gdi32)
