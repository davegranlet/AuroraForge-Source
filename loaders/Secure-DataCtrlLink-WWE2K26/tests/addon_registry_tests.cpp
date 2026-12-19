#include "addon_registry.hpp"

#include <cstdlib>
#include <iostream>

namespace {

void require(bool condition, const char *message) {
    if (!condition) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

} // namespace

int main() {
    using secure_dcl::approved_addon_for_filename;
    require(approved_addon_for_filename("AuroraForge.CAKModLoader.ftrib") != nullptr,
            "CAK addon was not approved");
    require(approved_addon_for_filename("auroraforge.custommusicloader.ftrib") != nullptr,
            "case-insensitive Windows filename lookup failed");
    require(approved_addon_for_filename("mod_loader.ftrib") == nullptr,
            "legacy generic addon name was approved");
    require(approved_addon_for_filename("unknown.ftrib") == nullptr,
            "unknown addon was approved");
    require(approved_addon_for_filename("AuroraForge.CustomMusicLoader.ftrib.dll") == nullptr,
            "suffix-confusion addon was approved");
    require(secure_dcl::approved_addon_for_hash("AuroraForge.CAKModLoader.ftrib",
                                               "accc2bdd9418f870695be8cc4fdecf5ad6434c5db7b1a290eb1ee8cdac282a89") != nullptr,
            "the 2026-11-18 CAK loader hash was not approved");
    require(secure_dcl::approved_addon_for_hash("AuroraForge.CustomMusicLoader.ftrib",
                                               "964e5f371d066392313323fe926bf33e733a2fb05ef0a429ef3edbd51c1f9591") != nullptr,
            "the 2026-11-18 music loader hash was not approved");
    require(secure_dcl::approved_addon_for_hash("AuroraForge.CAKModLoader.ftrib",
                                               "0000000000000000000000000000000000000000000000000000000000000000") == nullptr,
            "an unknown CAK loader hash was approved");
    std::cout << "Addon registry tests passed\n";
}

