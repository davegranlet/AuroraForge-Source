#include "mod_archive_selection.hpp"

#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <map>
#include <string>
#include <utility>
#include <vector>

namespace {

// Stand-in for the real mods/ directory: names mapped to a direct child path.
std::map<std::string, std::string> g_present;

bool lookup(const std::filesystem::path &mods_dir, const std::string &name,
            std::filesystem::path &resolved) {
    const auto found = g_present.find(name);
    if (found == g_present.end())
        return false;
    resolved = mods_dir / found->second;
    return true;
}

secure_dcl::ModManifest manifest_of(std::vector<std::string> caks) {
    secure_dcl::ModManifest manifest;
    manifest.present = true;
    manifest.valid = true;
    manifest.cak_order = std::move(caks);
    return manifest;
}

secure_dcl::ModSelection selection_of(std::vector<std::pair<std::string, bool>> entries) {
    secure_dcl::ModSelection selection;
    selection.present = true;
    selection.valid = true;
    for (auto &entry : entries)
        selection.entries.push_back({entry.first, entry.second, false});
    return selection;
}

secure_dcl::ModManifest absent_manifest() {
    return {};
}

bool contains(const secure_dcl::ModArchivePlan &plan, const std::string &fragment) {
    for (const auto &message : plan.messages) {
        if (message.find(fragment) != std::string::npos)
            return true;
    }
    return false;
}

void require(bool value, const char *message) {
    if (!value) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

void manifest_only_selection() {
    g_present = {{"base.cak", "base.cak"}, {"stray.cak", "stray.cak"}};
    const auto plan = secure_dcl::plan_mod_archives(
        L"mods", manifest_of({"base.cak"}), absent_manifest(), {}, 32, lookup);
    require(plan.archives.size() == 1, "only the listed archive may be planned");
    require(plan.archives[0].name == "base.cak" && !plan.archives[0].imported,
            "the listed archive was not selected from manifest.json");
    require(plan.from_manifest == 1 && plan.from_imported == 0,
            "primary manifest count is wrong");
    require(contains(plan, "CAK selection summary: manifest.json=1 manifest.imported.json=0"),
            "summary line does not name the per-manifest counts");
    for (const auto &entry : plan.archives)
        require(entry.name != "stray.cak", "an unlisted archive was auto-enabled");
}

void imported_manifest_merge() {
    g_present = {{"base.cak", "base.cak"}, {"extra.cak", "extra.cak"}};
    const auto plan = secure_dcl::plan_mod_archives(
        L"mods", manifest_of({"base.cak"}), manifest_of({"extra.cak"}), {}, 32, lookup);
    require(plan.archives.size() == 2, "imported manifest entries were not merged");
    require(plan.archives[0].name == "base.cak" && plan.archives[1].name == "extra.cak",
            "primary manifest order must precede imported entries");
    require(!plan.archives[0].imported && plan.archives[1].imported,
            "imported provenance was not recorded");
    require(plan.from_manifest == 1 && plan.from_imported == 1,
            "per-manifest counts are wrong");
    require(contains(plan, "manifest.json=1 manifest.imported.json=1"),
            "summary line does not separate the two manifests");
}

void duplicate_across_manifests() {
    g_present = {{"base.cak", "base.cak"}};
    const auto plan = secure_dcl::plan_mod_archives(
        L"mods", manifest_of({"base.cak"}), manifest_of({"BASE.cak"}), {}, 32, lookup);
    require(plan.archives.size() == 1, "a name listed twice was planned twice");
    require(contains(plan, "SKIPPED CAK BASE.cak: already enabled by manifest.json"),
            "duplicate entry was not reported");
}

void missing_file_rejected() {
    g_present = {{"base.cak", "base.cak"}};
    const auto plan = secure_dcl::plan_mod_archives(
        L"mods", manifest_of({"base.cak", "ghost.cak"}), absent_manifest(), {}, 32, lookup);
    require(plan.archives.size() == 1, "a missing listed archive must not be substituted");
    require(plan.rejected == 1, "the missing archive was not counted as rejected");
    require(contains(plan, "REJECTED CAK ghost.cak: not present in mods"),
            "missing archive rejection was not logged by name");
}

void invalid_imported_manifest_skipped() {
    g_present = {{"base.cak", "base.cak"}, {"extra.cak", "extra.cak"}};
    auto broken = manifest_of({"extra.cak"});
    broken.valid = false;
    broken.error = "unknown manifest field";
    const auto plan =
        secure_dcl::plan_mod_archives(L"mods", manifest_of({"base.cak"}), broken, {}, 32, lookup);
    require(plan.archives.size() == 1 && plan.archives[0].name == "base.cak",
            "an invalid imported manifest changed the primary selection");
    require(plan.from_imported == 0, "an invalid imported manifest contributed archives");
    require(contains(plan, "ERROR: [ModLoader] manifest.imported.json invalid: unknown manifest "
                           "field; skipping it"),
            "invalid imported manifest error line is missing");
}

void invalid_primary_manifest_fails_closed() {
    g_present = {{"base.cak", "base.cak"}};
    auto broken = manifest_of({"base.cak"});
    broken.valid = false;
    broken.error = "expected comma in array";
    const auto plan =
        secure_dcl::plan_mod_archives(L"mods", broken, absent_manifest(), {}, 32, lookup);
    require(plan.archives.empty(), "an invalid primary manifest must enable nothing");
    require(contains(plan, "ERROR: [ModLoader] manifest.json invalid"),
            "invalid primary manifest error line is missing");
}

void absent_primary_manifest_enables_nothing() {
    g_present = {{"base.cak", "base.cak"}};
    const auto plan =
        secure_dcl::plan_mod_archives(L"mods", absent_manifest(), absent_manifest(), {}, 32, lookup);
    require(plan.archives.empty(), "a missing manifest.json must not enable stray archives");
    require(contains(plan, "no mod CAKs enabled"), "missing manifest.json was not reported");
}

void selection_disables_still_win() {
    g_present = {{"base.cak", "base.cak"}, {"extra.cak", "extra.cak"}};
    const auto plan =
        secure_dcl::plan_mod_archives(L"mods", manifest_of({"base.cak"}),
                                      manifest_of({"extra.cak"}),
                                      selection_of({{"extra.cak", false}}), 32, lookup);
    require(plan.archives.size() == 1 && plan.archives[0].name == "base.cak",
            "mod-selection.json disable was not honoured");
    require(plan.disabled == 1, "the disabled archive was not counted");
    require(contains(plan, "DISABLED CAK extra.cak: disabled in mod-selection.json"),
            "the disable was not logged");
}

void archive_limit_applies_to_listed_entries() {
    g_present = {{"a.cak", "a.cak"}, {"b.cak", "b.cak"}};
    const auto plan =
        secure_dcl::plan_mod_archives(L"mods", manifest_of({"a.cak", "b.cak"}),
                                      absent_manifest(), {}, 1, lookup);
    require(plan.archives.size() == 1, "MaxCakArchives was not enforced");
    require(contains(plan, "MaxCakArchives limit reached"),
            "the archive-limit rejection was not logged");
}

} // namespace

int main() {
    manifest_only_selection();
    imported_manifest_merge();
    duplicate_across_manifests();
    missing_file_rejected();
    invalid_imported_manifest_skipped();
    invalid_primary_manifest_fails_closed();
    absent_primary_manifest_enables_nothing();
    selection_disables_still_win();
    archive_limit_applies_to_listed_entries();
    std::cout << "PASS: manifest-only CAK selection, imported merge, and fail-closed rejection\n";
}
