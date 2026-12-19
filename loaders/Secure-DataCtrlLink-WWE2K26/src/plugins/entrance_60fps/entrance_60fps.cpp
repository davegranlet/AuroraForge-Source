#include "plugin_interface.hpp"
#include "logging.hpp"
#include "fps_patch.hpp"

#include <windows.h>

#include <atomic>
#include <cstdint>
#include <cstdio>
#include <string>

// Aurora Forge entrance 60 FPS patch.
//
// The reference tool is an external process that OpenProcess/WriteProcessMemory
// patches two absolute addresses once a second. This plug-in does the same job
// inside the game, from the loader, with anchors verified before any write.
//
// Only one of the reference tool's two addresses is real: 0x1446B8C24 is a
// 32-bit field that is 1 at rest. 0x1446B8C40 falls on the low byte of a
// neighbouring float and has no observable effect; it is not patched here.
//
// The write is repeated by a watchdog because the game can rewrite the field.
// Every failure disables the plug-in and logs a named reason.

namespace {

secure_dcl::PluginContext g_context;
std::atomic<bool> g_running{false};
HANDLE g_thread = nullptr;

bool readable_range(const void *address, std::size_t length) {
    MEMORY_BASIC_INFORMATION information{};
    if (VirtualQuery(address, &information, sizeof(information)) == 0) return false;
    if (information.State != MEM_COMMIT) return false;
    if (information.Protect & (PAGE_NOACCESS | PAGE_GUARD)) return false;
    const auto start = reinterpret_cast<std::uintptr_t>(address);
    const auto end = start + length;
    const auto region_end = reinterpret_cast<std::uintptr_t>(information.BaseAddress) + information.RegionSize;
    return end <= region_end;
}

std::string hex32(std::uint32_t value) {
    char buffer[16]{};
    std::snprintf(buffer, sizeof(buffer), "0x%08X", value);
    return buffer;
}

bool patch_once(std::uint32_t *record_head, std::uint32_t *field) {
    if (!readable_range(record_head, sizeof(std::uint32_t) * 2)) {
        g_context.log("Entrance 60 FPS: disabled - field is not readable");
        return false;
    }
    const std::uint32_t head = *record_head;
    const std::uint32_t current = *field;
    switch (secure_dcl::evaluate_entrance_fps_patch(head, current)) {
    case secure_dcl::FpsPatchDecision::already:
        return true;
    case secure_dcl::FpsPatchDecision::mismatch:
        g_context.log("Entrance 60 FPS: disabled - anchors do not match this game build (record=" +
                      hex32(head) + " field=" + hex32(current) + ")");
        return false;
    case secure_dcl::FpsPatchDecision::apply:
        break;
    }

    DWORD previous = 0;
    if (!VirtualProtect(field, sizeof(std::uint32_t), PAGE_READWRITE, &previous)) {
        g_context.log("Entrance 60 FPS: disabled - VirtualProtect failed (" +
                      std::to_string(GetLastError()) + ")");
        return false;
    }
    *field = secure_dcl::kEntranceFpsTargetValue;
    FlushInstructionCache(GetCurrentProcess(), field, sizeof(std::uint32_t));
    DWORD ignored = 0;
    VirtualProtect(field, sizeof(std::uint32_t), previous, &ignored);
    g_context.log("Entrance 60 FPS: patched field " + hex32(current) + " -> " +
                  hex32(secure_dcl::kEntranceFpsTargetValue));
    return true;
}

DWORD WINAPI watchdog(LPVOID parameter) {
    auto *field = static_cast<std::uint32_t *>(parameter);
    auto *record_head = reinterpret_cast<std::uint32_t *>(
        reinterpret_cast<std::uint8_t *>(field) - (secure_dcl::kEntranceFpsFieldRva - secure_dcl::kEntranceFpsRecordHeadRva));
    while (g_running.load()) {
        if (!patch_once(record_head, field)) {
            g_running.store(false);
            return 0;
        }
        Sleep(1000);
    }
    return 0;
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;
    if (!context.game_module) {
        g_context.log("Entrance 60 FPS: disabled - no game module");
        return true;
    }
    auto *field = reinterpret_cast<std::uint32_t *>(
        reinterpret_cast<std::uint8_t *>(context.game_module) + secure_dcl::kEntranceFpsFieldRva);
    auto *record_head = reinterpret_cast<std::uint32_t *>(
        reinterpret_cast<std::uint8_t *>(context.game_module) + secure_dcl::kEntranceFpsRecordHeadRva);

    g_context.log("Entrance 60 FPS: verifying record head and field");
    if (!patch_once(record_head, field)) {
        return true;
    }
    g_running.store(true);
    g_thread = CreateThread(nullptr, 0, watchdog, field, 0, nullptr);
    if (!g_thread) {
        g_running.store(false);
        g_context.log("Entrance 60 FPS: disabled - could not start the watchdog thread");
        return true;
    }
    g_context.log("Entrance 60 FPS: enabled");
    return true;
}
