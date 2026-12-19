#pragma once
#include "mod_manifest.hpp"
#include "mod_selection.hpp"

#include <cstddef>
#include <filesystem>
#include <string>
#include <vector>

namespace secure_dcl {

struct ModArchivePlanEntry {
    std::string name;           // filename exactly as listed in the source manifest
    std::filesystem::path path; // resolved direct child of mods/
    bool imported{};            // listed by manifest.imported.json
};

struct ModArchivePlan {
    std::vector<ModArchivePlanEntry> archives;
    std::vector<std::string> messages; // operator-facing log lines, in order
    std::vector<std::string> rejections; // "name: reason", one per rejected archive
    std::size_t from_manifest{};
    std::size_t from_imported{};
    std::size_t disabled{};
    std::size_t rejected{};
};

// Resolve one manifest filename to a direct child of mods/. Returns false when the
// name cannot become a path or the target is not a present regular non-link file.
using ModArchiveLookup = bool (*)(const std::filesystem::path &mods_dir,
                                 const std::string &name,
                                 std::filesystem::path &resolved);

// Selection rule: only archives named by manifest.json and, when present and valid,
// manifest.imported.json are planned - primary order first. mod-selection.json
// disables still win. An invalid manifest contributes nothing (fail closed), and a
// listed archive missing from mods/ is rejected instead of being substituted.
ModArchivePlan plan_mod_archives(const std::filesystem::path &mods_dir,
                                 const ModManifest &primary, const ModManifest &imported,
                                 const ModSelection &selection, std::size_t max_archives,
                                 ModArchiveLookup lookup);

} // namespace secure_dcl
