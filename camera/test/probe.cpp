// The camera as an app meets it.
//   probe list                        the webcams DirectShow lists: {"cameras": [{"name", "id"}]}
//   probe grab <name> <s> [file.bmp]  opens the first of that name for so many seconds: its size and rate, the frames that
//                                     came, the longest wait for one, the colours in the middle of its four quarters (top
//                                     left, top right, bottom left, bottom right) and the last frame
#include <streams.h>
#include <cstdio>
#include <cwchar>
#include <string>
#include <vector>

CFactoryTemplate g_Templates[1];  // baseclasses/dllentry.cpp asks for them
int g_cTemplates = 0;

namespace {

// {b7bd2a39-5b1b-4f0e-9ab6-9d3a6a2f6d11}
const CLSID CLSID_Sink = { 0xb7bd2a39, 0x5b1b, 0x4f0e, { 0x9a, 0xb6, 0x9d, 0x3a, 0x6a, 0x2f, 0x6d, 0x11 } };

std::string utf8(const wchar_t* text)
{
    std::string out(WideCharToMultiByte(CP_UTF8, 0, text, -1, nullptr, 0, nullptr, nullptr), '\0');
    WideCharToMultiByte(CP_UTF8, 0, text, -1, &out[0], (int)out.size(), nullptr, nullptr);
    out.resize(out.size() - 1);
    std::string safe;
    for (char c : out) { if (c == '"' || c == '\\') safe += '\\'; safe += c; }
    return safe;
}

struct Seen { CCritSec lock; std::vector<BYTE> last; long frames = 0; LARGE_INTEGER first{}, latest{}; double longest = 0; };

class Sink;
// (softcam's copy of the base classes has no CBaseInputPin)
class SinkPin : public CBasePin, public IMemInputPin
{
public:
    SinkPin(CBaseFilter* filter, CCritSec* lock, HRESULT* hr, Seen& seen) : CBasePin(NAME("In"), filter, lock, hr, L"In", PINDIR_INPUT), m_seen(seen) {}
    DECLARE_IUNKNOWN
    STDMETHODIMP NonDelegatingQueryInterface(REFIID id, void** to) override { return id == IID_IMemInputPin ? GetInterface(static_cast<IMemInputPin*>(this), to) : CBasePin::NonDelegatingQueryInterface(id, to); }
    HRESULT CheckMediaType(const CMediaType* t) override { return *t->Type() == MEDIATYPE_Video && *t->Subtype() == MEDIASUBTYPE_RGB24 && *t->FormatType() == FORMAT_VideoInfo ? S_OK : VFW_E_TYPE_NOT_ACCEPTED; }
    STDMETHODIMP BeginFlush() override { return S_OK; }
    STDMETHODIMP EndFlush() override { return S_OK; }
    // the camera brings its own buffers
    STDMETHODIMP GetAllocator(IMemAllocator**) override { return VFW_E_NO_ALLOCATOR; }
    STDMETHODIMP NotifyAllocator(IMemAllocator*, BOOL) override { return S_OK; }
    STDMETHODIMP GetAllocatorRequirements(ALLOCATOR_PROPERTIES*) override { return E_NOTIMPL; }
    STDMETHODIMP ReceiveCanBlock() override { return S_FALSE; }
    STDMETHODIMP ReceiveMultiple(IMediaSample** samples, long n, long* done) override { for (*done = 0; *done < n; (*done)++) Receive(samples[*done]); return S_OK; }
    STDMETHODIMP Receive(IMediaSample* sample) override
    {
        BYTE* data = nullptr; sample->GetPointer(&data);
        LARGE_INTEGER now, frequency; QueryPerformanceCounter(&now); QueryPerformanceFrequency(&frequency);
        CAutoLock hold(&m_seen.lock);
        m_seen.last.assign(data, data + sample->GetActualDataLength());
        if (m_seen.frames++) m_seen.longest = max(m_seen.longest, 1000.0 * (now.QuadPart - m_seen.latest.QuadPart) / frequency.QuadPart); else m_seen.first = now;
        m_seen.latest = now;
        return S_OK;
    }
private:
    Seen& m_seen;
};
class Sink : public CBaseFilter
{
public:
    explicit Sink(Seen& seen) : CBaseFilter(NAME("Sink"), nullptr, &m_lock, CLSID_Sink), m_pin(this, &m_lock, &m_hr, seen) {}
    int GetPinCount() override { return 1; }
    CBasePin* GetPin(int n) override { return n ? nullptr : &m_pin; }
private:
    CCritSec m_lock; HRESULT m_hr = S_OK; SinkPin m_pin;
};

template <typename F> HRESULT cameras(F&& each)
{
    ICreateDevEnum* devices = nullptr; IEnumMoniker* all = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_SystemDeviceEnum, nullptr, CLSCTX_INPROC_SERVER, IID_ICreateDevEnum, (void**)&devices);
    if (FAILED(hr)) return hr;
    hr = devices->CreateClassEnumerator(CLSID_VideoInputDeviceCategory, &all, 0);
    devices->Release();
    if (hr != S_OK) return hr;  // S_FALSE: none at all
    for (IMoniker* one = nullptr; all->Next(1, &one, nullptr) == S_OK; one->Release())
    {
        IPropertyBag* bag = nullptr; VARIANT name; VariantInit(&name); LPOLESTR id = nullptr;
        if (SUCCEEDED(one->BindToStorage(nullptr, nullptr, IID_IPropertyBag, (void**)&bag))) { bag->Read(L"FriendlyName", &name, nullptr); bag->Release(); }
        one->GetDisplayName(nullptr, nullptr, &id);
        each(one, name.vt == VT_BSTR ? name.bstrVal : L"", id ? id : L"");
        CoTaskMemFree(id); VariantClear(&name);
    }
    all->Release();
    return S_OK;
}

int fail(const char* what, HRESULT hr) { std::printf("{\"error\": \"%s\", \"code\": \"0x%08lx\"}\n", what, (unsigned long)hr); return 1; }

int grab(const wchar_t* name, double seconds, const wchar_t* file)
{
    IBaseFilter* camera = nullptr; HRESULT bound = E_FAIL;
    cameras([&](IMoniker* one, const wchar_t* found, const wchar_t*) { if (!camera && !std::wcscmp(found, name)) bound = one->BindToObject(nullptr, nullptr, IID_IBaseFilter, (void**)&camera); });
    if (!camera) return fail("not listed, or it does not open", bound);
    Seen seen; auto* sink = new Sink(seen); sink->AddRef();
    IGraphBuilder* graph = nullptr; IMediaControl* control = nullptr;
    HRESULT hr = CoCreateInstance(CLSID_FilterGraph, nullptr, CLSCTX_INPROC_SERVER, IID_IGraphBuilder, (void**)&graph);
    if (FAILED(hr)) return fail("no graph", hr);
    graph->AddFilter(camera, L"camera"); graph->AddFilter(sink, L"sink");
    IEnumPins* pins = nullptr; IPin* out = nullptr;
    camera->EnumPins(&pins); pins->Next(1, &out, nullptr); pins->Release();
    if (FAILED(hr = graph->ConnectDirect(out, sink->GetPin(0), nullptr))) return fail("does not connect", hr);
    AM_MEDIA_TYPE type; sink->GetPin(0)->ConnectionMediaType(&type);
    const auto* format = reinterpret_cast<VIDEOINFOHEADER*>(type.pbFormat);
    const int w = format->bmiHeader.biWidth, h = format->bmiHeader.biHeight; const double rate = 1e7 / format->AvgTimePerFrame;
    graph->QueryInterface(IID_IMediaControl, (void**)&control);
    if (FAILED(hr = control->Run())) return fail("does not run", hr);
    Sleep((DWORD)(seconds * 1000)); control->Stop();
    CAutoLock hold(&seen.lock);
    LARGE_INTEGER frequency; QueryPerformanceFrequency(&frequency);
    const double lasted = (double)(seen.latest.QuadPart - seen.first.QuadPart) / frequency.QuadPart;
    std::printf("{\"width\": %d, \"height\": %d, \"rate\": %.2f, \"frames\": %ld, \"perSecond\": %.1f, \"longest\": %.0f, \"quarters\": [", w, h, rate, seen.frames, seen.frames > 1 ? (seen.frames - 1) / lasted : 0.0, seen.longest);
    if ((int)seen.last.size() >= w * h * 3) for (int q = 0; q < 4; q++)
    {
        const int x = w / 4 + (q & 1) * w / 2, y = h / 4 + (q >> 1) * h / 2;
        const BYTE* p = &seen.last[(size_t)((h - 1 - y) * w + x) * 3];
        std::printf("%s\"#%02x%02x%02x\"", q ? ", " : "", p[2], p[1], p[0]);
    }
    std::printf("]}\n");
    if (file && !seen.last.empty())
    {
        BITMAPFILEHEADER head{}; head.bfType = 0x4d42; head.bfOffBits = sizeof(head) + sizeof(BITMAPINFOHEADER); head.bfSize = head.bfOffBits + (DWORD)seen.last.size();
        if (FILE* f = _wfopen(file, L"wb")) { fwrite(&head, sizeof(head), 1, f); fwrite(&format->bmiHeader, sizeof(BITMAPINFOHEADER), 1, f); fwrite(seen.last.data(), 1, seen.last.size(), f); fclose(f); }
    }
    return 0;
}

} // namespace

int wmain(int n, wchar_t** args)
{
    CoInitializeEx(nullptr, COINIT_MULTITHREADED);
    if (n >= 4 && !std::wcscmp(args[1], L"grab")) return grab(args[2], _wtof(args[3]), n > 4 ? args[4] : nullptr);
    std::printf("{\"bits\": %d, \"cameras\": [", (int)sizeof(void*) * 8); bool more = false;
    const HRESULT hr = cameras([&](IMoniker*, const wchar_t* name, const wchar_t* id) { std::printf("%s{\"name\": \"%s\", \"id\": \"%s\"}", more ? ", " : "", utf8(name).c_str(), utf8(id).c_str()); more = true; });
    std::printf("], \"code\": \"0x%08lx\"}\n", (unsigned long)hr);
    return 0;
}
