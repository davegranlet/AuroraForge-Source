#include "mod_manifest.hpp"
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

namespace fs = std::filesystem;

void require(bool value, const char *message) {
    if (!value) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

void write_index(const fs::path &mods, const std::string &text) {
    fs::create_directories(mods);
    std::ofstream out(mods / "aurora-cak-index.txt", std::ios::binary);
    out << text;
}

int main() {
    const auto root = fs::temp_directory_path() / ("aurora-index-test-" + std::to_string(static_cast<long long>(std::rand())));
    const auto game = root / "game";
    const auto mods = game / "mods";
    fs::create_directories(mods);

    // Missing index: reported, not valid.
    {
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak"});
        require(!index.present, "missing index must report present=false");
        require(!index.valid, "missing index must report valid=false");
    }

    // Two enabled CAKs sharing a file: one conflict, case-insensitive.
    {
        write_index(mods,
                    "# index\ncak a.cak\nfile Audio/MusicList.jsfb\ncak b.cak\nfile audio/musiclist.jsfb\n");
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak", "b.cak"});
        require(index.present && index.valid, "index must parse");
        require(index.archives == 2, "two archives expected");
        require(index.files == 2, "two file lines expected");
        require(index.conflicts.size() == 1, "one case-insensitive conflict expected");
        require(index.conflicts[0].path == "audio/musiclist.jsfb", "conflict path not preserved");
        require(index.unindexed.empty(), "no unindexed CAKs expected");
    }

    // Same file twice inside one CAK is not a CAK-to-CAK conflict.
    {
        write_index(mods, "cak a.cak\nfile x/y.jsfb\nfile x/y.jsfb\n");
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak"});
        require(index.conflicts.empty(), "a duplicate inside one CAK is not a cross-CAK conflict");
    }

    // A conflict between two CAKs that are not both enabled is ignored.
    {
        write_index(mods, "cak a.cak\nfile shared.jsfb\ncak b.cak\nfile shared.jsfb\n");
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak"});
        require(index.conflicts.empty(), "disabled CAKs must not create conflicts");
    }

    // An enabled CAK with no entry is reported as unindexed.
    {
        write_index(mods, "cak a.cak\nfile only.jsfb\n");
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak", "new.cak"});
        require(index.unindexed.size() == 1 && index.unindexed[0] == "new.cak", "unindexed CAK must be reported");
    }

    // _textures.tdb is metadata carried by every Aurora CAK and must not conflict.
    {
        write_index(mods, "cak a.cak\nfile _textures.tdb\ncak b.cak\nfile _textures.tdb\n");
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak", "b.cak"});
        require(index.conflicts.empty(), "shared _textures.tdb must not be a conflict");
    }

    // A file line before any cak line is invalid.
    {
        write_index(mods, "file _textures.tdb\n");
        const auto index = secure_dcl::load_cak_file_index(game, {"a.cak"});
        require(index.present && !index.valid, "orphan file line must make the index invalid");
    }

    fs::remove_all(root);
    std::cout << "CAK file index tests passed\n";
    return 0;
}
