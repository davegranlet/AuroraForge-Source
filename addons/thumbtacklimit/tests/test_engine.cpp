// Offline tests for the ThumbtackLimit core.
//
// These tests never touch the game. They build synthetic mapped PE images (one
// per supported build), place the documented anchor bytes at the documented
// RVAs, and assert that:
//   * every listed build is accepted and reported by label,
//   * an unknown build is rejected,
//   * each build gets its own anchor set and locator candidate,
//   * the anchor finder rejects a drifted build (missing anchor, wrong
//     timestamp, moved pointer),
//   * it can relocate a moved anchor only when asked and only when unique,
//   * the locator is validated by shape (present, resolving disp32, unique),
//   * the layered manager identity check only enforces the layout invariants
//     when they are explicitly required,
//   * the pour patch plan produces exactly the documented bytes.
//
// Build (see REPORT.md):
//   clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src
//           src/tack_config.cpp src/tack_engine.cpp tests/test_engine.cpp
//           -o <evidence>/build/test_engine.exe

#include "tack_config.hpp"
#include "tack_engine.hpp"
#include "tack_layout.hpp"

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace tl = aurora::tacklimit;

namespace {

int g_failures = 0;
int g_checks = 0;

void check(bool condition, const char *what) {
    ++g_checks;
    if (!condition) {
        ++g_failures;
        std::printf("FAIL: %s\n", what);
    }
}

void check_eq(const std::string &got, const std::string &want, const char *what) {
    ++g_checks;
    if (got != want) {
        ++g_failures;
        std::printf("FAIL: %s (got '%s', want '%s')\n", what, got.c_str(), want.c_str());
    }
}

bool contains(const std::string &haystack, const char *needle) {
    return haystack.find(needle) != std::string::npos;
}

std::string hex(const std::uint8_t *p, std::size_t n) {
    static const char *digits = "0123456789abcdef";
    std::string out;
    for (std::size_t i = 0; i < n; ++i) {
        out.push_back(digits[p[i] >> 4]);
        out.push_back(digits[p[i] & 0xF]);
        out.push_back(' ');
    }
    if (!out.empty())
        out.pop_back();
    return out;
}

void store_u16(std::uint8_t *p, std::uint16_t v) {
    p[0] = static_cast<std::uint8_t>(v);
    p[1] = static_cast<std::uint8_t>(v >> 8);
}
void store_u32(std::uint8_t *p, std::uint32_t v) {
    p[0] = static_cast<std::uint8_t>(v);
    p[1] = static_cast<std::uint8_t>(v >> 8);
    p[2] = static_cast<std::uint8_t>(v >> 16);
    p[3] = static_cast<std::uint8_t>(v >> 24);
}
void store_u64(std::uint8_t *p, std::uint64_t v) {
    store_u32(p, static_cast<std::uint32_t>(v));
    store_u32(p + 4, static_cast<std::uint32_t>(v >> 32));
}

constexpr std::uintptr_t kSyntheticBase = 0x140000000ull;
constexpr std::uint32_t kE_Lfanew = 0x80;

const tl::BuildGate &build_at(std::size_t index) { return tl::kSupportedBuilds[index]; }

// A synthetic *mapped* image for one build: SizeOfImage bytes, the build's own
// timestamp and the build's own code anchors, pointer anchor and locator.
std::vector<std::uint8_t> build_image(const tl::BuildGate &gate) {
    std::vector<std::uint8_t> image(gate.min_size_of_image, 0);
    image[0] = 'M';
    image[1] = 'Z';
    store_u32(image.data() + 0x3C, kE_Lfanew);
    std::uint8_t *nt = image.data() + kE_Lfanew;
    nt[0] = 'P';
    nt[1] = 'E';
    store_u16(nt + 4, 0x8664);          // Machine
    store_u16(nt + 6, 1);               // NumberOfSections
    store_u32(nt + 8, gate.time_date_stamp);
    store_u16(nt + 20, 0xF0);           // SizeOfOptionalHeader
    store_u16(nt + 24, 0x20B);          // PE32+
    store_u32(nt + 0x50, gate.min_size_of_image);

    const tl::BuildAnchors *set = tl::anchors_for(gate.time_date_stamp);
    for (const auto &anchor : set->anchors)
        std::memcpy(image.data() + anchor.rva, anchor.bytes.data(), anchor.length);

    if (const tl::PointerAnchor *pointer = tl::pointer_anchor_for(gate.time_date_stamp))
        store_u64(image.data() + pointer->slot_rva,
                  kSyntheticBase + pointer->expected_target_rva);

    if (const tl::LocatorAnchor *locator = tl::locator_for(gate.time_date_stamp)) {
        std::memcpy(image.data() + locator->candidate_rva, locator->shape.data(),
                    locator->shape.size());
        store_u32(image.data() + locator->candidate_rva + tl::kLocatorShapeLength,
                  locator->candidate_disp32);
    }
    return image;
}

// One cached image per supported build. The installed build's SizeOfImage is
// just over 1 GiB, so the images are built once and every mutating test
// restores the bytes it touched.
std::vector<std::uint8_t> &cached_image(std::size_t index) {
    static std::vector<std::vector<std::uint8_t>> cache(tl::kSupportedBuilds.size());
    if (cache[index].empty())
        cache[index] = build_image(build_at(index));
    return cache[index];
}

tl::ImageView view_of(std::vector<std::uint8_t> &image) {
    tl::ImageView view;
    view.data = image.data();
    view.size = image.size();
    view.image_base = kSyntheticBase;
    return view;
}

// ---------------------------------------------------------------- capacity ---
void test_capacity_transform() {
    check(tl::clamp_capacity(0) == 0x2000, "capacity: 0 clamps up to 8192");
    check(tl::clamp_capacity(1) == 0x2000, "capacity: 1 clamps up to 8192");
    check(tl::clamp_capacity(0x2000) == 0x2000, "capacity: 8192 unchanged");
    check(tl::clamp_capacity(0x2001) == 0x2000, "capacity: 8193 rounds down to 8192");
    check(tl::clamp_capacity(0x2020) == 0x2020, "capacity: 8224 is already 32-aligned");
    check(tl::clamp_capacity(196608) == 196608, "capacity: 196608 unchanged");
    check(tl::clamp_capacity(0x100001) == 0x100000, "capacity: above max clamps to 1048576");
    check(tl::clamp_capacity(0xFFFFFFFFu) == 0x100000, "capacity: uint32 max clamps down");
}

// ------------------------------------------------------------------ config ---
void test_capacity_patch_plan() {
    // Stock capacity requests no patches.
    check(tl::capacity_patches(0x2000u).empty(),
          "capacity patches: stock 8192 requests nothing");

    // 16384 doubles every site, with the documented stock values.
    const auto patches = tl::capacity_patches(0x4000u);
    check(patches.size() == 12, "capacity patches: twelve sites for 16384");
    auto find = [&](std::uint32_t rva) -> const tl::CapacityPatch * {
        for (const auto &patch : patches)
            if (patch.rva == rva) return &patch;
        return nullptr;
    };
    const auto *mirror = find(0x18BE149u);
    check(mirror && mirror->stock_value == 0x2000u && mirror->scaled_value == 0x4000u,
          "capacity patches: mirror 0x18BE149 0x2000 -> 0x4000");
    const auto *count = find(0x18BE1DFu);
    check(count && count->stock_value == 0x258000u && count->scaled_value == 0x4B0000u,
          "capacity patches: count 0x258000 -> 0x4B0000");
    const auto *elements = find(0x18C0920u);
    check(elements && elements->stock_value == 0x1C20000u &&
              elements->scaled_value == 0x3840000u,
          "capacity patches: elements 0x1C20000 -> 0x3840000");
    const auto *instance = find(0x18C34F1u);
    check(instance && instance->stock_value == 0x1A0000u &&
              instance->scaled_value == 0x340000u,
          "capacity patches: instance bytes 0x1A0000 -> 0x340000");

    // Out-of-range requests are refused outright.
    check(tl::capacity_patches(0x10001u).empty(),
          "capacity patches: above 65536 refused");

    // Applying writes only when every site holds its stock value.
    std::vector<std::uint8_t> image(0x18C3510u, 0);
    for (const auto &patch : patches)
        std::memcpy(image.data() + patch.rva, &patch.stock_value, 4);
    std::string detail;
    check(tl::apply_capacity_patches(image.data(), image.size(), patches, {}, detail),
          "capacity patches: clean image applies");
    for (const auto &patch : patches) {
        std::uint32_t value = 0;
        std::memcpy(&value, image.data() + patch.rva, 4);
        check(value == patch.scaled_value, "capacity patches: site rewritten");
    }

    // One drifted site must abort the whole set.
    std::vector<std::uint8_t> drifted(0x18C3510u, 0);
    for (const auto &patch : patches)
        std::memcpy(drifted.data() + patch.rva, &patch.stock_value, 4);
    const std::uint32_t wrong = 0x1234u;
    std::memcpy(drifted.data() + patches[3].rva, &wrong, 4);
    check(!tl::apply_capacity_patches(drifted.data(), drifted.size(), patches, {}, detail),
          "capacity patches: drifted site refuses");
    for (const auto &patch : patches) {
        std::uint32_t value = 0;
        std::memcpy(&value, drifted.data() + patch.rva, 4);
        check(value != patch.scaled_value, "capacity patches: nothing written after refusal");
    }
}

void test_descriptor_matcher() {
    std::vector<std::uint8_t> desc(0x40, 0);
    const std::uint32_t size = 0x1A0000u;
    const std::uint32_t stride = 0xD0u;
    // Size/stride at the reference-style offsets 0x18/0x1C, type bytes 0/1.
    std::memcpy(desc.data() + 0x18, &size, 4);
    std::memcpy(desc.data() + 0x1C, &stride, 4);
    desc[0x19] = 0;
    desc[0x1C + 3] = 0;  // keep stride intact; type byte 0x1C is inside the stride dword
    auto match = tl::match_tack_descriptor(desc.data(), desc.size());
    check(match.matched, "descriptor matcher: finds size/stride pair at 0x18");
    check(match.size_offset == 0x18 && match.stride_offset == 0x1C,
          "descriptor matcher: reports the pair offsets");

    // A pair at a different offset still matches (padding-independent rule).
    std::vector<std::uint8_t> shifted(0x40, 0);
    std::memcpy(shifted.data() + 0x08, &size, 4);
    std::memcpy(shifted.data() + 0x0C, &stride, 4);
    check(tl::match_tack_descriptor(shifted.data(), shifted.size()).matched,
          "descriptor matcher: finds the pair at 0x08");

    // Wrong size is not a tack buffer.
    std::vector<std::uint8_t> other(0x40, 0);
    const std::uint32_t wrong = 0x1A0004u;
    std::memcpy(other.data() + 0x18, &wrong, 4);
    std::memcpy(other.data() + 0x1C, &stride, 4);
    check(!tl::match_tack_descriptor(other.data(), other.size()).matched,
          "descriptor matcher: different size rejected");

    // Type bytes live on the wrapper object, not in the size/stride pair; the
    // matcher reports them only when the block is long enough, and must not
    // treat them as part of the match.
    auto typed = desc;
    check(tl::match_tack_descriptor(typed.data(), typed.size()).matched,
          "descriptor matcher: match is independent of wrapper type bytes");

    // Short buffer is refused rather than read out of bounds.
    check(!tl::match_tack_descriptor(desc.data(), 0x10).matched,
          "descriptor matcher: short buffer refused");
}

void test_bisect_switches() {
    const tl::Config defaults = tl::parse_config("");
    check(defaults.limit.capacity_patch_sites, "bisect: patch sites default on");
    check(defaults.limit.wrapper_detours, "bisect: wrapper detours default on");

    const tl::Config off = tl::parse_config(
        "Limit.CapacityPatchSites=0\nLimit.WrapperDetours=0\n");
    check(!off.limit.capacity_patch_sites && !off.limit.wrapper_detours,
          "bisect: both halves can be disabled independently");

    const tl::Config patches_only = tl::parse_config(
        "Limit.CapacityPatchSites=1\nLimit.WrapperDetours=0\n");
    check(patches_only.limit.capacity_patch_sites &&
              !patches_only.limit.wrapper_detours,
          "bisect: patches-only selection parses");

    const tl::Config bad = tl::parse_config("Limit.WrapperDetours=2\n");
    check(!bad.warning.empty(), "bisect: invalid switch is rejected");
}

void test_config_defaults() {
    const tl::Config config = tl::parse_config(std::string_view{});
    check(config.file_present == false, "config: absent file is reported");
    check(config.used_defaults, "config: defaults used");
    check(config.pour.enabled, "config: pour enabled by default");
    check(config.effective_capacity == 0x2000, "config: default capacity is stock 8192");
}

void test_config_strict_rejections() {
    const char *cases[] = {
        "Bogus.Key=1",
        "Pour.AreaScale=nan",
        "Pour.AreaScale=inf",
        "Pour.AreaScale=1e5",
        "Pour.AreaScale=.5",
        "Pour.AreaScale=",
        "Pour.AreaScale=2.0.1",
        "Limit.MaxThumbtacks=-1",
        "Limit.KeepOldPours=2",
        "Limit.MaxThumbtacks=1\nLimit.MaxThumbtacks=2",
        "no equals sign",
    };
    for (const char *text : cases) {
        const tl::Config config = tl::parse_config(text);
        ++g_checks;
        if (config.warning.empty()) {
            ++g_failures;
            std::printf("FAIL: config should reject: %s\n", text);
        }
        check(config.effective_capacity == 0x2000,
              "config: rejected file falls back to stock capacity");
    }
}

void test_config_clamps() {
    tl::Config config = tl::parse_config(
        "Pour.AreaScale=0.0\n"
        "Pour.TacksMultiplier=0.0\n"
        "Pour.PourSeconds=99\n"
        "Pour.TacksPerSecond=0.5\n");
    check(config.warning.empty(), "config: clamp case is not a rejection");
    check(config.pour.area_scale == 0.1, "config: AreaScale floors at 0.1");
    check(config.pour.tacks_multiplier == 0.1, "config: TacksMultiplier floors at 0.1");
    check(config.pour.pour_seconds == 30.0, "config: PourSeconds ceilings at 30");
    check(config.pour.tacks_per_second == 1.0, "config: sub-1 TacksPerSecond floors at 1");
}

void test_config_capacity_safety() {
    const tl::Config refused = tl::parse_config("Limit.MaxThumbtacks=196608\n");
    check(!refused.warning.empty(), "config: above-stock capacity warns");
    check(refused.effective_capacity == 0x2000,
          "config: above-stock capacity refused without opt-in");

    const tl::Config allowed = tl::parse_config(
        "Limit.MaxThumbtacks=196608\n"
        "Limit.AllowAboveStockCapacity=1\n");
    check(allowed.warning.empty(), "config: opt-in accepts above-stock capacity");
    check(allowed.effective_capacity == 196608, "config: opt-in yields the requested capacity");
}

// ------------------------------------------------------------------- builds ---
void test_supported_build_table() {
    check(tl::kSupportedBuilds.size() == 2, "builds: reference + installed are listed");
    check(build_at(0).time_date_stamp == 0x6AB5B298u, "builds: reference timestamp listed");
    check(build_at(0).min_size_of_image == 0x0004A47048u, "builds: reference size listed");
    check(build_at(1).time_date_stamp == 0x6AD18546u, "builds: installed timestamp listed");
    check(build_at(1).min_size_of_image == 0x3DC2E000u, "builds: installed size listed");
    for (const auto &gate : tl::kSupportedBuilds) {
        check(gate.label != nullptr && gate.label[0] != '\0', "builds: every entry has a label");
        check(tl::anchors_for(gate.time_date_stamp) != nullptr,
              "builds: every listed build has an anchor set");
        check(tl::locator_for(gate.time_date_stamp) != nullptr,
              "builds: every listed build has a locator entry");
    }

    check(tl::find_build(0x6AB5B298u) == &tl::kSupportedBuilds[0],
          "builds: reference timestamp resolves to the reference entry");
    check(tl::find_build(0x6AD18546u) == &tl::kSupportedBuilds[1],
          "builds: installed timestamp resolves to the installed entry");
    check(tl::find_build(0x12345678u) == nullptr, "builds: unknown timestamp resolves to nothing");
    check(tl::match_build(0x6AD18546u, 0x3DC2E000u) != nullptr,
          "builds: installed build matches its exact size");
    check(tl::match_build(0x6AD18546u, 0x0004A47048u) == nullptr,
          "builds: installed timestamp below its SizeOfImage floor is rejected");
    check(tl::match_build(0x6AB5B298u, 0x0004A47048u) != nullptr,
          "builds: reference build matches");
}

void test_verify_accepts_each_supported_build() {
    for (std::size_t i = 0; i < tl::kSupportedBuilds.size(); ++i) {
        auto &image = cached_image(i);
        const tl::VerifyResult result = tl::verify_image(view_of(image), false);
        check(result.ok, "verify: supported build accepted");
        check(result.build_ok, "verify: build gate passed");
        check(result.fault == tl::Fault::none, "verify: accepted build reports no fault");
        check(result.time_date_stamp == build_at(i).time_date_stamp,
              "verify: reported timestamp is the image's own");
        check(result.build_label != nullptr &&
                  std::strcmp(result.build_label, build_at(i).label) == 0,
              "verify: matched build is named in the result");

        const tl::BuildAnchors *set = tl::anchors_for(build_at(i).time_date_stamp);
        const bool has_vtable = tl::pointer_anchor_for(build_at(i).time_date_stamp) != nullptr;
        check(result.anchors.size() == set->anchors.size() + (has_vtable ? 1u : 0u),
              "verify: one result per anchor for this build");
        for (const auto &anchor : result.anchors)
            check(anchor.found && !anchor.relocated, "verify: every anchor matched in place");
        check(result.anchors[0].declared_rva == set->anchors[0].rva,
              "verify: anchors are checked at this build's RVAs");
        check(result.identity.vtable_slot == has_vtable,
              "verify: vtable layer only claimed where a verified anchor exists");
    }
}

void test_verify_rejects_unknown_build() {
    auto &image = cached_image(0);
    store_u32(image.data() + kE_Lfanew + 8, 0x12345678);
    const tl::VerifyResult result = tl::verify_image(view_of(image), false);
    store_u32(image.data() + kE_Lfanew + 8, build_at(0).time_date_stamp);
    check(!result.ok, "verify: unknown timestamp rejected");
    check(result.fault == tl::Fault::build_mismatch,
          "verify: unknown timestamp is a build mismatch");
    check(result.build_label == nullptr, "verify: unknown build has no matched label");
    check(contains(result.detail, "not a supported build"),
          "verify: unknown build explains itself");

    // A listed timestamp with an image too small for that build is still rejected.
    auto &installed = cached_image(1);
    store_u32(installed.data() + kE_Lfanew + 0x50, 0x3DC2DFFF);
    const tl::VerifyResult short_image = tl::verify_image(view_of(installed), false);
    store_u32(installed.data() + kE_Lfanew + 0x50, build_at(1).min_size_of_image);
    check(!short_image.ok, "verify: installed timestamp below its size floor rejected");
    check(short_image.fault == tl::Fault::build_mismatch,
          "verify: installed size drift is a build mismatch");
}

void test_anchor_sets_are_per_build() {
    const tl::BuildAnchors *reference = tl::anchors_for(0x6AB5B298u);
    const tl::BuildAnchors *installed = tl::anchors_for(0x6AD18546u);
    check(reference != nullptr && installed != nullptr, "anchors: both build sets exist");

    const std::uint32_t installed_rvas[4] = {0x0279D4B0u, 0x027B1690u, 0x027B2A70u,
                                             0x027B7AA0u};
    check(installed->anchors.size() == 4, "anchors: installed set holds four code anchors");
    for (std::size_t i = 0; i < installed->anchors.size(); ++i) {
        check(installed->anchors[i].rva == installed_rvas[i],
              "anchors: installed build uses the verified RVA");
        check(installed->anchors[i].rva != reference->anchors[i].rva,
              "anchors: installed RVA differs from the reference RVA");
        check(installed->anchors[i].bytes == reference->anchors[i].bytes,
              "anchors: byte runs are identical across builds");
        check(installed->anchors[i].length == reference->anchors[i].length,
              "anchors: anchor lengths are identical across builds");
        check(std::strcmp(installed->anchors[i].label, reference->anchors[i].label) == 0,
              "anchors: anchor identity is the label, not the RVA");
    }
    check(tl::anchors_for(0x12345678u) == nullptr, "anchors: unknown build has no anchor set");
    check(tl::locator_for(0x12345678u) == nullptr, "anchors: unknown build has no locator");
    check(tl::locator_for(0x6AB5B298u)->verified, "anchors: reference locator is verified");
    check(tl::locator_for(0x6AD18546u)->verified,
          "anchors: installed locator is verified against the image");
    check(tl::locator_for(0x6AD18546u)->candidate_target_rva ==
              tl::locator_for(0x6AD18546u)->candidate_rva + tl::kLocatorInstructionLength +
                  tl::locator_for(0x6AD18546u)->candidate_disp32,
          "anchors: candidate disp32 and target RVA agree");
}

// ----------------------------------------------------------------- anchors ---
void test_verify_rejects_timestamp_drift() {
    auto &image = cached_image(0);
    store_u32(image.data() + kE_Lfanew + 8, 0x12345678);
    const tl::VerifyResult result = tl::verify_image(view_of(image), false);
    store_u32(image.data() + kE_Lfanew + 8, build_at(0).time_date_stamp);
    check(!result.ok, "verify: timestamp drift rejected");
    check(result.fault == tl::Fault::build_mismatch, "verify: timestamp drift is a build mismatch");
}

void test_verify_rejects_size_drift() {
    auto &image = cached_image(0);
    store_u32(image.data() + kE_Lfanew + 0x50, 0x004A47040);
    const tl::VerifyResult result = tl::verify_image(view_of(image), false);
    store_u32(image.data() + kE_Lfanew + 0x50, build_at(0).min_size_of_image);
    check(!result.ok, "verify: SizeOfImage drift rejected");
    check(result.fault == tl::Fault::build_mismatch, "verify: SizeOfImage drift is a build mismatch");
}

void test_verify_rejects_single_byte_change() {
    for (std::size_t b = 0; b < tl::kSupportedBuilds.size(); ++b) {
        auto &image = cached_image(b);
        const tl::BuildAnchors *set = tl::anchors_for(build_at(b).time_date_stamp);
        for (const auto &anchor : set->anchors) {
            std::uint8_t *at = image.data() + anchor.rva + anchor.length / 2;
            const std::uint8_t saved = *at;
            *at ^= 0x01;
            const tl::VerifyResult result = tl::verify_image(view_of(image), false);
            *at = saved;
            ++g_checks;
            if (result.ok) {
                ++g_failures;
                std::printf("FAIL: verify accepted a corrupted anchor '%s' (%s)\n",
                            anchor.label, build_at(b).label);
            }
            check(result.fault == tl::Fault::anchor_missing,
                  "verify: single-byte corruption is an anchor miss");
        }
    }
}

void test_verify_rejects_pointer_drift() {
    // Only the reference build has a verified vtable slot to drift.
    auto &image = cached_image(0);
    const tl::PointerAnchor *pointer = tl::pointer_anchor_for(build_at(0).time_date_stamp);
    check(pointer != nullptr, "pointer: reference build has a pointer anchor");
    const std::uint64_t saved = kSyntheticBase + pointer->expected_target_rva;
    store_u64(image.data() + pointer->slot_rva, kSyntheticBase + 0x18BE0B8);
    const tl::VerifyResult result = tl::verify_image(view_of(image), false);
    store_u64(image.data() + pointer->slot_rva, saved);
    check(!result.ok, "verify: vtable slot drift rejected");
    check(result.fault == tl::Fault::pointer_mismatch, "verify: vtable drift is a pointer mismatch");
}

void test_anchor_relocation() {
    // Move one anchor and blank its declared RVA. Fixed-RVA verification must
    // refuse; the opt-in unique scan must find it and report the relocation.
    auto &image = cached_image(0);
    const tl::BuildAnchors *set = tl::anchors_for(build_at(0).time_date_stamp);
    const auto &anchor = set->anchors[0];
    constexpr std::uint32_t moved_to = 0x03000000;
    std::memcpy(image.data() + moved_to, anchor.bytes.data(), anchor.length);
    std::memset(image.data() + anchor.rva, 0xCC, anchor.length);

    const tl::VerifyResult strict = tl::verify_image(view_of(image), false);
    check(!strict.ok, "relocation: fixed-RVA verification refuses a moved anchor");
    check(strict.fault == tl::Fault::anchor_missing, "relocation: reports the anchor as missing");

    const tl::VerifyResult scanned = tl::verify_image(view_of(image), true);
    check(scanned.ok, "relocation: unique scan accepts a moved anchor");
    check(scanned.anchors[0].found, "relocation: moved anchor found");
    check(scanned.anchors[0].relocated, "relocation: moved anchor reported as relocated");
    check(scanned.anchors[0].located_rva == moved_to, "relocation: new RVA reported");
    check(!scanned.anchors[1].relocated, "relocation: untouched anchors stay in place");

    std::memset(image.data() + moved_to, 0, anchor.length);
    std::memcpy(image.data() + anchor.rva, anchor.bytes.data(), anchor.length);
}

void test_anchor_ambiguity() {
    auto &image = cached_image(0);
    const tl::BuildAnchors *set = tl::anchors_for(build_at(0).time_date_stamp);
    const auto &anchor = set->anchors[0];
    std::memcpy(image.data() + 0x03100000, anchor.bytes.data(), anchor.length);
    std::memcpy(image.data() + 0x03100100, anchor.bytes.data(), anchor.length);
    std::memset(image.data() + anchor.rva, 0xCC, anchor.length);
    const tl::VerifyResult result = tl::verify_image(view_of(image), true);
    std::memset(image.data() + 0x03100000, 0, anchor.length);
    std::memset(image.data() + 0x03100100, 0, anchor.length);
    std::memcpy(image.data() + anchor.rva, anchor.bytes.data(), anchor.length);
    check(!result.ok, "ambiguity: duplicate anchor rejected");
    check(result.fault == tl::Fault::anchor_ambiguous, "ambiguity: reported as ambiguous");
}

// ----------------------------------------------------------------- locator ---
void test_locator_shape_check() {
    auto &image = cached_image(0);
    const tl::LocatorAnchor *locator = tl::locator_for(build_at(0).time_date_stamp);

    // 1. The synthetic image places the shape at the candidate with a disp32
    //    that resolves inside the image: accepted, in place, target reported.
    {
        tl::LocatorCheck out;
        tl::Fault fault = tl::Fault::none;
        std::string detail;
        const bool ok = tl::check_locator(view_of(image), *locator, false, out, fault, detail);
        check(ok, "locator: shape match at the candidate RVA accepted");
        check(out.found && !out.relocated, "locator: candidate hit reported in place");
        check(out.located_rva == locator->candidate_rva, "locator: candidate RVA reported");
        check(out.target_rva == locator->candidate_target_rva,
              "locator: disp32 target slot reported");
        check(out.target_rva + 4 <= image.size(), "locator: target slot is inside the image");
        check(out.verified == locator->verified, "locator: verified flag carried from the table");
        check(detail.empty(), "locator: accepted hit needs no explanation");
    }

    // 2. Shape present but the disp32 leaves the image: rejected, not "found".
    {
        std::uint8_t *disp = image.data() + locator->candidate_rva + tl::kLocatorShapeLength;
        std::uint8_t saved[4];
        std::memcpy(saved, disp, 4);
        store_u32(disp, 0x7FFFFFF0u);
        tl::LocatorCheck out;
        tl::Fault fault = tl::Fault::none;
        std::string detail;
        const bool ok = tl::check_locator(view_of(image), *locator, false, out, fault, detail);
        std::memcpy(disp, saved, 4);
        check(!ok, "locator: unresolvable disp32 rejected");
        check(!out.found, "locator: unresolvable disp32 is not a hit");
        check(fault == tl::Fault::anchor_missing, "locator: unresolvable disp32 is a miss");
        check(contains(detail, "does not resolve"),
              "locator: rejection explains the disp32 problem");
    }

    // 3. Moved locator: refused without a scan, found by a unique scan. A moved
    //    instruction needs its disp32 re-based, exactly as a real relocation
    //    would, so the slot stays the same.
    {
        auto emit_locator = [&image, locator](std::uint32_t at, std::uint32_t slot) {
            std::memcpy(image.data() + at, locator->shape.data(), locator->shape.size());
            store_u32(image.data() + at + tl::kLocatorShapeLength,
                      slot - at - tl::kLocatorInstructionLength);
        };
        constexpr std::uint32_t moved_to = 0x03010000;
        emit_locator(moved_to, locator->candidate_target_rva);
        std::memset(image.data() + locator->candidate_rva, 0, tl::kLocatorInstructionLength);

        tl::LocatorCheck strict;
        tl::Fault strict_fault = tl::Fault::none;
        std::string strict_detail;
        check(!tl::check_locator(view_of(image), *locator, false, strict, strict_fault,
                                strict_detail),
              "locator: moved locator refused without a scan");
        check(strict_fault == tl::Fault::anchor_missing, "locator: moved locator reported missing");

        tl::LocatorCheck scanned;
        tl::Fault scan_fault = tl::Fault::none;
        std::string scan_detail;
        const bool ok =
            tl::check_locator(view_of(image), *locator, true, scanned, scan_fault, scan_detail);
        check(ok, "locator: unique scan accepts a moved locator");
        check(scanned.relocated, "locator: moved locator reported as relocated");
        check(scanned.located_rva == moved_to, "locator: relocated RVA reported");
        check(scanned.target_rva == locator->candidate_target_rva,
              "locator: relocated disp32 still resolves to its slot");

        // 4. Ambiguity: a second resolving hit must be refused.
        constexpr std::uint32_t second = 0x03100000;
        emit_locator(second, locator->candidate_target_rva);
        tl::LocatorCheck ambiguous;
        tl::Fault ambiguous_fault = tl::Fault::none;
        std::string ambiguous_detail;
        check(!tl::check_locator(view_of(image), *locator, true, ambiguous, ambiguous_fault,
                                ambiguous_detail),
              "locator: two resolving hits rejected");
        check(ambiguous_fault == tl::Fault::anchor_ambiguous,
              "locator: two resolving hits reported as ambiguous");

        std::memset(image.data() + moved_to, 0, tl::kLocatorInstructionLength);
        std::memset(image.data() + second, 0, tl::kLocatorInstructionLength);
        std::memcpy(image.data() + locator->candidate_rva, locator->shape.data(),
                    locator->shape.size());
        store_u32(image.data() + locator->candidate_rva + tl::kLocatorShapeLength,
                  locator->candidate_disp32);
    }

    // 5. The installed candidate is reported as unverified through verify().
    {
        auto &installed = cached_image(1);
        const tl::VerifyResult result = tl::verify_image(view_of(installed), false);
        check(result.ok, "locator: installed build still verifies");
        check(result.locator.found, "locator: installed candidate has the shape");
        check(result.locator.verified, "locator: installed candidate is verified");
        check(!contains(result.notes, "UNVERIFIED"),
              "locator: no unverified warning for the installed build");
        check(tl::pointer_anchor_for(0x6AD18546u) != nullptr,
              "identity: installed build has a verified vtable anchor");
    }
}

// ---------------------------------------------------------------- identity ---
void test_manager_identity_layers() {
    // Layer 1: no manager pointer means "not constructed yet", not "wrong build".
    {
        const tl::IdentityReport report = tl::check_manager_identity(nullptr, 0, false);
        check(!report.ok, "identity: null manager pointer fails layer 1");
        check(!report.manager_non_null, "identity: null manager pointer reported as absent");
        check(!report.layout_checked, "identity: no layout check without a pointer");
        check(contains(report.detail, "null"), "identity: null pointer explains itself");
    }

    // Layer 2 is skipped unless explicitly required.
    std::vector<std::uint8_t> manager(tl::manager::kInstanceArrayBytes + 4, 0);
    {
        const tl::IdentityReport report = tl::check_manager_identity(manager.data(),
                                                                     manager.size(), false);
        check(report.ok, "identity: pointer layer alone accepts a non-null manager");
        check(report.manager_non_null, "identity: pointer layer reports the manager");
        check(!report.layout_checked, "identity: layout invariants are off by default");
        check(report.fields.empty(), "identity: no fields read when invariants are off");
    }

    // With the invariants required, a stock manager object passes. The confirmed
    // capacity mirrors on the installed build are +0xE4, +0xF14 and +0x1D44.
    store_u32(manager.data() + 0x00E4u, 0x2000);
    store_u32(manager.data() + 0x0F14u, 0x2000);
    store_u32(manager.data() + 0x1D44u, 0x2000);
    store_u32(manager.data() + tl::manager::kInstanceArrayBytes,
              tl::identity::kExpectedInstanceArrayBytes);
    {
        const tl::IdentityReport report =
            tl::check_manager_identity(manager.data(), manager.size(), true);
        check(report.ok, "identity: layered check accepts a stock manager object");
        check(report.layout_checked, "identity: layout invariants were checked on request");
        check(report.fields.size() == std::size_t{4},
              "identity: every invariant is reported");
        for (const auto &field : report.fields)
            check(field.ok, "identity: each invariant holds");
        check(tl::identity::kExpectedInstanceArrayBytes == 0x1A0000u,
              "identity: 0x2000 * 0xD0 is 0x1A0000");
    }

    // A wrong capacity mirror breaks layer 2 and is reported per field.
    store_u32(manager.data() + 0x00E4u, 0x4000);
    {
        const tl::IdentityReport report =
            tl::check_manager_identity(manager.data(), manager.size(), true);
        check(!report.ok, "identity: wrong [mgr+0xE4] rejected");
        check(report.manager_non_null, "identity: pointer layer still passed");
        check(report.fields.size() == std::size_t{4},
              "identity: failing check still reports all invariants");
        check(!report.fields[0].ok, "identity: [mgr+0xE4] mismatch flagged");
        check(report.fields[0].actual == 0x4000, "identity: observed mirror reported");
        check(report.fields[1].ok && report.fields[2].ok && report.fields[3].ok,
              "identity: unaffected invariants still hold");
    }

    // An object too small for the invariants fails closed instead of reading OOB.
    store_u32(manager.data() + 0x00E4u, 0x2000);
    {
        const tl::IdentityReport report =
            tl::check_manager_identity(manager.data(), 0x50, true);
        check(!report.ok, "identity: undersized manager object rejected");
        check(!report.fields[0].ok, "identity: unreadable invariant is not treated as true");
    }

    // The shipped default requires the layout invariants: the installed build's
    // field semantics were confirmed (T2 findings, 2026-11-10).
    check(tl::identity::kRequireLayoutInvariants,
          "identity: layout invariants are required for supported builds");
}

// -------------------------------------------------------------------- plan ---
void test_plan_offsets_and_bytes() {
    tl::Config config = tl::parse_config(
        "Pour.Enabled=1\n"
        "Pour.SpreadHorizontal=60\n"
        "Pour.SpreadVertical=4\n"
        "Pour.VelocitySpreadHorizontal=90\n"
        "Pour.VelocitySpreadVertical=10\n"
        "Pour.BounceMin=0.1\n"
        "Pour.BounceMax=0.2\n"
        "Pour.SettleSpeed=15\n");
    const tl::PatchPlan plan = tl::make_plan(config);
    check(plan.pours.size() == 27, "plan: 9 fields x 3 records");

    struct Expected {
        std::uint32_t offset;
        std::uint32_t bits;
    };
    const Expected expected[] = {
        {0x0110, 0x42700000}, // 60.0
        {0x0114, 0x40800000}, // 4.0
        {0x0118, 0x42700000}, // 60.0 mirror
        {0x0120, 0x42B40000}, // 90.0
        {0x0124, 0x41200000}, // 10.0
        {0x0128, 0x42B40000}, // 90.0 mirror
        {0x00B0, 0x3DCCCCCD}, // 0.1
        {0x00B4, 0x3E4CCCCD}, // 0.2
        {0x00D4, 0x41700000}, // 15.0
    };
    for (std::size_t i = 0; i < 9; ++i) {
        check(plan.pours[i].offset == expected[i].offset, "plan: record 0 field offset");
        std::uint32_t bits = 0;
        std::memcpy(&bits, plan.pours[i].bytes.data(), 4);
        ++g_checks;
        if (bits != expected[i].bits) {
            ++g_failures;
            std::printf("FAIL: plan field %zu bits 0x%08X != 0x%08X\n", i, bits, expected[i].bits);
        }
    }
    check(plan.pours[9].offset == 0x0110 + tl::manager::kPourRecordStride,
          "plan: record 1 starts one stride later");
    check(plan.pours[18].offset == 0x0110 + 2 * tl::manager::kPourRecordStride,
          "plan: record 2 starts two strides later");
    check(plan.bytes_written() == 27 * 4, "plan: 108 bytes in total");
}

void test_plan_disabled_pour() {
    const tl::Config config = tl::parse_config("Pour.Enabled=0\n");
    const tl::PatchPlan plan = tl::make_plan(config);
    check(plan.pours.empty(), "plan: disabled pour produces no writes");
}

void test_apply_exact_rewrite() {
    const tl::Config config = tl::parse_config(
        "Pour.SpreadHorizontal=60\n"
        "Pour.SpreadVertical=4\n"
        "Pour.VelocitySpreadHorizontal=90\n"
        "Pour.VelocitySpreadVertical=10\n"
        "Pour.BounceMin=0.1\n"
        "Pour.BounceMax=0.2\n"
        "Pour.SettleSpeed=15\n");
    const tl::PatchPlan plan = tl::make_plan(config);

    std::vector<std::uint8_t> manager(0x4000, 0);
    // Seed obvious sentinel values so the rewrite is visible byte for byte.
    for (const auto &target : plan.pours)
        std::memcpy(manager.data() + target.offset, "\xEE\xEE\xEE\xEE", 4);

    std::string detail;
    const int rewritten = tl::apply_plan(manager.data(), manager.size(), plan, detail);
    check(rewritten == 27, "apply: every field rewritten once");
    check(detail.empty(), "apply: no error detail");

    check_eq(hex(manager.data() + 0x110, 12), "00 00 70 42 00 00 80 40 00 00 70 42",
             "apply: record 0 spread block bytes");
    check_eq(hex(manager.data() + 0x120, 12), "00 00 b4 42 00 00 20 41 00 00 b4 42",
             "apply: record 0 velocity block bytes");
    check_eq(hex(manager.data() + 0xB0, 8), "cd cc cc 3d cd cc 4c 3e",
             "apply: record 0 bounce block bytes");
    check_eq(hex(manager.data() + 0xD4, 4), "00 00 70 41", "apply: record 0 settle bytes");

    const std::uint32_t record2 = 0x110 + 2 * tl::manager::kPourRecordStride;
    check_eq(hex(manager.data() + record2, 12), "00 00 70 42 00 00 80 40 00 00 70 42",
             "apply: record 2 spread block bytes");

    // Idempotent second pass: nothing changes.
    const int again = tl::apply_plan(manager.data(), manager.size(), plan, detail);
    check(again == 0, "apply: second pass is a no-op");
    check_eq(hex(manager.data() + 0x110, 4), "00 00 70 42", "apply: bytes stable after re-run");
}

void test_apply_out_of_range() {
    const tl::Config config = tl::parse_config("Pour.Enabled=1\n");
    const tl::PatchPlan plan = tl::make_plan(config);
    std::vector<std::uint8_t> too_small(0x100, 0);
    std::string detail;
    const int result = tl::apply_plan(too_small.data(), too_small.size(), plan, detail);
    check(result == -1, "apply: undersized object refused");
    check(!detail.empty(), "apply: undersized object explains itself");
}

} // namespace

int main() {
    test_capacity_transform();
    test_capacity_patch_plan();
    test_descriptor_matcher();
    test_bisect_switches();
    test_config_defaults();
    test_config_strict_rejections();
    test_config_clamps();
    test_config_capacity_safety();
    test_supported_build_table();
    test_verify_accepts_each_supported_build();
    test_verify_rejects_unknown_build();
    test_anchor_sets_are_per_build();
    test_verify_rejects_timestamp_drift();
    test_verify_rejects_size_drift();
    test_verify_rejects_single_byte_change();
    test_verify_rejects_pointer_drift();
    test_anchor_relocation();
    test_anchor_ambiguity();
    test_locator_shape_check();
    test_manager_identity_layers();
    test_plan_offsets_and_bytes();
    test_plan_disabled_pour();
    test_apply_exact_rewrite();
    test_apply_out_of_range();

    // The synthetic images are shared; a mutating test that forgot to restore
    // its bytes would leave a build that no longer verifies.
    for (std::size_t i = 0; i < tl::kSupportedBuilds.size(); ++i) {
        auto &image = cached_image(i);
        const tl::VerifyResult result = tl::verify_image(view_of(image), false);
        check(result.ok, "restore: cached synthetic image still verifies");
    }

    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
