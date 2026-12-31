// Stage's side of the camera, for Node (Node-API: the same build runs in every Electron): the frames go into shared memory,
// where the camera in each app takes them from (softcam/softcamcore/FrameBuffer.cpp).
//   open(width, height, rate)  true: apps now get what is sent. false: the last camera is still being let go by an app, or
//                              another Stage has it: ask again in a moment
//   send(pixels)               a frame, four bytes a pixel (blue, green, red, one unused), top line first
//   watched()                  an app has the camera open
//   close()                    the camera shows its own picture again
#include <node_api.h>
#include <memory>
#include <softcamcore/FrameBuffer.h>

namespace {

std::unique_ptr<softcam::FrameBuffer> camera;
size_t frame = 0;

napi_value truth(napi_env env, bool value) { napi_value v; napi_get_boolean(env, value, &v); return v; }
napi_value refuse(napi_env env, const char* why) { napi_throw_error(env, nullptr, why); return nullptr; }
void shut() { if (camera) { camera->deactivate(); camera.reset(); } }

napi_value open(napi_env env, napi_callback_info info)
{
    size_t n = 3; napi_value args[3]; int32_t w = 0, h = 0; double rate = 0;
    napi_get_cb_info(env, info, &n, args, nullptr, nullptr);
    if (n < 3 || napi_get_value_int32(env, args[0], &w) || napi_get_value_int32(env, args[1], &h) || napi_get_value_double(env, args[2], &rate)) return refuse(env, "open(width, height, rate)");
    if (camera) return truth(env, true);
    auto made = std::make_unique<softcam::FrameBuffer>(softcam::FrameBuffer::create(w, h, (float)rate));
    if (!*made) return truth(env, false);
    camera = std::move(made); frame = (size_t)w * h * 4;
    return truth(env, true);
}
napi_value send(napi_env env, napi_callback_info info)
{
    size_t n = 1, size = 0; napi_value arg; void* pixels = nullptr;
    napi_get_cb_info(env, info, &n, &arg, nullptr, nullptr);
    if (!camera) return truth(env, false);
    bool buffer = false;
    if (n < 1 || napi_is_buffer(env, arg, &buffer) || !buffer || napi_get_buffer_info(env, arg, &pixels, &size) || size != frame) return refuse(env, "send(pixels): not a frame of the size opened");
    camera->writeBGRA(pixels);
    return truth(env, true);
}
napi_value watched(napi_env env, napi_callback_info) { return truth(env, camera && camera->connected()); }
napi_value close(napi_env env, napi_callback_info) { shut(); return truth(env, true); }

napi_value init(napi_env env, napi_value exports)
{
    const napi_property_descriptor all[] = {
        { "open", nullptr, open, nullptr, nullptr, nullptr, napi_enumerable, nullptr }, { "send", nullptr, send, nullptr, nullptr, nullptr, napi_enumerable, nullptr },
        { "watched", nullptr, watched, nullptr, nullptr, nullptr, napi_enumerable, nullptr }, { "close", nullptr, close, nullptr, nullptr, nullptr, napi_enumerable, nullptr },
    };
    napi_define_properties(env, exports, sizeof(all) / sizeof(all[0]), all);
    napi_add_env_cleanup_hook(env, [](void*) { shut(); }, nullptr);
    return exports;
}

} // namespace

NAPI_MODULE(NODE_GYP_MODULE_NAME, init)
