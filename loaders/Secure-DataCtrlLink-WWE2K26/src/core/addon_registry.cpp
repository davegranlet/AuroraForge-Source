#include "addon_registry.hpp"

#include <algorithm>
#include <cctype>
#include <string>

namespace secure_dcl {

namespace {

bool same_filename(std::string_view left, std::string_view right) {
    return left.size() == right.size() &&
           std::equal(left.begin(), left.end(), right.begin(),
                      [](unsigned char a, unsigned char b) {
                          return std::tolower(a) == std::tolower(b);
                      });
}

} // namespace

const ApprovedAddon *approved_addon_for_filename(std::string_view filename) {
    const auto found = std::find_if(kApprovedAddons.begin(), kApprovedAddons.end(),
                                    [filename](const ApprovedAddon &addon) {
                                        return same_filename(filename, addon.filename);
                                    });
    return found == kApprovedAddons.end() ? nullptr : &*found;
}

bool is_approved_addon_filename(std::string_view filename) {
    return approved_addon_for_filename(filename) != nullptr;
}

const ApprovedAddon *approved_addon_for_hash(std::string_view filename,
                                              std::string_view sha256) {
    std::string wanted(sha256);
    std::transform(wanted.begin(), wanted.end(), wanted.begin(),
                   [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
    const auto found = std::find_if(kApprovedAddons.begin(), kApprovedAddons.end(),
                                    [filename, &wanted](const ApprovedAddon &addon) {
                                        if (!same_filename(filename, addon.filename))
                                            return false;
                                        std::string approved(addon.sha256);
                                        std::transform(approved.begin(), approved.end(), approved.begin(),
                                                       [](unsigned char ch) {
                                                           return static_cast<char>(std::tolower(ch));
                                                       });
                                        return approved == wanted;
                                    });
    return found == kApprovedAddons.end() ? nullptr : &*found;
}

} // namespace secure_dcl

