#include "load_status.hpp"

#include <iostream>
#include <stdexcept>
#include <string>

namespace {

void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}

void pass(const char *name) {
    std::cout << "PASS: " << name << '\n';
}

} // namespace

int main() try {
    using secure_dcl::current_load_status;
    using secure_dcl::load_status;
    using secure_dcl::record_addon_loaded;
    using secure_dcl::record_addon_rejection;
    using secure_dcl::record_cak_queued;
    using secure_dcl::record_cak_rejection;
    using secure_dcl::reset_load_status;

    // Field accumulation across the loader paths.
    reset_load_status();
    load_status().addons_listed = 3;
    record_addon_loaded();
    record_addon_loaded();
    record_addon_rejection("AuroraForge.Extra.ftrib", "not approved");
    load_status().caks_listed = 4;
    record_cak_queued();
    record_cak_queued();
    record_cak_queued();
    record_cak_rejection("broken.cak", "unexpected CAK magic/version");
    load_status().manifest_primary_ok = true;
    require(current_load_status().addons_listed == 3, "addons_listed did not accumulate");
    require(current_load_status().addons_loaded == 2, "addons_loaded did not accumulate");
    require(current_load_status().addons_rejected == 1, "addons_rejected did not accumulate");
    require(current_load_status().caks_listed == 4, "caks_listed did not accumulate");
    require(current_load_status().caks_queued == 3, "caks_queued did not accumulate");
    require(current_load_status().caks_rejected == 1, "caks_rejected did not accumulate");
    require(current_load_status().manifest_primary_ok, "primary manifest flag was not stored");
    require(!current_load_status().manifest_imported_ok, "imported manifest flag default changed");
    require(load_status().addons_loaded == current_load_status().addons_loaded,
            "load_status and current_load_status are not the same instance");
    pass("field accumulation");

    // Rejection text is recorded as "file: reason", already user-facing.
    reset_load_status();
    record_addon_rejection("AuroraForge.Extra.ftrib",
                           "filename is not in this loader's approved addon registry");
    record_cak_rejection("broken.cak",
                         "unexpected CAK magic/version (not a WWE 2K26 CAK - import it with Aurora Forge first)");
    require(current_load_status().addon_rejections.size() == 1, "one addon rejection expected");
    require(current_load_status().addon_rejections.front() ==
                "AuroraForge.Extra.ftrib: filename is not in this loader's approved addon registry",
            "addon rejection formatting is wrong");
    require(current_load_status().cak_rejections.size() == 1, "one CAK rejection expected");
    require(current_load_status().cak_rejections.front() ==
                "broken.cak: unexpected CAK magic/version (not a WWE 2K26 CAK - import it with Aurora Forge first)",
            "CAK rejection formatting is wrong");
    require(current_load_status().addons_rejected == 1, "addon rejection was not counted");
    require(current_load_status().caks_rejected == 1, "CAK rejection was not counted");
    pass("rejection formatting");

    // Summary line: zero counts.
    reset_load_status();
    require(current_load_status().summary_line() ==
                "Addons 0 listed, 0 loaded, 0 rejected; CAKs 0 listed, 0 queued, 0 rejected; "
                "manifest.json not ok, manifest.imported.json not ok",
            "zero-count summary line is wrong");
    pass("summary line with zero counts");

    // Summary line: non-zero counts and both manifests valid.
    reset_load_status();
    load_status().addons_listed = 3;
    load_status().addons_loaded = 2;
    load_status().addons_rejected = 1;
    load_status().caks_listed = 4;
    load_status().caks_queued = 3;
    load_status().caks_rejected = 1;
    load_status().manifest_primary_ok = true;
    load_status().manifest_imported_ok = true;
    require(current_load_status().summary_line() ==
                "Addons 3 listed, 2 loaded, 1 rejected; CAKs 4 listed, 3 queued, 1 rejected; "
                "manifest.json ok, manifest.imported.json ok",
            "non-zero summary line is wrong");
    pass("summary line with non-zero counts");

    // Reset clears counters, rejections and manifest flags.
    reset_load_status();
    const auto &reset_status = current_load_status();
    require(reset_status.addons_listed == 0 && reset_status.addons_loaded == 0 &&
                reset_status.addons_rejected == 0,
            "reset left addon counters behind");
    require(reset_status.caks_listed == 0 && reset_status.caks_queued == 0 &&
                reset_status.caks_rejected == 0,
            "reset left CAK counters behind");
    require(reset_status.addon_rejections.empty() && reset_status.cak_rejections.empty(),
            "reset left rejection text behind");
    require(!reset_status.manifest_primary_ok && !reset_status.manifest_imported_ok,
            "reset left manifest flags set");
    pass("reset behaviour");

    std::cout << "ALL PASS: load status model\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << "FAIL: " << error.what() << '\n';
    return 1;
}
