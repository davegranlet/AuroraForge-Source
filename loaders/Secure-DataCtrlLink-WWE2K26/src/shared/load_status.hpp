#pragma once

#include <string>
#include <vector>

namespace secure_dcl {

// One loader-wide view of what the loader listed, loaded and rejected. The loader
// fills it from its real code paths; overlays and toasts read it instead of
// parsing DataCtrlLink.log. The loader mutates it on its startup path, so readers
// see a settled value once plugin initialization has finished.
struct LoadStatus {
    // Addons: plugins/*.ftrib.
    int addons_listed{};
    int addons_loaded{};
    int addons_rejected{};
    std::vector<std::string> addon_rejections; // "file.ftrib: reason"

    // CAK archives: mods/*.cak.
    int caks_listed{};
    int caks_queued{};
    int caks_rejected{};
    std::vector<std::string> cak_rejections; // "file.cak: reason"

    bool manifest_primary_ok{};
    bool manifest_imported_ok{};

    // One line, safe for both DataCtrlLink.log and the in-game toast.
    std::string summary_line() const;
};

// Clears every counter, rejection and manifest flag.
void reset_load_status();

// The single instance the loader mutates.
LoadStatus &load_status();
const LoadStatus &current_load_status();

// Points this module's accessors at the orchestrator's instance. Plug-ins call
// this with PluginContext::load_status so loader, plugins and the overlay share
// one record instead of one static per DLL. A null pointer keeps the local copy.
void bind_load_status(LoadStatus *shared);

// Recording helpers keep counts and rejection text in step. Reasons are recorded
// already formatted for a user, exactly as the loader logs them.
void record_addon_loaded();
void record_addon_rejection(const std::string &filename, const std::string &reason);
void record_cak_queued();
void record_cak_rejection(const std::string &filename, const std::string &reason);

} // namespace secure_dcl
