// Aurora Forge — NoManagerEject loader plugin.
//
// Reimplemented behaviour: the referee never walks over to eject a manager and
// never performs the ejection, because the two game function pointers that do it
// are replaced with stubs that return 0.
//
// Fail-closed: every anchor is resolved and validated before a single byte is
// written. On any mismatch nothing is patched and the reason is logged.
//
// Integration: this file is meant to be compiled inside the loader tree
// (Secure-DataCtrlLink-WWE2K26) where "plugin_interface.hpp" resolves, and built
// as its own plugin DLL exactly like src/plugins/qol_skip/qol_skip.cpp.
// See REPORT.md for the build lines.

#include "plugin_interface.hpp"

#include "anchor_engine.hpp"
#include "no_manager_eject_table.hpp"
#include "win_image.hpp"

#include <windows.h>

#include <filesystem>
#include <string>

namespace {

namespace anchors = aurora::anchors;
namespace mpe = aurora::mpe;

secure_dcl::PluginContext g_context{};

void log_line(const std::string& text) {
    if (g_context.log != nullptr) g_context.log("NoManagerEject: " + text);
}

bool read_enabled(const std::filesystem::path& ini, const char* key) {
    const std::string path = ini.string();
    return GetPrivateProfileIntA("Settings", key, 1, path.c_str()) != 0;
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext& context) {
    g_context = context;

    const std::filesystem::path game_dir = context.game_dir;
    const std::filesystem::path ini = game_dir / "Plugins" / "NoManagerEject.ini";

    log_line("verifying anchors before patching");

    anchors::ModuleView view;
    std::string why;
    if (!anchors::build_module_view(context.game_module, view, why)) {
        log_line("cannot map the game module (" + why + "); nothing patched");
        return true;
    }

    bool enabled[2] = {read_enabled(ini, mpe::kEjectEntries[0].ini_key),
                       read_enabled(ini, mpe::kEjectEntries[1].ini_key)};

    std::string stub_error;
    std::uint8_t* stub = anchors::alloc_executable(0x10, mpe::kFalseStub, sizeof(mpe::kFalseStub),
                                                   stub_error);
    if (stub == nullptr) {
        log_line("could not allocate the stub (" + stub_error + "); nothing patched");
        return true;
    }
    std::uint8_t* stubs[2] = {stub, stub};

    anchors::Plan plan;
    const anchors::Image code = view.exec_image();
    const anchors::Image data = view.data_image();
    const bool ok = mpe::build_eject_plan(code, data, enabled, stubs, plan);

    for (const std::string& line : plan.log) log_line(line);

    if (!ok || !plan.ok) {
        log_line("anchors did not validate for this build; nothing patched");
        return true;
    }
    if (plan.writes.empty()) {
        log_line("nothing to patch");
        return true;
    }

    if (!anchors::commit_plan(plan, why)) {
        log_line("commit failed (" + why + "); all writes rolled back");
        return true;
    }

    log_line("enabled: " + std::to_string(plan.writes.size()) +
             " pointer slot(s) redirected to a false-returning stub");
    return true;
}
