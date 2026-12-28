// Main-process only. Electron owns the local IOSurface until texture.release().
// Copy only visible BGRA rows, never alignment padding, into a reusable buffer.
#include <node_api.h>
#include <IOSurface/IOSurface.h>
#include <string.h>
#include <sys/socket.h>

static napi_value copy_frame(napi_env env, napi_callback_info info) {
    napi_value args[4], result;
    size_t count = 4, handle_size, capacity;
    void *handle, *pixels;
    IOSurfaceRef surface;
    uint32_t width, height;
    if (napi_get_cb_info(env, info, &count, args, NULL, NULL) != napi_ok || count != 4 ||
        napi_get_buffer_info(env, args[0], &handle, &handle_size) != napi_ok ||
        handle_size != sizeof(surface) ||
        napi_get_buffer_info(env, args[1], &pixels, &capacity) != napi_ok ||
        napi_get_value_uint32(env, args[2], &width) != napi_ok ||
        napi_get_value_uint32(env, args[3], &height) != napi_ok ||
        !width || width > 4096 || !height || height > 4096 || capacity < width * height * 4)
        goto invalid;
    memcpy(&surface, handle, sizeof(surface));
    if (!surface || IOSurfaceGetWidth(surface) < width || IOSurfaceGetHeight(surface) < height ||
        IOSurfaceGetBytesPerElement(surface) != 4 || IOSurfaceGetBytesPerRow(surface) < width * 4 ||
        IOSurfaceLock(surface, kIOSurfaceLockReadOnly, NULL) != 0)
        goto invalid;
    const unsigned char *src = IOSurfaceGetBaseAddress(surface);
    size_t stride = IOSurfaceGetBytesPerRow(surface);
    if (src) {
        for (size_t y = 0; y < height; y++)
            memcpy((unsigned char *)pixels + y * width * 4, src + y * stride, width * 4);
    }
    IOSurfaceUnlock(surface, kIOSurfaceLockReadOnly, NULL);
    if (!src) goto invalid;
    napi_get_undefined(env, &result);
    return result;
invalid:
    napi_throw_error(env, NULL, "Invalid offscreen texture");
    return NULL;
}

// Tune the local stream once. macOS defaults can otherwise split each
// Retina frame into thousands of tiny writes. The default still works.
static napi_value tune(napi_env env, napi_callback_info info) {
    napi_value args[1], result;
    size_t count = 1;
    int32_t fd;
    int capacity = 1024 * 1024;
    if (napi_get_cb_info(env, info, &count, args, NULL, NULL) == napi_ok && count == 1 &&
        napi_get_value_int32(env, args[0], &fd) == napi_ok && fd >= 0)
        setsockopt(fd, SOL_SOCKET, SO_SNDBUF, &capacity, sizeof(capacity));
    napi_get_undefined(env, &result);
    return result;
}

NAPI_MODULE_INIT() {
    (void)exports;
    napi_value copy;
    napi_create_function(env, "copyFrame", NAPI_AUTO_LENGTH, copy_frame, NULL, &copy);
    napi_value configure;
    napi_create_function(env, "tune", NAPI_AUTO_LENGTH, tune, NULL, &configure);
    napi_set_named_property(env, copy, "tune", configure);
    return copy;
}
