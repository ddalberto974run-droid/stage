// The camera itself: a DirectShow source filter among the video input devices, called LivLiv Stage. The apps that look
// for a webcam load this DLL into themselves; its frames come from Stage through shared memory (softcam/). From softcam's
// src/softcam/softcam.cpp (MIT), with a name and an id of its own and a registration for this user alone.
//
//   regsvr32 /s livliv-stage-camera.dll                 for everybody on this computer (needs an administrator)
//   regsvr32 /s /n /i:user livliv-stage-camera.dll      for this user (no administrator; an app running as one won't see it)
//   … with /u to take it away again. The 32-bit DLL is for 32-bit apps, by the 32-bit regsvr32 (SysWOW64).
#include <windows.h>
#include <olectl.h>
#include <string>
#include <initguid.h>
#include <softcamcore/DShowSoftcam.h>

// {5b7728ff-7893-4b22-8d32-db0bc9dc6262}
DEFINE_GUID(CLSID_StageCamera, 0x5b7728ff, 0x7893, 0x4b22, 0x8d, 0x32, 0xdb, 0x0b, 0xc9, 0xdc, 0x62, 0x62);
#define STAGE_CAMERA_ID L"{5B7728FF-7893-4B22-8D32-DB0BC9DC6262}"
#define VIDEO_INPUTS L"{860BB310-5D01-11D0-BD3B-00A0C911CE86}"  // CLSID_VideoInputDeviceCategory

namespace {

const wchar_t NAME_SHOWN[] = L"LivLiv Stage";

const AMOVIESETUP_MEDIATYPE PIN_TYPES[] = { { &MEDIATYPE_Video, &MEDIASUBTYPE_NULL } };
const AMOVIESETUP_PIN PINS[] = { { const_cast<LPWSTR>(L"Output"), FALSE, TRUE, FALSE, FALSE, &CLSID_NULL, NULL, 1, PIN_TYPES } };
const REGFILTER2 FILTER = { 1, MERIT_DO_NOT_USE, 1, PINS };

CUnknown* WINAPI create(LPUNKNOWN outer, HRESULT* result) { return softcam::Softcam::CreateInstance(outer, CLSID_StageCamera, result); }

template <typename F> HRESULT withMapper(F&& use)
{
    HRESULT began = CoInitialize(nullptr);
    if (FAILED(began) && began != RPC_E_CHANGED_MODE) return began;
    IFilterMapper2* mapper = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_FilterMapper2, nullptr, CLSCTX_INPROC_SERVER, IID_IFilterMapper2, (void**)&mapper);
    if (SUCCEEDED(hr)) { hr = use(mapper); mapper->Release(); }
    if (SUCCEEDED(began)) CoUninitialize();
    return hr;
}

// ---------------------------------------------------------------- for this user alone

// what IFilterMapper2 writes for FILTER, for apps that look at it (the enumerator itself goes by CLSID and FriendlyName).
// It has no way of writing it anywhere but for the whole computer, so this is a copy; test/windows.mjs compares the two
const BYTE FILTER_DATA[] = {
#include "filter-data.inc"
};

LSTATUS put(const std::wstring& key, const wchar_t* name, const wchar_t* text)
{
    return RegSetKeyValueW(HKEY_CURRENT_USER, key.c_str(), name, REG_SZ, text, (DWORD)((wcslen(text) + 1) * sizeof(wchar_t)));
}

// a 32-bit process is given the 32-bit side of these keys by Windows itself
const std::wstring CLASSES = L"Software\\Classes\\CLSID\\";
const std::wstring SERVER = CLASSES + STAGE_CAMERA_ID, INSTANCE = CLASSES + VIDEO_INPUTS + L"\\Instance\\" + STAGE_CAMERA_ID;

HRESULT addForUser()
{
    wchar_t path[MAX_PATH * 4];
    const DWORD n = GetModuleFileNameW(g_hInst, path, ARRAYSIZE(path));
    if (!n || n == ARRAYSIZE(path)) return HRESULT_FROM_WIN32(GetLastError());
    LSTATUS s = put(SERVER, nullptr, NAME_SHOWN);
    if (!s) s = put(SERVER + L"\\InprocServer32", nullptr, path);
    if (!s) s = put(SERVER + L"\\InprocServer32", L"ThreadingModel", L"Both");
    if (!s) s = put(INSTANCE, L"CLSID", STAGE_CAMERA_ID);
    if (!s) s = put(INSTANCE, L"FriendlyName", NAME_SHOWN);
    if (!s) s = RegSetKeyValueW(HKEY_CURRENT_USER, INSTANCE.c_str(), L"FilterData", REG_BINARY, FILTER_DATA, sizeof(FILTER_DATA));
    return HRESULT_FROM_WIN32(s);
}

HRESULT removeForUser()
{
    const LSTATUS a = RegDeleteTreeW(HKEY_CURRENT_USER, SERVER.c_str()), b = RegDeleteTreeW(HKEY_CURRENT_USER, INSTANCE.c_str());
    const LSTATUS s = a && a != ERROR_FILE_NOT_FOUND ? a : b == ERROR_FILE_NOT_FOUND ? ERROR_SUCCESS : b;
    return HRESULT_FROM_WIN32(s);
}

} // namespace

CFactoryTemplate g_Templates[] = { { NAME_SHOWN, &CLSID_StageCamera, &create, NULL, nullptr } };
int g_cTemplates = 1;

STDAPI DllRegisterServer()
{
    const HRESULT hr = AMovieDllRegisterServer2(TRUE);
    if (FAILED(hr)) return hr;
    return withMapper([](IFilterMapper2* mapper) {
        mapper->UnregisterFilter(&CLSID_VideoInputDeviceCategory, 0, CLSID_StageCamera);
        // its instance goes by its id, as for this user alone, so that one app never lists it twice
        return mapper->RegisterFilter(CLSID_StageCamera, NAME_SHOWN, 0, &CLSID_VideoInputDeviceCategory, STAGE_CAMERA_ID, &FILTER);
    });
}

STDAPI DllUnregisterServer()
{
    const HRESULT hr = AMovieDllRegisterServer2(FALSE);
    if (FAILED(hr)) return hr;
    return withMapper([](IFilterMapper2* mapper) { return mapper->UnregisterFilter(&CLSID_VideoInputDeviceCategory, STAGE_CAMERA_ID, CLSID_StageCamera); });
}

STDAPI DllInstall(BOOL install, LPCWSTR how)
{
    if (!how || _wcsicmp(how, L"user")) return E_INVALIDARG;
    return install ? addForUser() : removeForUser();
}

extern "C" BOOL WINAPI DllEntryPoint(HINSTANCE, ULONG, LPVOID);
BOOL APIENTRY DllMain(HANDLE module, DWORD reason, LPVOID reserved) { return DllEntryPoint((HINSTANCE)module, reason, reserved); }
