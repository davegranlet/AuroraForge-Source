#include "profiles.hpp"
#include <cstdlib>
#include <cstring>
#include <iostream>
#include <vector>

void require(bool value, const char *message) {
    if (!value) {
        std::cerr << "FAIL: " << message << '\n';
        std::exit(1);
    }
}

int main() {
    constexpr std::size_t kSize = 0x4000000;
    constexpr std::size_t kMount = 0x1000000;
    constexpr std::size_t kSignatureDelta = 0x16B;
    constexpr std::size_t kPhaseBack = 0x30C81;
    static const std::uint8_t kAnchor[16] = {0x48, 0x8b, 0xcd, 0x44, 0x3b, 0xf0, 0x74, 0x1a,
                                             0x44, 0x89, 0x74, 0x24, 0x20, 0xe8, 0x4d, 0x04};
    static const std::uint8_t kPrefix[6] = {0x08, 0x41, 0x3b, 0xd8, 0x72, 0xee};

    std::vector<std::uint8_t> image(kSize, 0x90);
    std::memcpy(image.data() + kMount, kAnchor, sizeof(kAnchor));
    std::memcpy(image.data() + kMount + kSignatureDelta, kPrefix, sizeof(kPrefix));

    const auto *profile = secure_dcl::get_profile_by_signatures(image.data(), image.size(), "synthetic");
    require(profile != nullptr, "a shifted build with the mount anchor must be accepted");
    require(profile->mount_rva == kMount, "mount RVA must come from the anchor");
    require(profile->signature_rva == kMount + kSignatureDelta, "signature RVA must follow the mount");
    require(profile->phase_rva == kMount - kPhaseBack, "phase RVA must keep the known distance");
    require(profile->registry_pointer_rva == 0, "an unverified registry pointer must not be derived");

    // A second copy of the anchor makes the location ambiguous: refuse.
    std::memcpy(image.data() + 0x1000, kAnchor, sizeof(kAnchor));
    require(secure_dcl::get_profile_by_signatures(image.data(), image.size(), "synthetic") == nullptr,
            "an ambiguous anchor must be refused");
    std::memset(image.data() + 0x1000, 0x90, sizeof(kAnchor));

    // A missing signature prefix at the derived site means the layout moved.
    image[kMount + kSignatureDelta] = 0x00;
    require(secure_dcl::get_profile_by_signatures(image.data(), image.size(), "synthetic") == nullptr,
            "a moved signature site must be refused");
    image[kMount + kSignatureDelta] = kPrefix[0];

    // A missing anchor must be refused, never guessed.
    std::memset(image.data() + kMount, 0x90, sizeof(kAnchor));
    require(secure_dcl::get_profile_by_signatures(image.data(), image.size(), "synthetic") == nullptr,
            "a missing anchor must be refused");

    // The exact build hash still resolves to its named profile.
    const auto *exact = secure_dcl::get_profile("7f9c2461bdb4a662d8a25012baeaec73ce0c7f0429c6b77395bbe9232f63fdd5");
    require(exact != nullptr, "the installed 2026-10-28 build must still resolve by hash");
    require(exact->mount_rva == 0x28146E1, "the 2026-10-28 mount RVA must not change");

    const auto *patched = secure_dcl::get_profile("56e11438a76a74fa9c201dcc98e789157dd718b25ffe247e5e8aa1da397adf6c");
    require(patched != nullptr, "the 2026-11-18 build must resolve by hash");
    require(patched->mount_rva == 0x2814F51 && patched->signature_rva == 0x28150BC &&
                patched->phase_rva == 0x27E42D0,
            "the 2026-11-18 RVAs must match the validated scan");
    require(patched->registry_pointer_rva == 0, "the 2026-11-18 registry pointer must stay off");

    std::cout << "Profile signature tests passed\n";
    return 0;
}

