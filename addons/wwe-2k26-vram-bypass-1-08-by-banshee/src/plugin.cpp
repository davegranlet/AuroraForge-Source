#include "plugin_interface.hpp"
#include "logging.hpp"

#include "vram_engine.hpp"
#include "vram_layout.hpp"

#include <windows.h>
#include <MinHook.h>

#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <string>
#include <string_view>

// Aurora Forge — VRAM Bypass.
//
// Raises the VRAM figure the game reads from DXGI. Independent implementation of
// the behaviour documented in SPEC.md; nothing here is taken from the reference
// plugin. We use the loader's vendored MinHook instead of the reference's external
// MinHook DLL, so no third-party DLL is shipped.
//
// Fail-closed contract:
//   * the DXGI module must be identifiable;
//   * every vtable slot we are about to hook must hold a pointer inside dxgi.dll;
//   * every MH_CreateHook must succeed.
// If any of that fails, every hook installed so far is removed and the game is
// left untouched.

namespace {

using GetDescFn = HRESULT(__stdcall *)(void *, void *);
using GetDesc1Fn = HRESULT(__stdcall *)(void *, void *);
using QueryVmiFn = HRESULT(__stdcall *)(void *, unsigned int, unsigned int, void *);

secure_dcl::PluginContext g_context;
aurora::vram::BudgetPlan g_plan;

GetDescFn g_get_desc_original = nullptr;
GetDesc1Fn g_get_desc1_original = nullptr;
QueryVmiFn g_query_vmi_original = nullptr;

void *g_factory = nullptr;
void *g_adapter = nullptr;
void *g_adapter3 = nullptr;

LONG g_hook_count = 0;
volatile LONG g_stop = 0;

constexpr wchar_t kOptionsName[] = L"DataCtrlLink.Vram.ini";

// Minimal ABI stand-ins: we address documented offsets inside the caller's
// buffer and never interpret the rest, so no DXGI headers are needed here.
struct DescriptorBuffer {
    std::uint8_t bytes[aurora::vram::adapter_desc::kSize1];
};
struct VideoMemoryInfo {
    std::uint8_t bytes[aurora::vram::vmi::kSize];
};

void log(const std::string &message) {
    if (g_context.log)
        g_context.log("VRAM: " + message);
}

std::string hex_u64(std::uint64_t value) {
    char buffer[24];
    std::snprintf(buffer, sizeof(buffer), "0x%llX", static_cast<unsigned long long>(value));
    return buffer;
}

bool readable(const void *address, std::size_t bytes) {
    if (address == nullptr || bytes == 0)
        return false;
    MEMORY_BASIC_INFORMATION info{};
    if (VirtualQuery(address, &info, sizeof(info)) == 0)
        return false;
    if (info.State != MEM_COMMIT)
        return false;
    if ((info.Protect & (PAGE_NOACCESS | PAGE_GUARD)) != 0)
        return false;
    const auto start = reinterpret_cast<std::uintptr_t>(address);
    const auto end = reinterpret_cast<std::uintptr_t>(info.BaseAddress) + info.RegionSize;
    return start + bytes <= end;
}

bool module_bounds(const wchar_t *name, std::uintptr_t &base, std::size_t &size) {
    HMODULE module = GetModuleHandleW(name);
    if (module == nullptr)
        return false;
    const auto *dos = reinterpret_cast<const IMAGE_DOS_HEADER *>(module);
    if (dos->e_magic != IMAGE_DOS_SIGNATURE)
        return false;
    const auto *nt = reinterpret_cast<const IMAGE_NT_HEADERS *>(
        reinterpret_cast<const std::uint8_t *>(module) + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE)
        return false;
    base = reinterpret_cast<std::uintptr_t>(module);
    size = nt->OptionalHeader.SizeOfImage;
    return true;
}

// ---------------------------------------------------------------- the hooks ---

HRESULT __stdcall on_get_desc(void *self, void *desc) {
    const HRESULT result = g_get_desc_original(self, desc);
    if (SUCCEEDED(result) && readable(desc, aurora::vram::adapter_desc::kMinimumWritable)) {
        std::string detail;
        aurora::vram::apply_fields(static_cast<std::uint8_t *>(desc),
                                   aurora::vram::adapter_desc::kMinimumWritable, g_plan.desc,
                                   detail);
    }
    return result;
}

HRESULT __stdcall on_get_desc1(void *self, void *desc) {
    const HRESULT result = g_get_desc1_original(self, desc);
    if (SUCCEEDED(result) && readable(desc, aurora::vram::adapter_desc::kMinimumWritable)) {
        std::string detail;
        aurora::vram::apply_fields(static_cast<std::uint8_t *>(desc),
                                   aurora::vram::adapter_desc::kMinimumWritable, g_plan.desc1,
                                   detail);
    }
    return result;
}

HRESULT __stdcall on_query_video_memory(void *self, unsigned int node, unsigned int group,
                                        void *info) {
    const HRESULT result = g_query_vmi_original(self, node, group, info);
    if (SUCCEEDED(result) && group == aurora::vram::kSegmentGroupLocal &&
        info != nullptr && readable(info, aurora::vram::vmi::kSize)) {
        auto *bytes = static_cast<std::uint8_t *>(info);
        std::vector<aurora::vram::FieldWrite> fields{
            {aurora::vram::vmi::kBudget, g_plan.budget, "Budget"}};
        if (g_plan.write_available_reservation)
            fields.push_back({aurora::vram::vmi::kAvailableForReservation, g_plan.budget,
                              "AvailableForReservation"});
        std::string detail;
        aurora::vram::apply_fields(bytes, aurora::vram::vmi::kSize, fields, detail);
    }
    return result;
}

// ------------------------------------------------------------------- options ---

struct Options {
    std::uint64_t budget{aurora::vram::kDefaultBudget};
    bool enable_jump_scan{false};
    bool enable_budget_query{true};
    bool has_warning{false};
    std::string warning;
};

bool parse_u64(std::string_view text, std::uint64_t &out) {
    if (text.empty())
        return false;
    std::uint64_t value = 0;
    for (char c : text) {
        if (c < '0' || c > '9')
            return false;
        const std::uint64_t digit = static_cast<std::uint64_t>(c - '0');
        if (value > (0xFFFFFFFFFFFFFFFFull - digit) / 10)
            return false;
        value = value * 10 + digit;
    }
    out = value;
    return true;
}

Options load_options(const std::filesystem::path &game_dir) {
    Options options;
    std::error_code ec;
    const auto path = game_dir / kOptionsName;
    const auto status = std::filesystem::symlink_status(path, ec);
    if (ec || !std::filesystem::exists(status) || !std::filesystem::is_regular_file(status) ||
        std::filesystem::is_symlink(status))
        return options;
    std::ifstream input(path, std::ios::binary);
    if (!input)
        return options;
    std::string text((std::istreambuf_iterator<char>(input)), {});
    if (text.size() > 16 * 1024) {
        options.has_warning = true;
        options.warning = "options file exceeds 16 KiB; defaults used";
        return options;
    }

    std::size_t cursor = 0;
    while (cursor <= text.size()) {
        const auto end = text.find_first_of("\r\n", cursor);
        auto line = std::string_view(text).substr(
            cursor, end == std::string::npos ? std::string::npos : end - cursor);
        cursor = end == std::string::npos ? text.size() + 1 : end + 1;
        while (!line.empty() && (line.front() == ' ' || line.front() == '\t'))
            line.remove_prefix(1);
        while (!line.empty() && (line.back() == ' ' || line.back() == '\t'))
            line.remove_suffix(1);
        if (line.empty() || line.front() == ';' || line.front() == '#')
            continue;
        const auto equals = line.find('=');
        if (equals == std::string_view::npos)
            continue;
        auto key = line.substr(0, equals);
        auto value = line.substr(equals + 1);
        while (!key.empty() && key.back() == ' ')
            key.remove_suffix(1);
        while (!value.empty() && value.front() == ' ')
            value.remove_prefix(1);

        if (key == "BudgetBytes") {
            std::uint64_t parsed = 0;
            if (!parse_u64(value, parsed)) {
                options.has_warning = true;
                options.warning = "BudgetBytes is not a decimal integer; default used";
            } else {
                options.budget = parsed;
            }
        } else if (key == "EnableBudgetQuery") {
            options.enable_budget_query = value != "0";
        } else if (key == "EnableJumpScan") {
            options.enable_jump_scan = value == "1";
        }
    }
    return options;
}

// -------------------------------------------------------------- installation ---

void remove_hooks() {
    if (g_hook_count > 0)
        MH_DisableHook(MH_ALL_HOOKS);
    MH_Uninitialize();
    g_hook_count = 0;
}

bool install_hook(void *target, void *detour, void **original, const char *label) {
    const MH_STATUS status = MH_CreateHook(target, detour, original);
    if (status != MH_OK) {
        log(std::string("MH_CreateHook failed for ") + label + " (status " +
            std::to_string(static_cast<int>(status)) + "); nothing installed");
        return false;
    }
    ++g_hook_count;
    return true;
}

bool ensure_dxgi_interface() {
    using CreateFactoryFn = HRESULT(__stdcall *)(const void *, void **);
    const auto create =
        reinterpret_cast<CreateFactoryFn>(GetProcAddress(GetModuleHandleW(L"dxgi.dll"),
                                                        "CreateDXGIFactory1"));
    if (create == nullptr) {
        log("dxgi.dll has no CreateDXGIFactory1; disabled");
        return false;
    }
    // IID_IDXGIFactory4, verified accepted by CreateDXGIFactory1 on this machine.
    static const std::uint8_t kFactory4[16] = {0x02, 0xEA, 0xC6, 0x1B, 0x36, 0xEF, 0x4F, 0x46,
                                               0xBF, 0x0C, 0x21, 0xCA, 0x39, 0xE5, 0x16, 0x8A};
    const HRESULT hr = create(kFactory4, &g_factory);
    if (FAILED(hr) || g_factory == nullptr) {
        log("CreateDXGIFactory1 failed; disabled");
        return false;
    }
    void **factory_vtbl = *reinterpret_cast<void ***>(g_factory);
    using EnumAdapters1Fn = HRESULT(__stdcall *)(void *, unsigned int, void **);
    const auto enum_adapters = reinterpret_cast<EnumAdapters1Fn>(factory_vtbl[12]);
    if (enum_adapters(nullptr, 0, &g_adapter) != S_OK || g_adapter == nullptr) {
        log("EnumAdapters1(0) failed; disabled");
        return false;
    }
    static const std::uint8_t kAdapter3[16] = {0xA4, 0x67, 0x59, 0x64, 0x92, 0x13, 0x10, 0x43,
                                               0xA7, 0x98, 0x80, 0x53, 0xCE, 0x3E, 0x93, 0xFD};
    using QueryInterfaceFn = HRESULT(__stdcall *)(void *, const void *, void **);
    void **adapter_vtbl = *reinterpret_cast<void ***>(g_adapter);
    const auto query_interface = reinterpret_cast<QueryInterfaceFn>(adapter_vtbl[0]);
    if (query_interface(g_adapter, kAdapter3, &g_adapter3) != S_OK || g_adapter3 == nullptr) {
        log("IDXGIAdapter3 unavailable; only the descriptor hooks are used");
    }
    return true;
}

void scan_loop();

DWORD WINAPI scan_thread(LPVOID) {
    Sleep(5000);
    while (InterlockedCompareExchange(&g_stop, 0, 0) == 0) {
        scan_loop();
        Sleep(8000);
    }
    return 0;
}

// Disables the 6-byte JB runs the reference targets. Only runs when explicitly
// enabled: the marker is not present in the on-disk image, so this path can only
// be tested against a live, unpacked process.
void scan_loop() {
    std::uintptr_t base = 0;
    std::size_t size = 0;
    if (!module_bounds(nullptr, base, size))
        return;
    const std::uintptr_t limit = base + 0x200000000ull;
    std::uintptr_t address = base;
    std::size_t markers = 0;
    std::size_t patched = 0;
    MEMORY_BASIC_INFORMATION info{};
    while (address < limit && VirtualQuery(reinterpret_cast<const void *>(address), &info,
                                           sizeof(info)) != 0) {
        const auto region = reinterpret_cast<std::uintptr_t>(info.BaseAddress);
        const std::size_t region_size = info.RegionSize;
        if (info.State == MEM_COMMIT && (info.Protect & 0x64) != 0 && region_size > 0 &&
            region_size < 0x40000000ull) {
            auto *data = reinterpret_cast<std::uint8_t *>(region);
            const auto hits = aurora::vram::scan_marker(data, region_size);
            for (std::size_t offset : hits) {
                std::string detail;
                const auto window = aurora::vram::scan_window(data, region_size, offset, true, detail);
                ++markers;
                patched += window.patched_now;
            }
        }
        address = region + region_size;
        if (address == 0)
            break;
    }
    log("jump scan: " + std::to_string(markers) + " marker(s), " +
        std::to_string(patched) + " bound check(s) disabled");
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;
    log("initialising");

    const auto options = load_options(context.game_dir);
    if (options.has_warning)
        log("options: " + options.warning);
    g_plan = aurora::vram::make_plan(options.budget);
    g_plan.write_budget_query = options.enable_budget_query;
    log("target budget " + hex_u64(g_plan.budget) + " bytes");

    std::uintptr_t dxgi_base = 0;
    std::size_t dxgi_size = 0;
    if (!module_bounds(L"dxgi.dll", dxgi_base, dxgi_size)) {
        log("dxgi.dll is not loaded; disabled");
        return true;
    }
    if (!ensure_dxgi_interface())
        return true;

    const auto *adapter_vtable = *reinterpret_cast<const std::uint64_t *const *>(g_adapter);
    if (!aurora::vram::slot_is_plausible(adapter_vtable, aurora::vram::slot::kGetDesc, dxgi_base,
                                         dxgi_size) ||
        !aurora::vram::slot_is_plausible(adapter_vtable, aurora::vram::slot::kGetDesc1, dxgi_base,
                                         dxgi_size)) {
        log("adapter vtable does not look like dxgi's; disabled");
        return true;
    }

    const MH_STATUS init = MH_Initialize();
    if (init != MH_OK && init != MH_ERROR_ALREADY_INITIALIZED) {
        log("MH_Initialize failed; disabled");
        return true;
    }

    if (!install_hook(reinterpret_cast<void *>(adapter_vtable[aurora::vram::slot::kGetDesc]),
                      reinterpret_cast<void *>(&on_get_desc),
                      reinterpret_cast<void **>(&g_get_desc_original), "GetDesc") ||
        !install_hook(reinterpret_cast<void *>(adapter_vtable[aurora::vram::slot::kGetDesc1]),
                      reinterpret_cast<void *>(&on_get_desc1),
                      reinterpret_cast<void **>(&g_get_desc1_original), "GetDesc1")) {
        remove_hooks();
        return true;
    }

    if (options.enable_budget_query && g_adapter3 != nullptr) {
        const auto *adapter3_vtable = *reinterpret_cast<const std::uint64_t *const *>(g_adapter3);
        if (aurora::vram::slot_is_plausible(adapter3_vtable,
                                            aurora::vram::slot::kQueryVideoMemoryInfo, dxgi_base,
                                            dxgi_size)) {
            if (!install_hook(
                    reinterpret_cast<void *>(
                        adapter3_vtable[aurora::vram::slot::kQueryVideoMemoryInfo]),
                    reinterpret_cast<void *>(&on_query_video_memory),
                    reinterpret_cast<void **>(&g_query_vmi_original), "QueryVideoMemoryInfo")) {
                remove_hooks();
                return true;
            }
        } else {
            log("IDXGIAdapter3::QueryVideoMemoryInfo slot is not inside dxgi.dll; "
                "budget-query hook skipped");
        }
    }

    const MH_STATUS enabled = MH_EnableHook(MH_ALL_HOOKS);
    if (enabled != MH_OK) {
        log("MH_EnableHook failed; nothing installed");
        remove_hooks();
        return true;
    }
    log(std::to_string(g_hook_count) + " hook(s) installed");

    if (options.enable_jump_scan) {
        HANDLE thread = CreateThread(nullptr, 0, scan_thread, nullptr, 0, nullptr);
        if (thread != nullptr) {
            CloseHandle(thread);
            log("jump scan enabled (marker is absent from the on-disk image; this path is "
                "unverified)");
        } else {
            log("jump scan requested but the thread could not be created");
        }
    } else {
        log("jump scan disabled (EnableJumpScan=1 turns it on)");
    }
    return true;
}

// Present so a future unload path can unhook; the loader does not call it today.
extern "C" __declspec(dllexport) void VramBypassStop(void) {
    InterlockedExchange(&g_stop, 1);
    MH_DisableHook(MH_ALL_HOOKS);
    MH_Uninitialize();
    g_hook_count = 0;
}
