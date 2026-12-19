// Offline tests for the alt attire class-id range patch table.
//
// The tests never touch the game: they build artificial images that contain the
// two anchor patterns and assert that the anchor finder and the rewrite logic
// behave exactly as the spec says. Build with clang++ (see tests/build-and-run.ps1).

#include "attire_limit.hpp"

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace {

int g_failures = 0;
int g_checks = 0;

#define CHECK(condition)                                                                          \
    do {                                                                                          \
        ++g_checks;                                                                               \
        if (!(condition)) {                                                                       \
            ++g_failures;                                                                         \
            std::printf("  FAIL %s:%d  %s\n", __FILE__, __LINE__, #condition);                     \
        }                                                                                         \
    } while (0)

using aurora::attire_limit::PatternByte;
using aurora::attire_limit::Plan;
using aurora::attire_limit::Status;

constexpr std::uint8_t kFiller = 0xCC;
constexpr std::uint8_t kLimit = aurora::attire_limit::kDefaultLimit;

// Pattern A, 30 bytes, one wildcard at index 27 (`lea rcx,[rbp+disp8]`).
const std::uint8_t kSiteA[30] = {0x41, 0x8D, 0x44, 0x24, 0xEC, 0x41, 0x0F, 0xB6, 0xCC, 0x3C,
                                 0x09, 0x41, 0x0F, 0x47, 0xC8, 0x0F, 0xB6, 0xD1, 0x83, 0xEA,
                                 0x14, 0x44, 0x0F, 0xB7, 0xC6, 0x48, 0x8D, 0x4D, 0x17, 0xE8};

// Pattern B, 19 bytes, five wildcards: rel32 of the call plus the `ja` displacement.
const std::uint8_t kSiteB[19] = {0xE8, 0x6E, 0x2B, 0xE8, 0xFF, 0x44, 0x0F, 0xB7, 0xE0, 0x66,
                                 0x83, 0xF8, 0x09, 0x77, 0x13, 0x41, 0x80, 0xC4, 0x14};

constexpr std::size_t kOffA = 0x140; // pattern A inside the artificial image
constexpr std::size_t kOffB = 0x800; // pattern B inside the artificial image
constexpr std::size_t kOffAImm = kOffA + 10;
constexpr std::size_t kOffBImm = kOffB + 12;
constexpr std::size_t kImageSize = 0x2000;

std::vector<std::uint8_t> make_image() {
    std::vector<std::uint8_t> image(kImageSize, kFiller);
    std::memcpy(image.data() + kOffA, kSiteA, sizeof(kSiteA));
    std::memcpy(image.data() + kOffB, kSiteB, sizeof(kSiteB));
    return image;
}

std::size_t count_differences(const std::vector<std::uint8_t> &a,
                              const std::vector<std::uint8_t> &b) {
    std::size_t n = 0;
    for (std::size_t i = 0; i < a.size() && i < b.size(); ++i) {
        if (a[i] != b[i]) ++n;
    }
    return n;
}

void test_anchor_found_and_exact_bytes() {
    std::printf("test: anchor found, exact rewritten bytes\n");
    auto image = make_image();
    const auto plan = aurora::attire_limit::plan_patches(image.data(), image.size(), kLimit);

    CHECK(plan.status == Status::applied);
    CHECK(plan.sites.size() == 2);
    CHECK(plan.sites[0].found);
    CHECK(plan.sites[0].patch_offset == kOffAImm);
    CHECK(plan.sites[0].observed == 0x09);
    CHECK(plan.sites[1].found);
    CHECK(plan.sites[1].patch_offset == kOffBImm);
    CHECK(plan.sites[1].observed == 0x09);
    CHECK(plan.writes.size() == 2);
    CHECK(plan.writes[0].first == kOffAImm && plan.writes[0].second == kLimit);
    CHECK(plan.writes[1].first == kOffBImm && plan.writes[1].second == kLimit);

    auto patched = image;
    aurora::attire_limit::apply_patches(patched.data(), patched.size(), kLimit);
    CHECK(patched[kOffAImm] == kLimit);
    CHECK(patched[kOffBImm] == kLimit);
    CHECK(count_differences(image, patched) == 2);

    // Everything outside the two immediates must be untouched.
    auto expected = image;
    expected[kOffAImm] = kLimit;
    expected[kOffBImm] = kLimit;
    CHECK(std::memcmp(expected.data(), patched.data(), expected.size()) == 0);
}

void test_wildcard_bytes_are_not_constraints() {
    std::printf("test: wildcard bytes are free\n");
    auto image = make_image();
    image[kOffA + 28] = 0x7F; // `lea rcx,[rbp+disp8]` displacement
    image[kOffB + 1] = 0xAA;  // rel32 of the call
    image[kOffB + 14] = 0x02; // `ja` displacement
    const auto plan = aurora::attire_limit::plan_patches(image.data(), image.size(), kLimit);
    CHECK(plan.status == Status::applied);
    CHECK(plan.sites[0].patch_offset == kOffAImm);
    CHECK(plan.sites[1].patch_offset == kOffBImm);
}

void test_missing_anchor_writes_nothing() {
    std::printf("test: missing anchor is fail-closed\n");
    auto image = make_image();
    std::memset(image.data() + kOffB, kFiller, sizeof(kSiteB));
    const auto before = image;
    const auto plan = aurora::attire_limit::apply_patches(image.data(), image.size(), kLimit);
    CHECK(plan.status == Status::anchor_missing);
    CHECK(plan.writes.empty());
    CHECK(std::memcmp(before.data(), image.data(), before.size()) == 0);
}

void test_ambiguous_anchor_writes_nothing() {
    std::printf("test: ambiguous anchor is fail-closed\n");
    auto image = make_image();
    std::memcpy(image.data() + 0x1000, kSiteA, sizeof(kSiteA));
    const auto before = image;
    const auto plan = aurora::attire_limit::apply_patches(image.data(), image.size(), kLimit);
    CHECK(plan.status == Status::anchor_ambiguous);
    CHECK(std::memcmp(before.data(), image.data(), before.size()) == 0);
}

void test_unexpected_byte_writes_nothing() {
    std::printf("test: unexpected byte at one site blocks both writes\n");
    auto image = make_image();
    image[kOffBImm] = 0x0A; // neither stock 0x09 nor requested 0x32
    const auto before = image;
    const auto plan = aurora::attire_limit::apply_patches(image.data(), image.size(), kLimit);
    CHECK(plan.status == Status::unexpected_bytes);
    CHECK(plan.writes.empty());
    CHECK(std::memcmp(before.data(), image.data(), before.size()) == 0);
}

void test_already_applied_is_idempotent() {
    std::printf("test: already applied is idempotent\n");
    auto image = make_image();
    aurora::attire_limit::apply_patches(image.data(), image.size(), kLimit);
    const auto before = image;
    const auto plan = aurora::attire_limit::apply_patches(image.data(), image.size(), kLimit);
    CHECK(plan.status == Status::already_applied);
    CHECK(plan.writes.empty());
    CHECK(std::memcmp(before.data(), image.data(), before.size()) == 0);
}

void test_limit_is_parameterised() {
    std::printf("test: limit is parameterised\n");
    auto image = make_image();
    const auto plan = aurora::attire_limit::apply_patches(image.data(), image.size(), 20);
    CHECK(plan.status == Status::applied);
    CHECK(image[kOffAImm] == 20);
    CHECK(image[kOffBImm] == 20);
}

void test_limit_range_is_enforced() {
    std::printf("test: limit range is enforced\n");
    auto image = make_image();
    CHECK(aurora::attire_limit::plan_patches(image.data(), image.size(), 0).status ==
          Status::limit_out_of_range);
    CHECK(aurora::attire_limit::plan_patches(image.data(), image.size(), 0xEC).status ==
          Status::limit_out_of_range);
    CHECK(aurora::attire_limit::plan_patches(image.data(), image.size(),
                                             aurora::attire_limit::kMaximumLimit)
              .status == Status::applied);
}

void test_empty_image() {
    std::printf("test: empty image is rejected\n");
    CHECK(aurora::attire_limit::plan_patches(nullptr, 0, kLimit).status == Status::anchor_missing);
    const std::uint8_t dummy = 0;
    CHECK(aurora::attire_limit::plan_patches(&dummy, 1, kLimit).status == Status::anchor_missing);
}

void test_pattern_parser() {
    std::printf("test: pattern parser\n");
    const auto pattern = aurora::attire_limit::parse_pattern("41 ?? ? E8");
    CHECK(pattern.size() == 4);
    CHECK(!pattern[0].wildcard && pattern[0].value == 0x41);
    CHECK(pattern[1].wildcard);
    CHECK(pattern[2].wildcard);
    CHECK(!pattern[3].wildcard && pattern[3].value == 0xE8);

    bool threw = false;
    try {
        aurora::attire_limit::parse_pattern("41 zz");
    } catch (const std::invalid_argument &) {
        threw = true;
    }
    CHECK(threw);

    threw = false;
    try {
        aurora::attire_limit::parse_pattern("   ");
    } catch (const std::invalid_argument &) {
        threw = true;
    }
    CHECK(threw);

    threw = false;
    try {
        aurora::attire_limit::parse_pattern("4");
    } catch (const std::invalid_argument &) {
        threw = true;
    }
    CHECK(threw);

    // Both shipped patterns must parse and their patch offsets must point at the
    // wildcarded comparison immediate.
    for (const auto &anchor : aurora::attire_limit::default_anchors()) {
        const auto bytes = aurora::attire_limit::parse_pattern(anchor.pattern);
        CHECK(anchor.site.pattern_offset < bytes.size());
        CHECK(bytes[anchor.site.pattern_offset].wildcard);
        CHECK(anchor.site.expected == aurora::attire_limit::kStockLimit);
    }
}

void test_describe() {
    std::printf("test: describe() reports status\n");
    auto image = make_image();
    const auto plan = aurora::attire_limit::plan_patches(image.data(), image.size(), kLimit);
    const std::string text = aurora::attire_limit::describe(plan);
    CHECK(text.find("applied") != std::string::npos);
    CHECK(text.find("attire class-id render bound") != std::string::npos);
}

} // namespace

int main() {
    test_anchor_found_and_exact_bytes();
    test_wildcard_bytes_are_not_constraints();
    test_missing_anchor_writes_nothing();
    test_ambiguous_anchor_writes_nothing();
    test_unexpected_byte_writes_nothing();
    test_already_applied_is_idempotent();
    test_limit_is_parameterised();
    test_limit_range_is_enforced();
    test_empty_image();
    test_pattern_parser();
    test_describe();

    std::printf("\n%d checks, %d failure(s)\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
