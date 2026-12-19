// Aurora Forge loader plugin: alternate-attire class-id range.
//
// Aurora's loader (loaders/Secure-DataCtrlLink-WWE2K26) calls PluginInit once,
// on a background thread, after the game module is mapped. This plugin is the
// replacement for the reference "Alt Attire Render Limit Unlocker v2" addon.
//
// Fail-closed by construction: the core returns a plan and only a plan with
// status "applied" is ever written. Every anchor is verified first, so a build
// that moves the code disables the plugin instead of corrupting it.
//
// Integration (lead):
//   1. copy src/attire_limit.* and src/plugin_entry.cpp into
//      loaders/Secure-DataCtrlLink-WWE2K26/src/plugins/alt_attire_limit/
//   2. add the .cpp to the plugin compile list in build.ps1
//   3. add the resulting AuroraForge.AltAttireLimit.ftrib hash to
//      src/core/addon_registry.hpp
// Nothing in the loader tree is modified by this folder.

#include "attire_limit.hpp"
#include "logging.hpp"
#include "plugin_interface.hpp"

#include <windows.h>

#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>

namespace {

secure_dcl::PluginContext g_context;

std::size_t module_size(HMODULE module) {
    const auto *base = reinterpret_cast<const std::uint8_t *>(module);
    const auto *dos = reinterpret_cast<const IMAGE_DOS_HEADER *>(base);
    if (!dos || dos->e_magic != IMAGE_DOS_SIGNATURE) return 0;
    const auto *nt = reinterpret_cast<const IMAGE_NT_HEADERS *>(base + dos->e_lfanew);
    if (!nt || nt->Signature != IMAGE_NT_SIGNATURE) return 0;
    if (nt->FileHeader.Machine != IMAGE_FILE_MACHINE_AMD64) return 0;
    return nt->OptionalHeader.SizeOfImage;
}

// Rewrite one byte of the mapped image. Returns false if the page could not be
// made writable or the write did not stick.
bool write_byte(void *target, std::uint8_t value) {
    DWORD previous = 0;
    if (!VirtualProtect(target, 1, PAGE_EXECUTE_READWRITE, &previous)) return false;
    *static_cast<std::uint8_t *>(target) = value;
    FlushInstructionCache(GetCurrentProcess(), target, 1);
    DWORD ignored = 0;
    VirtualProtect(target, 1, previous, &ignored);
    return *static_cast<const std::uint8_t *>(target) == value;
}

std::string hex(std::size_t value) {
    char buffer[32] = {};
    std::snprintf(buffer, sizeof(buffer), "0x%zX", value);
    return buffer;
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;

    const auto *image = reinterpret_cast<const std::uint8_t *>(g_context.game_module);
    const std::size_t size = module_size(g_context.game_module);
    if (size == 0) {
        g_context.log("Alt Attire Range: game module headers unreadable; nothing patched");
        return true;
    }

    const auto plan = aurora::attire_limit::plan_patches(
        image, size, aurora::attire_limit::kDefaultLimit);

    if (plan.status == aurora::attire_limit::Status::already_applied) {
        g_context.log("Alt Attire Range: already applied (" + aurora::attire_limit::describe(plan) +
                      ")");
        return true;
    }
    if (!plan.ok()) {
        g_context.log("Alt Attire Range: " + aurora::attire_limit::describe(plan) +
                      "; nothing patched (unsupported build)");
        return true;
    }

    for (const auto &write : plan.writes) {
        void *target = const_cast<std::uint8_t *>(image) + write.first;
        if (!write_byte(target, write.second)) {
            g_context.log("Alt Attire Range: write failed at image offset " + hex(write.first) +
                          "; plugin left partially applied, restart the game");
            return true;
        }
        g_context.log("Alt Attire Range: image offset " + hex(write.first) + " 0x" +
                      hex(aurora::attire_limit::kStockLimit) + " -> " + hex(write.second) +
                      " (alt attire class ids 0x14.." +
                      hex(aurora::attire_limit::kBaseClassId + write.second) + ")");
    }

    g_context.log("Alt Attire Range: enabled. " +
                  std::to_string(static_cast<unsigned>(aurora::attire_limit::kDefaultLimit) + 1) +
                  " alternate attires addressable (class ids 0x14.." +
                  hex(aurora::attire_limit::kBaseClassId + aurora::attire_limit::kDefaultLimit) +
                  ")");
    return true;
}
