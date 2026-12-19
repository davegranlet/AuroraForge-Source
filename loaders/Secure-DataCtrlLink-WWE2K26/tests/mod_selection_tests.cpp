#include "mod_selection.hpp"

#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>

namespace fs = std::filesystem;

void require(bool value, const char *message) {
    if (!value) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

fs::path temp_root() {
    const auto base = fs::temp_directory_path() / "aurora-mod-selection-tests";
    fs::remove_all(base);
    fs::create_directories(base / "mods");
    fs::create_directories(base / "sound");
    return base;
}

void write(const fs::path &path, const char *text) {
    std::ofstream output(path, std::ios::binary | std::ios::trunc);
    output << text;
}

int main() {
    const auto root = temp_root();

    require(!secure_dcl::load_mod_selection(root).present, "missing selection should not be present");

    write(secure_dcl::mod_selection_path(root),
          R"({"version":1,"mods":[{"name":"base.cak","enabled":true},{"name":"off.cak","enabled":false}]})");
    auto loaded = secure_dcl::load_mod_selection(root);
    require(loaded.present && loaded.valid && loaded.entries.size() == 2, "valid selection did not load");
    require(loaded.entries[0].enabled && !loaded.entries[1].enabled, "enabled flags were not preserved");

    write(secure_dcl::mod_selection_path(root),
          R"({"version":1,"mods":[{"name":"HideCtrlData.hidelink.cak","enabled":true}]})");
    auto hidePayload = secure_dcl::load_mod_selection(root);
    require(hidePayload.present && hidePayload.valid && hidePayload.entries.size() == 1,
            "hide payload CAK was rejected");
    require(hidePayload.entries[0].enabled, "hide payload CAK was not enabled");

    write(secure_dcl::mod_selection_path(root),
          R"({"version":1,"mods":[{"name":"../bad.cak","enabled":true}]})");
    require(!secure_dcl::load_mod_selection(root).valid, "traversal was accepted");

    write(root / "mods" / "base.cak", "x");
    write(root / "mods" / "extra.CAK", "x");
    write(root / "mods" / "HideCtrlData.hidelink.cak", "x");
    write(root / "sound" / "Custom_Music.pck", "x");
    write(root / "sound" / "music.pck", "x");
    secure_dcl::ModManifest manifest;
    manifest.present = true;
    manifest.valid = true;
    manifest.cak_order = {"base.cak"};
    manifest.package_order = {"Custom_Music.pck"};
    const auto discovered = secure_dcl::discover_mods(root, manifest);
    require(discovered.size() == 4, "unexpected discovered mod count");
    require(discovered[0].name == "base.cak" && discovered[1].name == "Custom_Music.pck" &&
                discovered[2].name == "extra.CAK" && discovered[3].name == "HideCtrlData.hidelink.cak",
            "discovered mods were not de-duplicated and sorted");

    write(secure_dcl::mod_selection_path(root),
          R"({"version":1,"mods":[{"name":"base.cak","enabled":false}]})");
    auto merged = secure_dcl::merge_discovered(secure_dcl::load_mod_selection(root), discovered);
    require(!secure_dcl::selection_enabled(merged, "base.cak"), "stored disabled state was lost");
    require(secure_dcl::selection_enabled(merged, "extra.CAK"), "new mod should default to enabled");
    require(secure_dcl::selection_enabled(merged, "HideCtrlData.hidelink.cak"),
            "hide payload CAK should be selectable");

    require(secure_dcl::save_mod_selection(root, merged), "selection save failed");
    const auto roundtrip = secure_dcl::load_mod_selection(root);
    require(roundtrip.valid && roundtrip.entries.size() == 4, "selection roundtrip failed");
    require(!secure_dcl::selection_enabled(roundtrip, "base.cak"), "roundtrip lost disabled state");

    fs::remove_all(root);
    std::cout << "PASS: mod selection defaults, overrides, all names, and roundtrip\n";
}
