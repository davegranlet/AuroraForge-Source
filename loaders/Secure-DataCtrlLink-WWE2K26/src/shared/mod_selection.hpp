#pragma once
#include "mod_manifest.hpp"

#include <filesystem>
#include <string>
#include <vector>

namespace secure_dcl {

struct ModSelectionEntry {
    std::string name;
    bool enabled{true};
    bool package{false};
};

struct ModSelection {
    bool present{};
    bool valid{};
    std::vector<ModSelectionEntry> entries;
    std::string error;
};

// Direct-child mod filenames only.

std::filesystem::path mod_selection_path(const std::filesystem::path &game_dir);
ModSelection load_mod_selection(const std::filesystem::path &game_dir);
bool save_mod_selection(const std::filesystem::path &game_dir, const ModSelection &selection);

// Merge manifest entries and direct-child mods/sound packages into one list.
// Stored enabled flags win; every newly discovered normal mod defaults to on.
std::vector<ModSelectionEntry> discover_mods(const std::filesystem::path &game_dir,
                                             const ModManifest &manifest);
ModSelection merge_discovered(const ModSelection &stored,
                              const std::vector<ModSelectionEntry> &discovered);
bool selection_enabled(const ModSelection &selection, const std::string &name);

} // namespace secure_dcl
