#pragma once
#include <windows.h>
#include <string>
#include <filesystem>

namespace secure_dcl {

struct LoadStatus;

struct PluginContext {
    HMODULE game_module;
    std::filesystem::path game_dir;
    void (*log)(const std::string& message);
    const struct GameProfile* profile;
    // Appended last so previously built plug-ins keep working: the orchestrator's
    // load-status instance. Call bind_load_status() with it to share one record.
    LoadStatus *load_status = nullptr;
};

typedef bool (*PluginInitFn)(const PluginContext& context);

} // namespace secure_dcl
