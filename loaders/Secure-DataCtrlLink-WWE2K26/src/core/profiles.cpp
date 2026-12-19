#include "profiles.hpp"
#include <algorithm>
#include <array>
#include <cstring>

namespace secure_dcl {

namespace {

const std::vector<GameProfile> kProfiles = {
    {
        "v1.14",
        "7f558607bd6881c4547d752ea107fb03282a2980e47ef19ade597e096de4a0e9",
        0x2811A91,
        0x2811BFC,
        0x27E0E50
    },
    {
        "v1.16",
        "5f82c813e905ceb96053280cf3488f7f54bc35258c1a0eb027355d45f6c56da7",
        0x2806591,
        0x28066FC,
        0x27D5950
    },
    {
        "Steam 2026-09-25",
        "48adfde192352a529a215a05381bc754a8a9a360d86858e654086363360c9cea",
        0x2812ED1,
        0x281303C,
        0x27E2290,
        0x4D716B0
    },
    {
        "Steam 2026-10-08",
        "7a540792a9a41a42c38f32d3e2776e816704ab863344c04c0c2ce9052dcf6574",
        0x28142C1,
        0x281442C,
        0x27E3680
    },
    {
        "Steam 2026-10-28",
        "7f9c2461bdb4a662d8a25012baeaec73ce0c7f0429c6b77395bbe9232f63fdd5",
        0x28146E1,
        0x281484C,
        0x27E3AA0,
        0x4D7A920
    },
    {
        "Steam 2026-11-18",
        "56e11438a76a74fa9c201dcc98e789157dd718b25ffe247e5e8aa1da397adf6c",
        0x2814F51,
        0x28150BC,
        0x27E42D0
        // The registry pointer site moved independently of the code sections in this
        // build and could not be verified, so it stays 0 and registry-dependent
        // diagnostics stay off rather than reading an unrelated address.
    },
    {
        "ORIG",
        "dfb08c59f547ccd9c2a5820dd7520af064ca93d8642959b9f005e0c6f2958466",
        0x27B5FC1,
        0x27B612C,
        0x2784BD0
    }
};

bool is_stock_archive_name(const std::string& name) {
    if (name.length() < 13 || name.length() > 16) return false;
    
    // Pattern: bakedfile[0-9]+.cak
    std::string lower = name;
    std::transform(lower.begin(), lower.end(), lower.begin(), ::tolower);
    
    if (!lower.starts_with("bakedfile") || !lower.ends_with(".cak")) return false;
    
    for (size_t i = 9; i < lower.length() - 4; ++i) {
        if (!std::isdigit(static_cast<unsigned char>(lower[i]))) return false;
    }
    return true;
}

} // namespace

const GameProfile* get_profile(const std::string& sha256) {
    auto it = std::find_if(kProfiles.begin(), kProfiles.end(),
                           [&sha256](const GameProfile& p) { return p.sha256 == sha256; });
    return (it != kProfiles.end()) ? &(*it) : nullptr;
}

const GameProfile* get_profile_by_signatures(const std::uint8_t* image, std::size_t image_size,
                                             const std::string& image_sha256) {
    // Fallback for a Steam hotfix that changes the whole-file hash while leaving the
    // hook code unchanged. The mount site is located by a 16-byte anchor taken from
    // the 2026-10-28 build; every other site keeps a fixed distance from it, and
    // those distances are identical in every listed profile (v1.14, v1.16, 09-25,
    // 10-08, 10-28). If the anchor is missing or ambiguous we refuse: mounting at a
    // guessed address is worse than not mounting.
    static constexpr std::array<std::uint8_t, 16> kMountAnchor{
        0x48, 0x8b, 0xcd, 0x44, 0x3b, 0xf0, 0x74, 0x1a,
        0x44, 0x89, 0x74, 0x24, 0x20, 0xe8, 0x4d, 0x04};
    static constexpr std::array<std::uint8_t, 6> kSignaturePrefix{
        0x08, 0x41, 0x3b, 0xd8, 0x72, 0xee};
    constexpr std::size_t kSignatureDelta = 0x16B;
    constexpr std::size_t kPhaseBack = 0x30C81;
    constexpr std::size_t kResolveRecordBack = 0x1741;
    constexpr std::size_t kResolveNameBack = 0xB81;
    constexpr std::size_t kBlobNameBack = 0x1641;
    constexpr std::size_t kPurgeBack = 0xFEED61;

    if (!image || image_size <= kMountAnchor.size())
        return nullptr;

    std::size_t found = 0;
    std::size_t hits = 0;
    for (std::size_t index = 0; index + kMountAnchor.size() <= image_size; ++index) {
        if (image[index] != kMountAnchor[0])
            continue;
        if (std::memcmp(image + index, kMountAnchor.data(), kMountAnchor.size()) != 0)
            continue;
        found = index;
        if (++hits > 1)
            return nullptr;
    }
    if (hits != 1)
        return nullptr;

    const std::size_t mount_rva = found;
    const std::size_t signature_rva = mount_rva + kSignatureDelta;
    if (signature_rva + kSignaturePrefix.size() > image_size)
        return nullptr;
    if (std::memcmp(image + signature_rva, kSignaturePrefix.data(), kSignaturePrefix.size()) != 0)
        return nullptr;
    if (mount_rva <= kPhaseBack || mount_rva <= kPurgeBack ||
        mount_rva <= kResolveRecordBack || mount_rva <= kResolveNameBack ||
        mount_rva <= kBlobNameBack)
        return nullptr;

    // The worker calls this once during startup; retain a stable object for the
    // plugin context pointer. Its name deliberately does not claim an exact build.
    static GameProfile signature_profile{
        "Steam-compatible (hook signatures verified)", "", 0, 0, 0, 0};
    signature_profile.mount_rva = mount_rva;
    signature_profile.signature_rva = signature_rva;
    signature_profile.phase_rva = mount_rva - kPhaseBack;
    // A derived registry pointer is not safe: the data section does not shift with
    // the code. Leave it zero so registry-dependent paths are skipped instead of
    // reading an unrelated address.
    signature_profile.registry_pointer_rva = 0;
    signature_profile.sha256 = image_sha256;
    return &signature_profile;
}

bool is_stock_archive(const std::string& name) {
    return is_stock_archive_name(name);
}

} // namespace secure_dcl
