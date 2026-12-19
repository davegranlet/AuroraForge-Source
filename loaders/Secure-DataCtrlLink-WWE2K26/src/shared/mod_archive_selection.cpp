#include "mod_archive_selection.hpp"

#include <algorithm>
#include <cctype>
#include <string>
#include <unordered_map>
#include <utility>

namespace secure_dcl {
namespace {
constexpr const char *kPrimaryManifestName = "manifest.json";
constexpr const char *kImportedManifestName = "manifest.imported.json";

std::string lower(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return value;
}

void plan_source(const ModManifest &manifest, const char *label, bool imported,
                 const std::filesystem::path &mods_dir, const ModSelection &selection,
                 std::size_t max_archives, ModArchiveLookup lookup, ModArchivePlan &plan,
                 std::unordered_map<std::string, std::string> &seen) {
    for (const auto &name : manifest.cak_order) {
        if (!selection_enabled(selection, name)) {
            ++plan.disabled;
            plan.messages.push_back("DISABLED CAK " + name + ": disabled in mod-selection.json");
            continue;
        }
        const auto folded = lower(name);
        const auto already = seen.find(folded);
        if (already != seen.end()) {
            plan.messages.push_back("SKIPPED CAK " + name + ": already enabled by " +
                                    already->second);
            continue;
        }
        seen.emplace(folded, label);
        std::filesystem::path resolved;
        if (lookup == nullptr || !lookup(mods_dir, name, resolved)) {
            ++plan.rejected;
            plan.rejections.push_back(name + ": not present in mods");
            plan.messages.push_back("REJECTED CAK " + name + ": not present in mods");
            continue;
        }
        if (plan.archives.size() >= max_archives) {
            ++plan.rejected;
            plan.rejections.push_back(name + ": MaxCakArchives limit reached");
            plan.messages.push_back("REJECTED CAK " + name + ": MaxCakArchives limit reached");
            continue;
        }
        plan.archives.push_back({name, std::move(resolved), imported});
        if (imported)
            ++plan.from_imported;
        else
            ++plan.from_manifest;
    }
}
} // namespace

ModArchivePlan plan_mod_archives(const std::filesystem::path &mods_dir,
                                 const ModManifest &primary, const ModManifest &imported,
                                 const ModSelection &selection, std::size_t max_archives,
                                 ModArchiveLookup lookup) {
    ModArchivePlan plan;
    std::unordered_map<std::string, std::string> seen;

    if (!primary.present) {
        plan.messages.push_back(std::string("WARN: [ModLoader] ") + kPrimaryManifestName +
                                " not present in mods; no mod CAKs enabled");
    } else if (!primary.valid) {
        plan.messages.push_back(std::string("ERROR: [ModLoader] ") + kPrimaryManifestName +
                                " invalid: " + primary.error +
                                "; no mod CAKs enabled (fail closed)");
    } else {
        plan_source(primary, kPrimaryManifestName, false, mods_dir, selection, max_archives,
                    lookup, plan, seen);
    }

    if (imported.present) {
        if (!imported.valid) {
            plan.messages.push_back(std::string("ERROR: [ModLoader] ") + kImportedManifestName +
                                    " invalid: " + imported.error +
                                    "; skipping it, primary selection unchanged");
        } else {
            plan_source(imported, kImportedManifestName, true, mods_dir, selection, max_archives,
                        lookup, plan, seen);
        }
    }

    plan.messages.push_back("CAK selection summary: " + std::string(kPrimaryManifestName) +
                            "=" + std::to_string(plan.from_manifest) + ' ' +
                            kImportedManifestName + "=" + std::to_string(plan.from_imported) +
                            " disabled=" + std::to_string(plan.disabled) +
                            " rejected=" + std::to_string(plan.rejected) +
                            " total=" + std::to_string(plan.archives.size()));
    return plan;
}

} // namespace secure_dcl
