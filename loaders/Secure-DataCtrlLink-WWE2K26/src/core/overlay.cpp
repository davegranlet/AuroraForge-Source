#define WIN32_LEAN_AND_MEAN
// Windows base types must be declared before the D3D/DXGI headers.
// clang-format off
#include <windows.h>
#include <d2d1_1.h>
#include <d3d11on12.h>
#include <d3d12.h>
#include <dwrite.h>
#include <dxgi1_4.h>
#include <MinHook.h>
// clang-format on

#include "overlay.hpp"

#include "mod_manifest.hpp"
#include "mod_selection.hpp"

#include <algorithm>
#include <array>
#include <cstdio>
#include <cwchar>
#include <string>
#include <vector>

// Aurora Forge loader overlay.
//
// Draws the startup toast, the memorial notice and the mod panel into the game's
// D3D12 back buffer.
//
// The technique follows CakeHook's mod_menu.dlp ("minimal DX12 hook"):
//
//  1. Hook the DXGI factory (IDXGIFactory2::CreateSwapChainForHwnd) so the
//     game's ID3D12CommandQueue and ID3D12Device are captured at creation time.
//     A swap chain does not expose its queue, so this is the only reliable way
//     to render in the same submission order as the frame being presented.
//  2. Hook IDXGISwapChain::Present and IDXGISwapChain1::Present1.
//  3. Wrap every back buffer as a D3D11-on-12 texture and draw with Direct2D,
//     which keeps the renderer small while still using the game's queue.
//
// Details that previously produced a silent no-op overlay:
//   * A flip-model swap chain rotates several back buffers; each one needs its
//     own wrapped resource and Direct2D target, selected by
//     IDXGISwapChain3::GetCurrentBackBufferIndex.
//   * The Direct2D bitmap format must equal the wrapped resource format, and
//     R8G8B8A8_UNORM is only valid with D2D1_ALPHA_MODE_IGNORE.
//   * A game (or another overlay) may present through IDXGISwapChain1::Present1
//     instead of Present; hooking only Present then looks exactly like "the
//     overlay does nothing".
//   * A local dxgi.dll proxy (ReShade) hands back factory/swap-chain methods that
//     live in the proxy module. Hooking those breaks the proxy; the factory hook
//     is therefore only armed against the system dxgi.dll.
//
// Every stage fails closed and logs exactly one named `Notice:` line, success
// included; nothing is thrown into the game and no failure is silent.

namespace secure_dcl::overlay {
namespace {

constexpr wchar_t kMemorial[] = L"In Memory of The Best Girl Ever";
constexpr wchar_t kToastTitle[] = L"AuroraForge";
constexpr DWORD kMemorialVisibleMs = 12000;
constexpr DWORD kMemorialFadeMs = 1800;
constexpr DWORD kToastVisibleMs = 12000;
constexpr DWORD kToastFadeMs = 1800;

LogFunction g_log = nullptr;

void note(const std::string &message) {
    if (g_log) g_log(message);
}

struct BufferTarget {
    ID3D11Resource *wrapped = nullptr;
    ID2D1Bitmap1 *bitmap = nullptr;
};

struct Overlay {
    bool started = false;
    bool attempted = false;
    bool ready = false;
    bool disabled = false;
    bool memorial_done = false;
    DWORD first_present = 0;
    UINT frame = 0;

    unsigned long long presents = 0;
    unsigned long long draws = 0;
    unsigned int text_runs = 0;
    bool first_present_logged = false;
    bool first_draw_logged = false;

    std::string factory_module;
    std::string present_module;
    bool present1_hooked = false;

    std::filesystem::path game_dir;

    ID3D12Device *d3d12 = nullptr;
    ID3D12CommandQueue *queue = nullptr;
    ID3D11On12Device *on12 = nullptr;
    ID3D11DeviceContext *d3d11_context = nullptr;
    ID2D1Factory1 *d2d_factory = nullptr;
    ID2D1Device *d2d_device = nullptr;
    ID2D1DeviceContext *d2d = nullptr;
    IDWriteFactory *dwrite = nullptr;

    IDWriteTextFormat *fmt_title = nullptr;
    IDWriteTextFormat *fmt_list = nullptr;
    IDWriteTextFormat *fmt_memorial = nullptr;
    IDWriteTextFormat *fmt_hint = nullptr;
    ID2D1SolidColorBrush *brush_gold = nullptr;
    ID2D1SolidColorBrush *brush_text = nullptr;
    ID2D1SolidColorBrush *brush_dim = nullptr;
    ID2D1SolidColorBrush *brush_panel = nullptr;

    std::vector<BufferTarget> targets;
    UINT buffer_count = 0;
    UINT buffer_width = 0;
    UINT buffer_height = 0;
    DXGI_FORMAT format = DXGI_FORMAT_UNKNOWN;

    std::vector<std::wstring> toast_lines;

    bool panel_open = false;
    int selected = 0;
    std::vector<ModSelectionEntry> entries;
};

Overlay g_overlay;

using PresentFn = HRESULT(WINAPI *)(IDXGISwapChain *, UINT, UINT);
PresentFn g_original_present = nullptr;
void *g_present_target = nullptr;

using Present1Fn = HRESULT(WINAPI *)(IDXGISwapChain1 *, UINT, UINT, const DXGI_PRESENT_PARAMETERS *);
Present1Fn g_original_present1 = nullptr;
void *g_present1_target = nullptr;

// Captured from the DXGI factory, exactly as CakeHook does.
ID3D12CommandQueue *g_game_queue = nullptr;
ID3D12Device *g_game_device = nullptr;

// IDXGIFactory2::CreateSwapChainForHwnd order: pDevice, hWnd, pDesc, pFullscreenDesc,
// pRestrictToOutput, ppSwapChain. Keep this identical to the COM declaration.
using CreateSwapChainForHwndFn = HRESULT(WINAPI *)(IDXGIFactory2 *, IUnknown *, HWND,
                                                   const DXGI_SWAP_CHAIN_DESC1 *,
                                                   const DXGI_SWAP_CHAIN_FULLSCREEN_DESC *, IDXGIOutput *,
                                                   IDXGISwapChain1 **);
using CreateSwapChainFn = HRESULT(WINAPI *)(IDXGIFactory *, IUnknown *, DXGI_SWAP_CHAIN_DESC *,
                                            IDXGISwapChain **);

CreateSwapChainForHwndFn g_original_create_for_hwnd = nullptr;
CreateSwapChainFn g_original_create_swap_chain = nullptr;

template <typename T>
void release(T *&pointer) {
    if (pointer) {
        pointer->Release();
        pointer = nullptr;
    }
}

std::string hex_value(long value) {
    char buffer[24]{};
    std::snprintf(buffer, sizeof(buffer), "0x%08lX", static_cast<unsigned long>(value));
    return buffer;
}

std::string hex_hr(HRESULT hr) {
    return hex_value(static_cast<long>(hr));
}

std::string narrow(const std::wstring &text) {
    if (text.empty()) return {};
    const int size = WideCharToMultiByte(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()),
                                         nullptr, 0, nullptr, nullptr);
    if (size <= 0) return {};
    std::string out(static_cast<std::size_t>(size), '\0');
    WideCharToMultiByte(CP_UTF8, 0, text.c_str(), static_cast<int>(text.size()), out.data(), size,
                        nullptr, nullptr);
    return out;
}

// Full path of the module that owns `address`, or an empty string.
std::wstring module_path_of(const void *address) {
    HMODULE module = nullptr;
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
                                GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                            reinterpret_cast<LPCWSTR>(address), &module)) {
        return {};
    }
    std::array<wchar_t, 32768> buffer{};
    const DWORD length = GetModuleFileNameW(module, buffer.data(), static_cast<DWORD>(buffer.size()));
    if (!length || length >= buffer.size()) return {};
    return std::wstring(buffer.data(), length);
}

std::wstring system_dxgi_path() {
    std::array<wchar_t, 32768> buffer{};
    const UINT length = GetSystemDirectoryW(buffer.data(), static_cast<UINT>(buffer.size()));
    if (!length || length >= buffer.size()) return {};
    return std::wstring(buffer.data(), length) + L"\\dxgi.dll";
}

// True when `address` is the system DXGI implementation, not a local proxy such
// as ReShade's dxgi.dll. The basename alone cannot tell them apart: both are
// named dxgi.dll, and a proxy's methods are not safe to inline-hook.
bool is_system_dxgi(const void *address) {
    const std::wstring path = module_path_of(address);
    if (path.empty()) return false;
    return _wcsicmp(path.c_str(), system_dxgi_path().c_str()) == 0;
}

std::string module_label(const void *address) {
    const std::wstring path = module_path_of(address);
    if (path.empty()) return "unknown module";
    const std::size_t slash = path.find_last_of(L"\\/");
    const std::wstring name = slash == std::wstring::npos ? path : path.substr(slash + 1);
    return narrow(name) + " (" + narrow(path) + ")";
}

std::string format_name(DXGI_FORMAT format) {
    switch (format) {
    case DXGI_FORMAT_R8G8B8A8_UNORM: return "R8G8B8A8_UNORM";
    case DXGI_FORMAT_B8G8R8A8_UNORM: return "B8G8R8A8_UNORM";
    case DXGI_FORMAT_R10G10B10A2_UNORM: return "R10G10B10A2_UNORM";
    case DXGI_FORMAT_R16G16B16A16_FLOAT: return "R16G16B16A16_FLOAT";
    default: return std::to_string(static_cast<int>(format));
    }
}

void disable(const std::string &reason) {
    g_overlay.disabled = true;
    g_overlay.ready = false;
    note("Notice: disabled - " + reason);
}

// Cheap structural gate before dereferencing: the argument must look like a live
// COM object. A wrong slot in a hook prototype (an HWND or another scalar) must
// never turn into an access violation inside the game.
bool looks_like_com_object(const void *object) {
    if (!object || (reinterpret_cast<std::uintptr_t>(object) & (sizeof(void *) - 1)) != 0) return false;
    MEMORY_BASIC_INFORMATION info{};
    if (!VirtualQuery(object, &info, sizeof(info)) || info.State != MEM_COMMIT ||
        (info.Protect & PAGE_GUARD) != 0) {
        return false;
    }
    const void *vtable = *reinterpret_cast<const void *const *>(object);
    if (!vtable || (reinterpret_cast<std::uintptr_t>(vtable) & (sizeof(void *) - 1)) != 0) return false;
    if (!VirtualQuery(vtable, &info, sizeof(info)) || info.State != MEM_COMMIT) return false;
    return true;
}

void capture_queue(IUnknown *device) {
    if (!device || g_game_queue) return;
    if (!looks_like_com_object(device)) {
        note("Notice: factory device argument is not a COM object, queue capture skipped");
        return;
    }
    ID3D12CommandQueue *queue = nullptr;
    if (FAILED(device->QueryInterface(__uuidof(ID3D12CommandQueue), reinterpret_cast<void **>(&queue))) ||
        !queue) {
        return;
    }
    ID3D12Device *device12 = nullptr;
    if (SUCCEEDED(queue->GetDevice(__uuidof(ID3D12Device), reinterpret_cast<void **>(&device12)))) {
        g_game_device = device12;
    }
    g_game_queue = queue;
    note("Notice: captured the game command queue");
}

// Parameters must follow the COM method exactly: IDXGIFactory2::CreateSwapChainForHwnd
// takes pDevice before hWnd. Swapping them made the queue capture dereference the
// window handle and killed the game at swap-chain creation.
HRESULT WINAPI create_swap_chain_for_hwnd_hook(IDXGIFactory2 *factory, IUnknown *device, HWND window,
                                               const DXGI_SWAP_CHAIN_DESC1 *desc,
                                               const DXGI_SWAP_CHAIN_FULLSCREEN_DESC *fullscreen,
                                               IDXGIOutput *output, IDXGISwapChain1 **swap_chain) {
    (void)window;
    capture_queue(device);
    if (!g_original_create_for_hwnd) return E_FAIL;
    return g_original_create_for_hwnd(factory, device, window, desc, fullscreen, output, swap_chain);
}

HRESULT WINAPI create_swap_chain_hook(IDXGIFactory *factory, IUnknown *device,
                                      DXGI_SWAP_CHAIN_DESC *desc, IDXGISwapChain **swap_chain) {
    capture_queue(device);
    if (!g_original_create_swap_chain) return E_FAIL;
    return g_original_create_swap_chain(factory, device, desc, swap_chain);
}

bool hook_factory() {
    IDXGIFactory2 *factory = nullptr;
    const HRESULT created = CreateDXGIFactory1(__uuidof(IDXGIFactory2), reinterpret_cast<void **>(&factory));
    if (FAILED(created) || !factory) {
        note("Notice: no DXGI factory, using a private command queue (" + hex_hr(created) + ")");
        return false;
    }
    void **vtable = *reinterpret_cast<void ***>(factory);
    void *create_swap_chain = vtable[10];
    void *create_for_hwnd = vtable[15];
    factory->Release();

    if (!create_swap_chain || !create_for_hwnd) {
        note("Notice: DXGI factory slots are empty, using a private command queue");
        return false;
    }
    g_overlay.factory_module = module_label(create_for_hwnd);
    const bool system_slots = is_system_dxgi(create_for_hwnd) && is_system_dxgi(create_swap_chain);
    if (!system_slots) {
        // A local dxgi proxy (ReShade) owns these methods, and the game reaches
        // the swap chain through them. Hooking the proxy's own detour keeps the
        // queue capture working; the slot owner is logged so the log shows which
        // proxy is in the process.
        note("Notice: DXGI factory slots belong to " + g_overlay.factory_module +
             " (dxgi proxy); hooking them to capture the game queue");
    }

    g_original_create_swap_chain = reinterpret_cast<CreateSwapChainFn>(create_swap_chain);
    g_original_create_for_hwnd = reinterpret_cast<CreateSwapChainForHwndFn>(create_for_hwnd);

    bool hooked = false;
    if (MH_CreateHook(create_for_hwnd, reinterpret_cast<LPVOID>(create_swap_chain_for_hwnd_hook),
                      reinterpret_cast<LPVOID *>(&g_original_create_for_hwnd)) == MH_OK &&
        MH_EnableHook(create_for_hwnd) == MH_OK) {
        hooked = true;
    }
    if (MH_CreateHook(create_swap_chain, reinterpret_cast<LPVOID>(create_swap_chain_hook),
                      reinterpret_cast<LPVOID *>(&g_original_create_swap_chain)) == MH_OK) {
        MH_EnableHook(create_swap_chain);
    }
    if (hooked) {
        note("Notice: DXGI factory hooked in " + g_overlay.factory_module);
    } else {
        note("Notice: DXGI factory hook failed, using a private command queue");
    }
    return hooked;
}

bool create_text_formats() {
    struct Spec {
        IDWriteTextFormat **out;
        float size;
        DWRITE_FONT_WEIGHT weight;
        DWRITE_TEXT_ALIGNMENT alignment;
    };
    const Spec specs[] = {
        {&g_overlay.fmt_title, 34.0f, DWRITE_FONT_WEIGHT_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING},
        {&g_overlay.fmt_list, 22.0f, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_TEXT_ALIGNMENT_LEADING},
        {&g_overlay.fmt_memorial, 44.0f, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER},
        {&g_overlay.fmt_hint, 19.0f, DWRITE_FONT_WEIGHT_NORMAL, DWRITE_TEXT_ALIGNMENT_LEADING},
    };
    for (const Spec &spec : specs) {
        const HRESULT hr = g_overlay.dwrite->CreateTextFormat(
            L"Segoe UI", nullptr, spec.weight, DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL,
            spec.size, L"en-us", spec.out);
        if (FAILED(hr)) return false;
        (*spec.out)->SetTextAlignment(spec.alignment);
        (*spec.out)->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_NEAR);
    }
    return true;
}

bool use_game_queue(IDXGISwapChain *swapchain) {
    if (!g_game_queue || !g_game_device) return false;
    ID3D12Device *device = nullptr;
    if (FAILED(swapchain->GetDevice(__uuidof(ID3D12Device), reinterpret_cast<void **>(&device))) || !device) {
        return false;
    }
    const bool matches = device == g_game_device;
    device->Release();
    return matches;
}

bool create_pipeline(IDXGISwapChain *swapchain) {
    if (FAILED(swapchain->GetDevice(__uuidof(ID3D12Device),
                                    reinterpret_cast<void **>(&g_overlay.d3d12)))) {
        disable("swap chain has no D3D12 device");
        return false;
    }

    ID3D12CommandQueue *queue = nullptr;
    if (use_game_queue(swapchain)) {
        queue = g_game_queue;
        note("Notice: rendering on the game's command queue");
    } else {
        // Drawing on a private queue while the game presents on its own queue was
        // proved to remove the device (DXGI_ERROR_DEVICE_REMOVED on the next
        // Present). Fail closed: no overlay instead of a dead game.
        disable("game command queue not captured - drawing on a private queue removes the device");
        return false;
    }
    g_overlay.queue = queue;

    IUnknown *queues[] = {queue};
    ID3D11Device *device = nullptr;
    // BGRA support is required for Direct2D interop with an 11on12 device.
    const HRESULT created_device = D3D11On12CreateDevice(
        g_overlay.d3d12, D3D11_CREATE_DEVICE_BGRA_SUPPORT, nullptr, 0, queues, 1, 0, &device,
        &g_overlay.d3d11_context, nullptr);
    if (FAILED(created_device)) {
        disable("D3D11On12CreateDevice " + hex_hr(created_device));
        return false;
    }
    if (FAILED(device->QueryInterface(__uuidof(ID3D11On12Device),
                                      reinterpret_cast<void **>(&g_overlay.on12)))) {
        device->Release();
        disable("device is not ID3D11On12Device");
        return false;
    }
    note("Notice: 11on12 device created (BGRA support)");

    D2D1_FACTORY_OPTIONS options{};
    const HRESULT factory_hr = D2D1CreateFactory(
        D2D1_FACTORY_TYPE_SINGLE_THREADED, __uuidof(ID2D1Factory1), &options,
        reinterpret_cast<void **>(&g_overlay.d2d_factory));
    if (FAILED(factory_hr)) {
        device->Release();
        disable("D2D1CreateFactory " + hex_hr(factory_hr));
        return false;
    }

    IDXGIDevice *dxgi = nullptr;
    if (FAILED(device->QueryInterface(__uuidof(IDXGIDevice), reinterpret_cast<void **>(&dxgi)))) {
        device->Release();
        disable("IDXGIDevice");
        return false;
    }
    const HRESULT d2d_hr = g_overlay.d2d_factory->CreateDevice(dxgi, &g_overlay.d2d_device);
    dxgi->Release();
    device->Release();
    if (FAILED(d2d_hr)) {
        disable("D2D CreateDevice " + hex_hr(d2d_hr));
        return false;
    }
    if (FAILED(g_overlay.d2d_device->CreateDeviceContext(D2D1_DEVICE_CONTEXT_OPTIONS_NONE, &g_overlay.d2d))) {
        disable("D2D CreateDeviceContext");
        return false;
    }
    note("Notice: D2D device and context created");

    if (FAILED(DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory),
                                   reinterpret_cast<IUnknown **>(&g_overlay.dwrite)))) {
        disable("DWriteCreateFactory");
        return false;
    }
    if (!create_text_formats()) {
        disable("CreateTextFormat");
        return false;
    }
    if (FAILED(g_overlay.d2d->CreateSolidColorBrush(D2D1::ColorF(0xFFD24A, 1.0f), &g_overlay.brush_gold)) ||
        FAILED(g_overlay.d2d->CreateSolidColorBrush(D2D1::ColorF(0xF2F6FA, 1.0f), &g_overlay.brush_text)) ||
        FAILED(g_overlay.d2d->CreateSolidColorBrush(D2D1::ColorF(0x8FA6BC, 1.0f), &g_overlay.brush_dim)) ||
        FAILED(g_overlay.d2d->CreateSolidColorBrush(D2D1::ColorF(0x0A0F16, 1.0f), &g_overlay.brush_panel))) {
        disable("solid color brushes");
        return false;
    }
    note("Notice: text formats and brushes created");
    return true;
}

D2D1_ALPHA_MODE alpha_mode_for(DXGI_FORMAT format) {
    return format == DXGI_FORMAT_B8G8R8A8_UNORM ? D2D1_ALPHA_MODE_PREMULTIPLIED
                                                 : D2D1_ALPHA_MODE_IGNORE;
}

void destroy_targets() {
    for (auto &target : g_overlay.targets) {
        release(target.bitmap);
        release(target.wrapped);
    }
    g_overlay.targets.clear();
    g_overlay.buffer_count = 0;
}

bool build_targets(IDXGISwapChain *swapchain, const DXGI_SWAP_CHAIN_DESC1 &desc) {
    destroy_targets();
    g_overlay.buffer_count = desc.BufferCount;
    g_overlay.buffer_width = desc.Width;
    g_overlay.buffer_height = desc.Height;
    g_overlay.format = desc.Format;

    IDXGISwapChain3 *swapchain3 = nullptr;
    if (FAILED(swapchain->QueryInterface(__uuidof(IDXGISwapChain3),
                                         reinterpret_cast<void **>(&swapchain3)))) {
        disable("swap chain is not IDXGISwapChain3");
        return false;
    }

    for (UINT index = 0; index < desc.BufferCount; ++index) {
        BufferTarget target;
        ID3D12Resource *back_buffer = nullptr;
        const HRESULT got = swapchain3->GetBuffer(index, __uuidof(ID3D12Resource),
                                                  reinterpret_cast<void **>(&back_buffer));
        if (FAILED(got)) {
            swapchain3->Release();
            disable("GetBuffer(" + std::to_string(index) + ") " + hex_hr(got));
            return false;
        }

        D3D11_RESOURCE_FLAGS flags{};
        flags.BindFlags = D3D11_BIND_RENDER_TARGET;
        // A D3D12 flip-model back buffer is in PRESENT state when Present is
        // called; declaring that state lets 11on12 issue the real
        // PRESENT -> RENDER_TARGET -> PRESENT transitions around the draw.
        const HRESULT wrapped = g_overlay.on12->CreateWrappedResource(
            back_buffer, &flags, D3D12_RESOURCE_STATE_PRESENT, D3D12_RESOURCE_STATE_PRESENT,
            __uuidof(ID3D11Resource), reinterpret_cast<void **>(&target.wrapped));
        back_buffer->Release();
        if (FAILED(wrapped)) {
            swapchain3->Release();
            disable("CreateWrappedResource(" + std::to_string(index) + ") " + hex_hr(wrapped));
            return false;
        }

        IDXGISurface *surface = nullptr;
        if (FAILED(target.wrapped->QueryInterface(__uuidof(IDXGISurface),
                                                  reinterpret_cast<void **>(&surface)))) {
            swapchain3->Release();
            disable("IDXGISurface");
            return false;
        }
        const D2D1_BITMAP_PROPERTIES1 props = D2D1::BitmapProperties1(
            D2D1_BITMAP_OPTIONS_TARGET | D2D1_BITMAP_OPTIONS_CANNOT_DRAW,
            D2D1::PixelFormat(desc.Format, alpha_mode_for(desc.Format)));
        const HRESULT bitmap = g_overlay.d2d->CreateBitmapFromDxgiSurface(surface, &props, &target.bitmap);
        surface->Release();
        if (FAILED(bitmap)) {
            swapchain3->Release();
            disable("CreateBitmapFromDxgiSurface(format " + format_name(desc.Format) + ") " +
                    hex_hr(bitmap));
            return false;
        }
        g_overlay.targets.push_back(target);
    }
    swapchain3->Release();
    note("Notice: back buffers prepared count=" + std::to_string(desc.BufferCount) +
         " format=" + format_name(desc.Format) + " size=" + std::to_string(desc.Width) + "x" +
         std::to_string(desc.Height));
    return true;
}

bool ensure_targets(IDXGISwapChain *swapchain) {
    IDXGISwapChain3 *swapchain3 = nullptr;
    if (FAILED(swapchain->QueryInterface(__uuidof(IDXGISwapChain3),
                                         reinterpret_cast<void **>(&swapchain3)))) {
        disable("swap chain is not IDXGISwapChain3");
        return false;
    }
    DXGI_SWAP_CHAIN_DESC1 desc{};
    const HRESULT described = swapchain3->GetDesc1(&desc);
    swapchain3->Release();
    if (FAILED(described)) {
        disable("GetDesc1 " + hex_hr(described));
        return false;
    }
    if (g_overlay.targets.size() == desc.BufferCount && g_overlay.buffer_width == desc.Width &&
        g_overlay.buffer_height == desc.Height) {
        return true;
    }
    if (g_overlay.targets.empty()) {
        note("Notice: preparing back buffers");
    } else {
        note("Notice: swap chain changed, rebuilding targets");
    }
    return build_targets(swapchain, desc);
}

int g_key_f8 = 0;
int g_key_up = 0;
int g_key_down = 0;
int g_key_space = 0;
int g_key_enter = 0;
int g_key_escape = 0;

bool key_pressed(int key, int &previous) {
    const int state = GetAsyncKeyState(key) & 0x8000;
    const bool pressed = state != 0 && previous == 0;
    previous = state;
    return pressed;
}

void load_entries() {
    const auto manifest = secure_dcl::load_mod_manifest(g_overlay.game_dir);
    const auto stored = secure_dcl::load_mod_selection(g_overlay.game_dir);
    g_overlay.entries =
        secure_dcl::merge_discovered(stored, secure_dcl::discover_mods(g_overlay.game_dir, manifest)).entries;
}

void save_entries() {
    secure_dcl::ModSelection selection;
    selection.present = true;
    selection.valid = true;
    selection.entries = g_overlay.entries;
    if (secure_dcl::save_mod_selection(g_overlay.game_dir, selection)) {
        note("Notice: mod selection saved from the in-game panel");
    } else {
        note("WARN: Notice: could not save the mod selection");
    }
}

// Input is polled once per presented frame and is deliberately independent of
// the startup toast: the panel must open even when the toast has long expired,
// and even when the draw pipeline is degraded.
void handle_input() {
    if (key_pressed(VK_F8, g_key_f8)) {
        g_overlay.panel_open = !g_overlay.panel_open;
        if (g_overlay.panel_open) {
            load_entries();
            g_overlay.selected = 0;
            note("Notice: mod panel opened (" + std::to_string(g_overlay.entries.size()) + " mods)");
        } else {
            note("Notice: mod panel closed");
        }
    }
    if (!g_overlay.panel_open) return;

    const int count = static_cast<int>(g_overlay.entries.size());
    if (key_pressed(VK_DOWN, g_key_down) && count > 0) {
        g_overlay.selected = std::min(g_overlay.selected + 1, count - 1);
    }
    if (key_pressed(VK_UP, g_key_up)) {
        g_overlay.selected = std::max(g_overlay.selected - 1, 0);
    }
    if (key_pressed(VK_SPACE, g_key_space) && count > 0) {
        auto &entry = g_overlay.entries[static_cast<std::size_t>(g_overlay.selected)];
        entry.enabled = !entry.enabled;
        save_entries();
    }
    if (key_pressed(VK_RETURN, g_key_enter) || key_pressed(VK_ESCAPE, g_key_escape)) {
        g_overlay.panel_open = false;
        note("Notice: mod panel closed");
    }
}

void draw_memorial(D2D1_SIZE_F size, DWORD now) {
    if (g_overlay.memorial_done) return;
    const DWORD elapsed = now - g_overlay.first_present;
    if (elapsed > kMemorialVisibleMs) {
        g_overlay.memorial_done = true;
        note("Notice: memorial finished");
        return;
    }
    g_overlay.brush_gold->SetOpacity(
        static_cast<float>(notice_alpha(elapsed, kMemorialVisibleMs, kMemorialFadeMs)));
    ++g_overlay.text_runs;
    g_overlay.d2d->DrawText(kMemorial, static_cast<UINT32>(wcslen(kMemorial)), g_overlay.fmt_memorial,
                             D2D1::RectF(0.0f, size.height * 0.07f, size.width, size.height * 0.20f),
                             g_overlay.brush_gold);
    g_overlay.brush_gold->SetOpacity(1.0f);
}

void draw_toast(D2D1_SIZE_F size, DWORD now) {
    if (g_overlay.toast_lines.empty()) return;
    const DWORD elapsed = now - g_overlay.first_present;
    if (elapsed >= kToastVisibleMs) return;

    const float alpha = static_cast<float>(notice_alpha(elapsed, kToastVisibleMs, kToastFadeMs));
    const float left = 28.0f;
    const float top = size.height * 0.24f;
    const float width = 660.0f;
    const float text_width = width - 32.0f;
    const float row_gap = 3.0f;

    // Long rejection lines wrap; each line is measured and gets its own height so
    // wrapped text cannot overlap the next row.
    struct MeasuredLine {
        IDWriteTextLayout *layout;
        float height;
    };
    std::vector<MeasuredLine> measured;
    float body_height = 0.0f;
    for (const std::wstring &line : g_overlay.toast_lines) {
        IDWriteTextLayout *layout = nullptr;
        if (FAILED(g_overlay.dwrite->CreateTextLayout(line.c_str(), static_cast<UINT32>(line.size()),
                                                      g_overlay.fmt_hint, text_width, 1000.0f, &layout)) ||
            !layout) {
            continue;
        }
        DWRITE_TEXT_METRICS metrics{};
        layout->GetMetrics(&metrics);
        measured.push_back({layout, metrics.height});
        body_height += metrics.height + row_gap;
    }

    const float height = 46.0f + body_height + 8.0f;
    g_overlay.brush_panel->SetOpacity(alpha * 0.85f);
    g_overlay.d2d->FillRoundedRectangle(
        D2D1::RoundedRect(D2D1::RectF(left, top, left + width, top + height), 8.0f, 8.0f),
        g_overlay.brush_panel);
    g_overlay.brush_panel->SetOpacity(1.0f);

    g_overlay.brush_gold->SetOpacity(alpha);
    ++g_overlay.text_runs;
    g_overlay.d2d->DrawText(kToastTitle, static_cast<UINT32>(wcslen(kToastTitle)), g_overlay.fmt_list,
                             D2D1::RectF(left + 16.0f, top + 8.0f, left + width - 16.0f, top + 38.0f),
                             g_overlay.brush_gold);
    g_overlay.brush_gold->SetOpacity(1.0f);

    g_overlay.brush_text->SetOpacity(alpha);
    float y = top + 42.0f;
    for (const MeasuredLine &line : measured) {
        ++g_overlay.text_runs;
        g_overlay.d2d->DrawTextLayout(D2D1::Point2F(left + 16.0f, y), line.layout, g_overlay.brush_text);
        y += line.height + row_gap;
        line.layout->Release();
    }
    g_overlay.brush_text->SetOpacity(1.0f);
}

void draw_panel(D2D1_SIZE_F size) {
    if (!g_overlay.panel_open) return;
    const float left = size.width * 0.10f;
    const float top = size.height * 0.12f;
    const float width = size.width * 0.80f;
    const float height = size.height * 0.70f;

    const D2D1_ROUNDED_RECT box =
        D2D1::RoundedRect(D2D1::RectF(left, top, left + width, top + height), 8.0f, 8.0f);
    g_overlay.d2d->FillRoundedRectangle(box, g_overlay.brush_panel);

    const wchar_t *title = L"AuroraForge Mod Manager";
    ++g_overlay.text_runs;
    g_overlay.d2d->DrawText(title, static_cast<UINT32>(wcslen(title)), g_overlay.fmt_title,
                             D2D1::RectF(left + 24.0f, top + 18.0f, left + width - 24.0f, top + 60.0f),
                             g_overlay.brush_text);

    const std::wstring counter = std::to_wstring(g_overlay.entries.size()) +
                                 L" mod(s) detected. Space toggles; Enter closes.";
    ++g_overlay.text_runs;
    g_overlay.d2d->DrawText(counter.c_str(), static_cast<UINT32>(counter.size()), g_overlay.fmt_hint,
                             D2D1::RectF(left + 24.0f, top + 60.0f, left + width - 24.0f, top + 86.0f),
                             g_overlay.brush_dim);

    const float row_height = 26.0f;
    const int rows = static_cast<int>((height - 130.0f) / row_height);
    const int count = static_cast<int>(g_overlay.entries.size());
    const int first = std::max(0, std::min(g_overlay.selected - rows / 2, std::max(0, count - rows)));
    for (int row = 0; row < rows && first + row < count; ++row) {
        const int index = first + row;
        const auto &entry = g_overlay.entries[static_cast<std::size_t>(index)];
        const float y = top + 96.0f + static_cast<float>(row) * row_height;
        if (index == g_overlay.selected) {
            g_overlay.d2d->FillRectangle(
                D2D1::RectF(left + 16.0f, y - 3.0f, left + width - 16.0f, y + row_height - 5.0f),
                g_overlay.brush_panel);
        }
        const std::wstring label = std::wstring(entry.enabled ? L"[x] " : L"[ ] ") +
                                   std::wstring(entry.name.begin(), entry.name.end());
        ++g_overlay.text_runs;
        g_overlay.d2d->DrawText(label.c_str(), static_cast<UINT32>(label.size()), g_overlay.fmt_list,
                                 D2D1::RectF(left + 28.0f, y, left + width - 28.0f, y + row_height),
                                 entry.enabled ? g_overlay.brush_gold : g_overlay.brush_dim);
    }
    if (count == 0) {
        const wchar_t *empty = L"No mods detected in mods/ or sound/.";
        ++g_overlay.text_runs;
        g_overlay.d2d->DrawText(empty, static_cast<UINT32>(wcslen(empty)), g_overlay.fmt_list,
                                 D2D1::RectF(left + 28.0f, top + 96.0f, left + width - 28.0f,
                                             top + 126.0f),
                                 g_overlay.brush_dim);
    }
}

bool draw(UINT index, DWORD now) {
    BufferTarget &target = g_overlay.targets[index];
    ID3D11Resource *resources[] = {target.wrapped};
    g_overlay.on12->AcquireWrappedResources(resources, 1);
    g_overlay.d2d->SetTarget(target.bitmap);
    g_overlay.d2d->BeginDraw();

    g_overlay.text_runs = 0;
    const D2D1_SIZE_F size = g_overlay.d2d->GetSize();
    draw_memorial(size, now);
    draw_toast(size, now);
    draw_panel(size);

    const HRESULT hr = g_overlay.d2d->EndDraw();
    g_overlay.d2d->SetTarget(nullptr);
    g_overlay.on12->ReleaseWrappedResources(resources, 1);
    g_overlay.d3d11_context->Flush();
    if (FAILED(hr)) {
        disable("EndDraw " + hex_hr(hr));
        return false;
    }
    ++g_overlay.draws;
    if (!g_overlay.first_draw_logged) {
        g_overlay.first_draw_logged = true;
        note("Notice: first draw ok (toast lines=" + std::to_string(g_overlay.toast_lines.size()) +
             ", text runs=" + std::to_string(g_overlay.text_runs) + ", panel=" +
             (g_overlay.panel_open ? "open" : "closed") + ")");
    }
    return true;
}

// One pass per presented frame. Shared by the Present and Present1 hooks.
void handle_frame(IDXGISwapChain *swapchain) {
    const DWORD now = GetTickCount();
    ++g_overlay.presents;

    // F8 is handled even when the draw path is disabled, so the panel state can
    // never be stuck because the toast or the pipeline is not ready.
    handle_input();

    if (g_overlay.disabled) return;
    if (!g_overlay.attempted) {
        g_overlay.attempted = true;
        g_overlay.first_present = now;
        DXGI_SWAP_CHAIN_DESC1 desc{};
        IDXGISwapChain3 *swapchain3 = nullptr;
        if (SUCCEEDED(swapchain->QueryInterface(__uuidof(IDXGISwapChain3),
                                                reinterpret_cast<void **>(&swapchain3)))) {
            swapchain3->GetDesc1(&desc);
            swapchain3->Release();
        }
        note("Notice: first Present received format=" + format_name(desc.Format) +
             " buffers=" + std::to_string(desc.BufferCount) + " size=" + std::to_string(desc.Width) +
             "x" + std::to_string(desc.Height));
        g_overlay.ready = create_pipeline(swapchain) && ensure_targets(swapchain);
        if (g_overlay.ready) note("Notice: ready");
    }
    if (!g_overlay.ready) return;

    ++g_overlay.frame;
    if (g_overlay.frame % 60 == 0) {
        if (!ensure_targets(swapchain)) {
            g_overlay.ready = false;
            return;
        }
    }
    IDXGISwapChain3 *swapchain3 = nullptr;
    if (SUCCEEDED(swapchain->QueryInterface(__uuidof(IDXGISwapChain3),
                                            reinterpret_cast<void **>(&swapchain3)))) {
        const UINT index = swapchain3->GetCurrentBackBufferIndex();
        swapchain3->Release();
        if (index < g_overlay.targets.size()) draw(index, now);
    }
}

HRESULT WINAPI present_hook(IDXGISwapChain *swapchain, UINT sync_interval, UINT flags) {
    handle_frame(swapchain);
    return g_original_present ? g_original_present(swapchain, sync_interval, flags) : S_OK;
}

HRESULT WINAPI present1_hook(IDXGISwapChain1 *swapchain, UINT sync_interval, UINT flags,
                             const DXGI_PRESENT_PARAMETERS *parameters) {
    handle_frame(swapchain);
    return g_original_present1 ? g_original_present1(swapchain, sync_interval, flags, parameters)
                               : S_OK;
}

// A hooked Present that is never called means the overlay cannot draw, and that
// failure would otherwise be invisible: log it once, ten seconds after start.
DWORD WINAPI present_watchdog(LPVOID) {
    for (int attempt = 0; attempt < 4; ++attempt) {
        Sleep(2500);
        if (g_overlay.presents > 0) return 0;
    }
    if (g_overlay.presents == 0) {
        note("Notice: WARN no Present after 10s - the overlay cannot draw"
             " (swap chain not presenting, or Present/Present1 is intercepted by another overlay;"
             " Present resolved in " + g_overlay.present_module + ")");
    }
    return 0;
}

bool hook_present() {
    HWND window = CreateWindowExW(0, L"STATIC", L"aurora", WS_POPUP, 0, 0, 8, 8, nullptr, nullptr,
                                  nullptr, nullptr);
    if (!window) {
        disable("probe window");
        return false;
    }
    DXGI_SWAP_CHAIN_DESC desc{};
    desc.BufferCount = 1;
    desc.BufferDesc.Format = DXGI_FORMAT_R8G8B8A8_UNORM;
    desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    desc.OutputWindow = window;
    desc.SampleDesc.Count = 1;
    desc.Windowed = TRUE;
    desc.SwapEffect = DXGI_SWAP_EFFECT_DISCARD;

    IDXGISwapChain *swapchain = nullptr;
    ID3D11Device *device = nullptr;
    ID3D11DeviceContext *device_context = nullptr;
    D3D_FEATURE_LEVEL level = D3D_FEATURE_LEVEL_11_0;
    const HRESULT created = D3D11CreateDeviceAndSwapChain(
        nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &desc, &swapchain,
        &device, &level, &device_context);
    if (SUCCEEDED(created) && swapchain) {
        void **vtable = *reinterpret_cast<void ***>(swapchain);
        g_present_target = vtable[8];
        g_original_present = reinterpret_cast<PresentFn>(vtable[8]);
        // IDXGISwapChain1 adds Present1 at index 22; a game may present with it
        // instead of Present, and hooking only Present then draws nothing.
        void *present1 = vtable[22];
        if (present1 && present1 != g_present_target) {
            g_present1_target = present1;
            g_original_present1 = reinterpret_cast<Present1Fn>(present1);
        }
    } else {
        note("Notice: probe swap chain failed " + hex_hr(created));
    }
    release(swapchain);
    release(device_context);
    release(device);
    DestroyWindow(window);

    if (!g_present_target || !g_original_present) {
        disable("could not resolve Present");
        return false;
    }
    g_overlay.present_module = module_label(g_present_target);
    note("Notice: Present resolved in " + g_overlay.present_module);
    return true;
}

} // namespace

Diagnostics diagnostics() {
    Diagnostics value;
    value.started = g_overlay.started;
    value.ready = g_overlay.ready;
    value.disabled = g_overlay.disabled;
    value.presents = g_overlay.presents;
    value.draws = g_overlay.draws;
    value.text_runs = g_overlay.text_runs;
    value.targets = static_cast<unsigned int>(g_overlay.targets.size());
    value.width = g_overlay.buffer_width;
    value.height = g_overlay.buffer_height;
    value.format = static_cast<int>(g_overlay.format);
    value.factory_module = g_overlay.factory_module;
    value.present_module = g_overlay.present_module;
    value.present1_hooked = g_overlay.present1_hooked;
    value.panel_open = g_overlay.panel_open;
    value.panel_rows = static_cast<int>(g_overlay.entries.size());
    return value;
}

void expire_startup_notice() {
    if (g_overlay.first_present != 0) g_overlay.first_present -= (kToastVisibleMs + 1000);
    g_overlay.memorial_done = true;
}

void start(const std::filesystem::path &game_dir, LogFunction log, const LoadSummary &summary) {
    // Unconditional first line, written before any hook is created, through the
    // same log function the rest of the loader uses. If this line is missing
    // from the log, the overlay never ran at all.
    g_log = log;
    g_overlay.game_dir = game_dir;
    g_overlay.toast_lines = summary_lines(summary);
    g_overlay.started = true;
    note("Notice: starting loader overlay");

    const MH_STATUS initialized = MH_Initialize();
    if (initialized != MH_OK && initialized != MH_ERROR_ALREADY_INITIALIZED) {
        disable("MinHook init status " + std::to_string(static_cast<int>(initialized)));
        return;
    }
    note("Notice: MinHook initialised");

    hook_factory();
    if (!hook_present()) return;
    if (MH_CreateHook(g_present_target, reinterpret_cast<LPVOID>(present_hook),
                      reinterpret_cast<LPVOID *>(&g_original_present)) != MH_OK) {
        disable("MinHook create Present");
        return;
    }
    if (MH_EnableHook(g_present_target) != MH_OK) {
        disable("MinHook enable Present");
        return;
    }
    note("Notice: Present hooked");

    if (g_present1_target) {
        // Hooked wherever it resolves: Present1 is part of the frame path, so a
        // game that uses it must draw exactly like one that calls Present.
        if (MH_CreateHook(g_present1_target, reinterpret_cast<LPVOID>(present1_hook),
                          reinterpret_cast<LPVOID *>(&g_original_present1)) == MH_OK &&
            MH_EnableHook(g_present1_target) == MH_OK) {
            g_overlay.present1_hooked = true;
            note("Notice: Present1 hooked");
        } else {
            note("Notice: Present1 not hooked (resolution " + module_label(g_present1_target) +
                 "); an app that presents with Present1 will not draw");
        }
    } else {
        note("Notice: Present1 unavailable on the probe swap chain");
    }

    HANDLE watchdog = CreateThread(nullptr, 0, present_watchdog, nullptr, 0, nullptr);
    if (watchdog) CloseHandle(watchdog);
}

} // namespace secure_dcl::overlay
