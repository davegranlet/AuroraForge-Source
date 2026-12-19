#pragma once
#include <filesystem>
#include <string>
#include <string_view>
#include <vector>

namespace secure_dcl {
struct ModManifest {
    bool present{};
    bool valid{};
    std::vector<std::string> cak_order;
    std::vector<std::string> package_order;
    std::string error;
};

ModManifest parse_mod_manifest(std::string_view json);

// Reads any manifest path. manifest.json and manifest.imported.json share one
// schema, so both are parsed by the same bounded parser. A missing path yields an
// absent manifest.
ModManifest load_mod_manifest_file(const std::filesystem::path &manifest_path);
std::filesystem::path mod_manifest_path(const std::filesystem::path &game_dir);
std::filesystem::path imported_mod_manifest_path(const std::filesystem::path &game_dir);
ModManifest load_mod_manifest(const std::filesystem::path &game_dir);

// Per-CAK file index written beside the manifest by Aurora when the manifest is saved. The loader
// uses it to refuse two enabled CAKs that supply the same file, whoever built them.
struct CakFileConflict {
    std::string path;
    std::string first_cak;
    std::string second_cak;
};

struct CakFileIndex {
    bool present{};
    bool valid{};
    std::size_t archives{};
    std::size_t files{};
    std::vector<CakFileConflict> conflicts;
    std::vector<std::string> unindexed;
    std::string error;
};

CakFileIndex load_cak_file_index(const std::filesystem::path &game_dir,
                                 const std::vector<std::string> &enabled_cak_names);
} // namespace secure_dcl
