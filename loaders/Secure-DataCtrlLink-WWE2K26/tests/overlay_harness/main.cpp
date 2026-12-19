// Loader overlay harness.
//
// Proves the overlay's drawing path outside the game: a real D3D12 device and a
// real swap chain on a hidden window are presented in a loop, and the loader
// overlay attaches exactly the way it does in game (overlay::start, then the
// first Present arrives through the hook).
//
// Usage:
//   overlay_harness.exe present  rgba   -- flip-model chain, R8G8B8A8_UNORM, Present
//   overlay_harness.exe present  bgra   -- flip-model chain, B8G8R8A8_UNORM, Present
//   overlay_harness.exe present1 rgba   -- flip-model chain, R8G8B8A8_UNORM, Present1
//
// Every stage prints PASS or FAIL and the process exits non-zero on any failure:
// MinHook init, Present (and Present1) resolution, ID3D11On12Device creation,
// D2D factory/format, per-back-buffer target creation, the actual draw of the
// toast text (checked by reading the drawn pixels back from the back buffer),
// and F8 opening the panel after the startup toast has expired.

#define WIN32_LEAN_AND_MEAN
// Windows base types must be declared before the D3D/DXGI headers.
// clang-format off
#include <windows.h>
#include <d3d12.h>
#include <dxgi1_6.h>
// clang-format on

#include "overlay.hpp"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace {

constexpr UINT kWidth = 1280;
constexpr UINT kHeight = 720;
constexpr UINT kBufferCount = 3;
constexpr int kFrames = 12;

bool g_failed = false;
std::vector<std::string> g_log_lines;

LONG WINAPI fault_handler(EXCEPTION_POINTERS *info) {
    // 0x406D1388 is DBG_PRINTEXCEPTION_C (the NVIDIA driver raises it); it is not
    // a fault and must not be reported as one.
    if (info->ExceptionRecord->ExceptionCode != 0xC0000005) return EXCEPTION_CONTINUE_SEARCH;
    const DWORD code = info->ExceptionRecord->ExceptionCode;
    void *address = info->ExceptionRecord->ExceptionAddress;
    char module[MAX_PATH]{};
    HMODULE owner = nullptr;
    if (GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
                               GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                           reinterpret_cast<LPCWSTR>(address), &owner)) {
        GetModuleFileNameA(owner, module, MAX_PATH);
    }
    std::printf("FAULT code=0x%08lX address=%p module=%s\n", static_cast<unsigned long>(code),
                address, module[0] ? module : "?");
    void *frames[16]{};
    const USHORT count = CaptureStackBackTrace(0, 16, frames, nullptr);
    for (USHORT index = 0; index < count; ++index) {
        HMODULE frame_owner = nullptr;
        const bool known = GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS |
                                                  GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
                                              reinterpret_cast<LPCWSTR>(frames[index]), &frame_owner);
        char frame_module[MAX_PATH]{};
        if (known) GetModuleFileNameA(frame_owner, frame_module, MAX_PATH);
        std::printf("FAULT frame %u %p %s\n", index, frames[index], frame_module);
    }
    std::fflush(stdout);
    return EXCEPTION_EXECUTE_HANDLER;
}

void stage(bool ok, const std::string &name, const std::string &detail) {
    std::printf("%s %-34s %s\n", ok ? "PASS" : "FAIL", name.c_str(), detail.c_str());
    if (!ok) g_failed = true;
}

void overlay_log(const std::string &message) {
    g_log_lines.push_back(message);
    std::printf("      [log] %s\n", message.c_str());
}

bool log_contains(const std::string &needle) {
    return std::any_of(g_log_lines.begin(), g_log_lines.end(),
                       [&](const std::string &line) { return line.find(needle) != std::string::npos; });
}

struct Harness {
    HWND window = nullptr;
    ID3D12Device *device = nullptr;
    ID3D12CommandQueue *queue = nullptr;
    ID3D12CommandAllocator *allocator = nullptr;
    ID3D12GraphicsCommandList *list = nullptr;
    ID3D12Fence *fence = nullptr;
    HANDLE fence_event = nullptr;
    UINT64 fence_value = 0;
    IDXGISwapChain1 *chain1 = nullptr;
    IDXGISwapChain3 *chain = nullptr;
    ID3D12DescriptorHeap *rtv_heap = nullptr;
    UINT rtv_size = 0;
    ID3D12Resource *readback = nullptr;
    UINT buffer_count = 0;
    UINT width = 0;
    UINT height = 0;
    DXGI_FORMAT format = DXGI_FORMAT_UNKNOWN;
    bool use_present1 = false;
};

Harness g_harness;

bool create_window() {
    WNDCLASSEXW window_class{};
    window_class.cbSize = sizeof(window_class);
    window_class.style = CS_HREDRAW | CS_VREDRAW;
    window_class.lpfnWndProc = DefWindowProcW;
    window_class.hInstance = GetModuleHandleW(nullptr);
    window_class.lpszClassName = L"aurora-overlay-harness";
    if (!RegisterClassExW(&window_class)) {
        stage(false, "window class", "RegisterClassExW " + std::to_string(GetLastError()));
        return false;
    }
    g_harness.window = CreateWindowExW(0, window_class.lpszClassName, L"overlay harness",
                                       WS_OVERLAPPEDWINDOW, 0, 0, static_cast<int>(kWidth),
                                       static_cast<int>(kHeight), nullptr, nullptr, nullptr, nullptr);
    if (!g_harness.window) {
        stage(false, "hidden window", "CreateWindowExW " + std::to_string(GetLastError()));
        return false;
    }
    // Deliberately never shown: the overlay must draw without a visible window.
    stage(true, "hidden window", "1280x720 not shown");
    return true;
}

bool create_device() {
    const char *used = "hardware";
    if (FAILED(D3D12CreateDevice(nullptr, D3D_FEATURE_LEVEL_11_0, __uuidof(ID3D12Device),
                                 reinterpret_cast<void **>(&g_harness.device)))) {
        IDXGIFactory4 *factory = nullptr;
        if (FAILED(CreateDXGIFactory1(__uuidof(IDXGIFactory4), reinterpret_cast<void **>(&factory)))) {
            stage(false, "D3D12 device", "no hardware device and no DXGI factory");
            return false;
        }
        IDXGIAdapter *warp = nullptr;
        factory->EnumWarpAdapter(__uuidof(IDXGIAdapter), reinterpret_cast<void **>(&warp));
        factory->Release();
        if (!warp || FAILED(D3D12CreateDevice(warp, D3D_FEATURE_LEVEL_11_0, __uuidof(ID3D12Device),
                                              reinterpret_cast<void **>(&g_harness.device)))) {
            stage(false, "D3D12 device", "hardware and WARP both failed");
            if (warp) warp->Release();
            return false;
        }
        warp->Release();
        used = "WARP";
    }
    stage(true, "D3D12 device", used);

    D3D12_COMMAND_QUEUE_DESC queue_desc{};
    queue_desc.Type = D3D12_COMMAND_LIST_TYPE_DIRECT;
    if (FAILED(g_harness.device->CreateCommandQueue(&queue_desc, __uuidof(ID3D12CommandQueue),
                                                    reinterpret_cast<void **>(&g_harness.queue))) ||
        FAILED(g_harness.device->CreateCommandAllocator(D3D12_COMMAND_LIST_TYPE_DIRECT,
                                                        __uuidof(ID3D12CommandAllocator),
                                                        reinterpret_cast<void **>(&g_harness.allocator))) ||
        FAILED(g_harness.device->CreateCommandList(0, D3D12_COMMAND_LIST_TYPE_DIRECT,
                                                   g_harness.allocator, nullptr,
                                                   __uuidof(ID3D12GraphicsCommandList),
                                                   reinterpret_cast<void **>(&g_harness.list))) ||
        FAILED(g_harness.device->CreateFence(0, D3D12_FENCE_FLAG_NONE, __uuidof(ID3D12Fence),
                                             reinterpret_cast<void **>(&g_harness.fence)))) {
        stage(false, "command objects", "queue/allocator/list/fence creation failed");
        return false;
    }
    g_harness.list->Close();
    g_harness.fence_event = CreateEventW(nullptr, FALSE, FALSE, nullptr);
    stage(true, "command objects", "queue, allocator, list, fence");
    return true;
}

bool create_swap_chain(bool bgra, bool present1) {
    g_harness.use_present1 = present1;
    g_harness.format = bgra ? DXGI_FORMAT_B8G8R8A8_UNORM : DXGI_FORMAT_R8G8B8A8_UNORM;

    IDXGIFactory4 *factory = nullptr;
    if (FAILED(CreateDXGIFactory1(__uuidof(IDXGIFactory4), reinterpret_cast<void **>(&factory)))) {
        stage(false, "swap chain factory", "CreateDXGIFactory1 failed");
        return false;
    }
    DXGI_SWAP_CHAIN_DESC1 desc{};
    desc.Width = kWidth;
    desc.Height = kHeight;
    desc.Format = g_harness.format;
    desc.SampleDesc.Count = 1;
    desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
    desc.BufferCount = kBufferCount;
    desc.Scaling = DXGI_SCALING_STRETCH;
    desc.SwapEffect = DXGI_SWAP_EFFECT_FLIP_DISCARD;
    desc.AlphaMode = DXGI_ALPHA_MODE_IGNORE;
    const char *effect = "FLIP_DISCARD";
    HRESULT created = factory->CreateSwapChainForHwnd(g_harness.queue, g_harness.window, &desc, nullptr,
                                                     nullptr, &g_harness.chain1);
    if (FAILED(created)) {
        desc.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
        effect = "FLIP_SEQUENTIAL";
        created = factory->CreateSwapChainForHwnd(g_harness.queue, g_harness.window, &desc, nullptr,
                                                 nullptr, &g_harness.chain1);
    }
    factory->Release();
    if (FAILED(created) || !g_harness.chain1) {
        stage(false, "swap chain", "CreateSwapChainForHwnd failed (flip model unavailable)");
        return false;
    }
    if (FAILED(g_harness.chain1->QueryInterface(__uuidof(IDXGISwapChain3),
                                                reinterpret_cast<void **>(&g_harness.chain)))) {
        stage(false, "swap chain", "chain is not IDXGISwapChain3");
        return false;
    }
    g_harness.buffer_count = kBufferCount;

    // Report the vtable entries the overlay will hook, so a mismatch between the
    // legacy probe chain and a flip-model D3D12 chain is visible, not guessed.
    void **vtable = *reinterpret_cast<void ***>(g_harness.chain1);
    char entry[128]{};
    std::snprintf(entry, sizeof(entry), "%s, Present=%p Present1=%p",
                  effect, static_cast<void *>(vtable[8]), static_cast<void *>(vtable[22]));
    stage(true, "swap chain", entry);

    D3D12_DESCRIPTOR_HEAP_DESC heap_desc{};
    heap_desc.Type = D3D12_DESCRIPTOR_HEAP_TYPE_RTV;
    heap_desc.NumDescriptors = kBufferCount;
    if (FAILED(g_harness.device->CreateDescriptorHeap(&heap_desc, __uuidof(ID3D12DescriptorHeap),
                                                      reinterpret_cast<void **>(&g_harness.rtv_heap)))) {
        stage(false, "RTV heap", "CreateDescriptorHeap failed");
        return false;
    }
    g_harness.rtv_size = g_harness.device->GetDescriptorHandleIncrementSize(
        D3D12_DESCRIPTOR_HEAP_TYPE_RTV);
    // Buffers are fetched per frame; resolution comes from the swap chain itself.
    g_harness.width = kWidth;
    g_harness.height = kHeight;

    D3D12_HEAP_PROPERTIES readback_heap{};
    readback_heap.Type = D3D12_HEAP_TYPE_READBACK;
    D3D12_RESOURCE_DESC readback_desc{};
    readback_desc.Dimension = D3D12_RESOURCE_DIMENSION_BUFFER;
    readback_desc.Width = static_cast<UINT64>(kWidth) * 4 * kHeight;
    readback_desc.Height = 1;
    readback_desc.DepthOrArraySize = 1;
    readback_desc.MipLevels = 1;
    readback_desc.SampleDesc.Count = 1;
    readback_desc.Layout = D3D12_TEXTURE_LAYOUT_ROW_MAJOR;
    if (FAILED(g_harness.device->CreateCommittedResource(
            &readback_heap, D3D12_HEAP_FLAG_NONE, &readback_desc, D3D12_RESOURCE_STATE_COPY_DEST,
            nullptr, __uuidof(ID3D12Resource), reinterpret_cast<void **>(&g_harness.readback)))) {
        stage(false, "readback buffer", "CreateCommittedResource failed");
        return false;
    }
    return true;
}

bool wait_for_gpu() {
    const UINT64 value = ++g_harness.fence_value;
    if (FAILED(g_harness.queue->Signal(g_harness.fence, value))) return false;
    if (g_harness.fence->GetCompletedValue() < value) {
        if (FAILED(g_harness.fence->SetEventOnCompletion(value, g_harness.fence_event))) return false;
        WaitForSingleObject(g_harness.fence_event, 10000);
    }
    return true;
}

void transition(ID3D12Resource *resource, D3D12_RESOURCE_STATES from, D3D12_RESOURCE_STATES to) {
    D3D12_RESOURCE_BARRIER barrier{};
    barrier.Type = D3D12_RESOURCE_BARRIER_TYPE_TRANSITION;
    barrier.Transition.pResource = resource;
    barrier.Transition.Subresource = D3D12_RESOURCE_BARRIER_ALL_SUBRESOURCES;
    barrier.Transition.StateBefore = from;
    barrier.Transition.StateAfter = to;
    g_harness.list->ResourceBarrier(1, &barrier);
}

// Clear the current back buffer, then present it, exactly like a game frame.
// Returns the index that was current before the present, i.e. the buffer the
// overlay's hook draws into.
bool render_and_present(UINT &drawn_index) {
    if (FAILED(g_harness.allocator->Reset()) || FAILED(g_harness.list->Reset(g_harness.allocator, nullptr)))
        return false;
    drawn_index = g_harness.chain->GetCurrentBackBufferIndex();

    ID3D12Resource *buffer = nullptr;
    if (FAILED(g_harness.chain->GetBuffer(drawn_index, __uuidof(ID3D12Resource),
                                          reinterpret_cast<void **>(&buffer))) ||
        !buffer) {
        return false;
    }
    D3D12_CPU_DESCRIPTOR_HANDLE rtv = g_harness.rtv_heap->GetCPUDescriptorHandleForHeapStart();
    rtv.ptr += static_cast<SIZE_T>(drawn_index) * g_harness.rtv_size;
    g_harness.device->CreateRenderTargetView(buffer, nullptr, rtv);

    transition(buffer, D3D12_RESOURCE_STATE_PRESENT, D3D12_RESOURCE_STATE_RENDER_TARGET);
    const float clear[4] = {0.0f, 0.0f, 0.0f, 1.0f};
    g_harness.list->ClearRenderTargetView(rtv, clear, 0, nullptr);
    transition(buffer, D3D12_RESOURCE_STATE_RENDER_TARGET, D3D12_RESOURCE_STATE_PRESENT);
    buffer->Release();

    if (FAILED(g_harness.list->Close())) return false;
    ID3D12CommandList *lists[] = {g_harness.list};
    g_harness.queue->ExecuteCommandLists(1, lists);
    if (!wait_for_gpu()) return false;

    HRESULT presented = E_FAIL;
    if (g_harness.use_present1) {
        DXGI_PRESENT_PARAMETERS parameters{};
        presented = g_harness.chain1->Present1(1, 0, &parameters);
    } else {
        presented = g_harness.chain1->Present(1, 0);
    }
    if (FAILED(presented)) {
        const HRESULT reason = g_harness.device->GetDeviceRemovedReason();
        std::printf("      [hint] Present returned 0x%08lX, device removed reason 0x%08lX\n",
                    static_cast<unsigned long>(presented), static_cast<unsigned long>(reason));
        return false;
    }
    return wait_for_gpu();
}

// Copy one back buffer to a readback buffer and count bright pixels (text) and
// the bright pixels inside a vertical band.
bool read_back(UINT index, UINT band_top, UINT band_bottom, UINT &bright_total, UINT &bright_band) {
    ID3D12Resource *buffer = nullptr;
    if (FAILED(g_harness.chain->GetBuffer(index, __uuidof(ID3D12Resource),
                                          reinterpret_cast<void **>(&buffer))) ||
        !buffer) {
        return false;
    }
    if (FAILED(g_harness.allocator->Reset()) || FAILED(g_harness.list->Reset(g_harness.allocator, nullptr))) {
        buffer->Release();
        return false;
    }
    transition(buffer, D3D12_RESOURCE_STATE_PRESENT, D3D12_RESOURCE_STATE_COPY_SOURCE);
    D3D12_TEXTURE_COPY_LOCATION source{};
    source.pResource = buffer;
    source.Type = D3D12_TEXTURE_COPY_TYPE_SUBRESOURCE_INDEX;
    source.SubresourceIndex = 0;
    D3D12_TEXTURE_COPY_LOCATION destination{};
    destination.pResource = g_harness.readback;
    destination.Type = D3D12_TEXTURE_COPY_TYPE_PLACED_FOOTPRINT;
    destination.PlacedFootprint.Offset = 0;
    destination.PlacedFootprint.Footprint.Format = g_harness.format;
    destination.PlacedFootprint.Footprint.Width = g_harness.width;
    destination.PlacedFootprint.Footprint.Height = g_harness.height;
    destination.PlacedFootprint.Footprint.Depth = 1;
    destination.PlacedFootprint.Footprint.RowPitch = ((g_harness.width * 4) + 255) & ~255u;
    g_harness.list->CopyTextureRegion(&destination, 0, 0, 0, &source, nullptr);
    transition(buffer, D3D12_RESOURCE_STATE_COPY_SOURCE, D3D12_RESOURCE_STATE_PRESENT);
    buffer->Release();
    if (FAILED(g_harness.list->Close())) return false;
    ID3D12CommandList *lists[] = {g_harness.list};
    g_harness.queue->ExecuteCommandLists(1, lists);
    if (!wait_for_gpu()) return false;

    void *mapped = nullptr;
    const D3D12_RANGE range{0, destination.PlacedFootprint.Footprint.RowPitch * g_harness.height};
    if (FAILED(g_harness.readback->Map(0, &range, &mapped)) || !mapped) return false;
    const auto *pixels = static_cast<const unsigned char *>(mapped);
    bright_total = 0;
    bright_band = 0;
    for (UINT y = 0; y < g_harness.height; ++y) {
        const unsigned char *row = pixels + static_cast<std::size_t>(y) * destination.PlacedFootprint.Footprint.RowPitch;
        for (UINT x = 0; x < g_harness.width; ++x) {
            // Order-independent "is this text?" test: gold (255,210,74) and near
            // white (242,246,250) both need a channel above 200 in some position,
            // while the panel fill (10,15,22) and the black clear stay below 60.
            const unsigned char b = row[x * 4 + 0];
            const unsigned char g = row[x * 4 + 1];
            const unsigned char r = row[x * 4 + 2];
            const bool bright = std::max({r, g, b}) > 150;
            if (bright) {
                ++bright_total;
                if (y >= band_top && y < band_bottom) ++bright_band;
            }
        }
    }
    g_harness.readback->Unmap(0, nullptr);
    return true;
}

bool synthesize_f8(bool down) {
    INPUT input{};
    input.type = INPUT_KEYBOARD;
    input.ki.wVk = VK_F8;
    input.ki.wScan = static_cast<WORD>(MapVirtualKeyW(VK_F8, MAPVK_VK_TO_VSC));
    input.ki.dwFlags = down ? 0 : KEYEVENTF_KEYUP;
    return SendInput(1, &input, sizeof(INPUT)) == 1;
}

} // namespace

int main(int argc, char **argv) {
    std::setvbuf(stdout, nullptr, _IONBF, 0);
    const std::string method = argc > 1 ? argv[1] : "present";
    const std::string format = argc > 2 ? argv[2] : "rgba";
    const bool chain_first = argc > 3 && std::string(argv[3]) == "noqueue";
    const bool use_present1 = method == "present1";
    const bool bgra = format == "bgra";
    std::printf("overlay harness: %s %s %ux%u\n", method.c_str(), format.c_str(), kWidth, kHeight);

    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    AddVectoredExceptionHandler(1, &fault_handler);
    if (!create_window() || !create_device()) {
        std::printf("RESULT: FAIL (setup)\n");
        return 1;
    }

    // Attach the overlay the same way proxy.cpp does: the loader hands over its
    // own log function. The swap chain is created afterwards, on the harness
    // queue, exactly like a game that creates its chain after the loader's
    // hooks are already installed - so the queue-capture path is exercised.
    secure_dcl::overlay::LoadSummary summary;
    summary.addons_loaded = 2;
    summary.addons_rejected = 1;
    summary.rejection_lines = {"OldOverlay.ftrib: SHA-256 does not match the approved build"};
    summary.caks_queued = 4;
    summary.caks_rejected = 0;
    char temp_dir[MAX_PATH]{};
    GetTempPathA(MAX_PATH, temp_dir);
    if (chain_first) {
        // Fallback path: the swap chain already exists before the overlay runs,
        // so the factory hook cannot capture the game queue.
        if (!create_swap_chain(bgra, use_present1)) {
            std::printf("RESULT: FAIL (swap chain)\n");
            return 1;
        }
        stage(true, "fallback mode", "swap chain created before overlay::start");
    }
    secure_dcl::overlay::start(temp_dir, &overlay_log, summary);

    const auto after_start = secure_dcl::overlay::diagnostics();
    stage(after_start.started, "overlay::start invoked", "first log line written before hooking");
    stage(log_contains("Notice: starting loader overlay"), "first log line",
          "Notice: starting loader overlay");
    stage(log_contains("Notice: MinHook initialised"), "MinHook init", "logged");
    stage(log_contains("Notice: Present resolved"), "Present resolution",
          after_start.present_module);
    stage(!log_contains("Notice: disabled"), "no disable", "overlay not disabled at start");
    if (use_present1) {
        stage(after_start.present1_hooked, "Present1 hook",
              after_start.present1_hooked ? "hooked" : "not hooked");
    }

    if (!chain_first) {
        if (!create_swap_chain(bgra, use_present1)) {
            std::printf("RESULT: FAIL (swap chain)\n");
            return 1;
        }
        stage(log_contains("Notice: captured the game command queue"), "queue capture",
              "factory hook captured the game command queue");
    } else {
        stage(!log_contains("Notice: captured the game command queue"), "queue capture skipped",
              "expected: no factory hook call before the swap chain existed");
    }

    // Present the first frames; the overlay's first Present must build the
    // pipeline and draw the toast.
    UINT drawn_index = 0;
    bool presented_all = true;
    for (int frame = 0; frame < kFrames; ++frame) {
        UINT index = 0;
        if (!render_and_present(index)) {
            presented_all = false;
            break;
        }
        drawn_index = index;
    }
    stage(presented_all, "present loop",
          std::to_string(kFrames) + " frames via " + (use_present1 ? "Present1" : "Present"));

    if (chain_first) {
        // No queue capture: the overlay must refuse to draw instead of racing the
        // game's queue (that removed the device before this fail-closed change).
        stage(presented_all, "device survives without queue capture",
              "present loop completed, no device removed");
        stage(log_contains("Notice: disabled") && !secure_dcl::overlay::diagnostics().ready,
              "fails closed", "overlay disabled with a logged reason");
        stage(secure_dcl::overlay::diagnostics().draws == 0, "no drawing attempted",
              "draws=0");
        std::printf("RESULT: %s\n", g_failed ? "FAIL" : "PASS");
        return g_failed ? 1 : 0;
    }

    const auto after_frames = secure_dcl::overlay::diagnostics();
    stage(after_frames.presents > 0, "Present hook fired",
          std::to_string(after_frames.presents) + " presents seen");
    stage(after_frames.ready, "pipeline ready",
          after_frames.targets > 0 ? std::to_string(after_frames.targets) + " back-buffer targets, " +
                                         std::to_string(after_frames.width) + "x" +
                                         std::to_string(after_frames.height)
                                   : "no targets");
    stage(log_contains("Notice: 11on12 device created"), "11on12 device", "BGRA support flag");
    stage(log_contains("Notice: back buffers prepared"), "D2D targets",
          "one target per back buffer");
    stage(after_frames.draws > 0, "draw executed",
          std::to_string(after_frames.draws) + " draws, " +
              std::to_string(after_frames.text_runs) + " text runs on the last frame");
    stage(after_frames.text_runs > 0, "toast text drawn", "text runs > 0");

    // Pixel proof: read back the buffer the overlay just drew into.
    UINT bright_total = 0;
    UINT bright_toast = 0;
    const bool read_ok = read_back(drawn_index, static_cast<UINT>(kHeight * 0.20f),
                                   static_cast<UINT>(kHeight * 0.55f), bright_total, bright_toast);
    stage(read_ok && bright_toast > 200, "toast pixels in back buffer",
          read_ok ? std::to_string(bright_toast) + " text pixels in the toast band"
                  : "read-back failed");

    // F8 must open the panel even though the startup toast has expired.
    secure_dcl::overlay::expire_startup_notice();
    UINT index = 0;
    render_and_present(index);
    render_and_present(index);
    const auto after_expire = secure_dcl::overlay::diagnostics();
    stage(after_expire.text_runs == 0 && after_expire.draws > after_frames.draws, "toast skipped",
          "0 text runs with the notice expired, drawing continues");

    UINT closed_pixels = 0;
    UINT closed_band = 0;
    const bool closed_read = read_back(index, 0, kHeight, closed_pixels, closed_band);
    stage(closed_read && closed_pixels == 0, "no text with panel closed",
          closed_read ? std::to_string(closed_pixels) + " bright pixels"
                      : "read-back failed");

    bool pressed = synthesize_f8(true);
    const bool key_visible = (GetAsyncKeyState(VK_F8) & 0x8000) != 0;
    render_and_present(index);
    render_and_present(index);
    synthesize_f8(false);
    const auto after_f8 = secure_dcl::overlay::diagnostics();
    stage(pressed && key_visible, "F8 synthesized", pressed ? (key_visible ? "key state seen" : "key state not seen")
                                                            : "SendInput failed");
    stage(after_f8.panel_open && after_f8.text_runs >= 2, "F8 opens panel without toast",
          after_f8.panel_open ? std::to_string(after_f8.text_runs) + " panel text runs"
                              : "panel stayed closed");
    stage(log_contains("Notice: mod panel opened"), "panel log line", "Notice: mod panel opened");

    UINT panel_pixels = 0;
    UINT panel_band = 0;
    const bool panel_read = read_back(index, 0, kHeight, panel_pixels, panel_band);
    stage(panel_read && panel_pixels > 1000 && panel_pixels > closed_pixels, "panel pixels drawn",
          panel_read ? std::to_string(panel_pixels) + " bright pixels (panel closed: " +
                           std::to_string(closed_pixels) + ")"
                     : "read-back failed");

    render_and_present(index);
    render_and_present(index);
    synthesize_f8(true);
    render_and_present(index);
    synthesize_f8(false);
    render_and_present(index);
    stage(!secure_dcl::overlay::diagnostics().panel_open, "F8 closes panel", "panel closed");

    std::printf("RESULT: %s\n", g_failed ? "FAIL" : "PASS");
    return g_failed ? 1 : 0;
}
