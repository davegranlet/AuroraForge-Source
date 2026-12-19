// Aurora Forge — offline tests for the JiggleForce-compatible tools.
// No game, no Windows API, no reference binary required.
#include "jiggle_anchors.hpp"
#include "jiggle_config.hpp"
#include "jiggle_pattern.hpp"

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

namespace {

int g_failures = 0;
int g_checks = 0;

#define CHECK(condition)                                                                     \
    do {                                                                                     \
        ++g_checks;                                                                          \
        if (!(condition)) {                                                                  \
            ++g_failures;                                                                    \
            std::fprintf(stderr, "FAIL %s:%d  %s\n", __FILE__, __LINE__, #condition);         \
        }                                                                                    \
    } while (false)

#define CHECK_NEAR(actual, expected, tolerance)                                              \
    do {                                                                                     \
        ++g_checks;                                                                          \
        const double a_ = static_cast<double>(actual);                                        \
        const double e_ = static_cast<double>(expected);                                      \
        if (std::fabs(a_ - e_) > (tolerance)) {                                               \
            ++g_failures;                                                                    \
            std::fprintf(stderr, "FAIL %s:%d  %s: got %.6f expected %.6f\n", __FILE__,        \
                         __LINE__, #actual, a_, e_);                                          \
        }                                                                                    \
    } while (false)

using aurora::jiggle::AnchorReport;
using aurora::jiggle::CompileResult;
using aurora::jiggle::Pattern;
using aurora::jiggle::Severity;

const char *kDefaultsIni = "[JiggleForce]\nEnabled=1\n";

CompileResult compile(const std::string &text) { return aurora::jiggle::compile_ini(text); }

void test_defaults() {
    const CompileResult result = compile(kDefaultsIni);
    CHECK(result.ok());
    CHECK(result.config.enabled);
    CHECK(result.config.mask == 0x1FF);
    CHECK(result.config.hotkey_vk == 0x76);
    CHECK(result.config.gender_detect);
    CHECK_NEAR(result.config.shared.master, 1.0, 1e-6);
    CHECK_NEAR(result.config.shared.min_blend, 0.0, 1e-6);
    for (std::size_t bone = 0; bone < 9; ++bone) CHECK_NEAR(result.config.shared.effective[bone], 1.0, 1e-6);
}

void test_inline_comments_and_truncation() {
    const CompileResult result = compile(
        "[JiggleForce]\n"
        "Mask=0x0F      ; only the gut bones\n"
        "PecScale=2.5   # chest\n"
        "Scale=9.0\n"
        "MinBlend=3.0\n");
    CHECK(result.config.mask == 0x0F);
    CHECK_NEAR(result.config.shared.area[2], 2.5, 1e-6);
    CHECK_NEAR(result.config.shared.master, 5.0, 1e-6);       // clamped
    CHECK_NEAR(result.config.shared.min_blend, 1.0, 1e-6);    // clamped
    // Effective values are master * area * per-bone, clamped to 5.
    CHECK_NEAR(result.config.shared.effective[5], 5.0, 1e-6);
    CHECK_NEAR(result.config.shared.effective[0], 5.0, 1e-6);
}

void test_mask_bits() {
    CompileResult result = compile("[JiggleForce]\nMask=0x1FFFF\n");
    CHECK(result.config.mask == 0x1FF);
    CHECK(result.count(Severity::Warning) == 0);
    result = compile("[JiggleForce]\nMask=0\n");
    CHECK(result.config.mask == 0);
    result = compile("[JiggleForce]\nMask=0x060\n");   // both pecs only
    CHECK(result.config.mask == 0x060);
    result = compile("[JiggleForce]\nMask=banana\n");
    CHECK(result.config.mask == 0x1FF);
    CHECK(result.count(Severity::Warning) == 1);
}

void test_hotkey() {
    std::uint32_t vk = 0;
    CHECK(aurora::jiggle::parse_hotkey("F7", vk) && vk == 0x76);
    CHECK(aurora::jiggle::parse_hotkey("f1", vk) && vk == 0x70);
    CHECK(aurora::jiggle::parse_hotkey("F24", vk) && vk == 0x87);
    CHECK(aurora::jiggle::parse_hotkey("none", vk) && vk == 0);
    CHECK(aurora::jiggle::parse_hotkey("0x41", vk) && vk == 0x41);
    CHECK(aurora::jiggle::parse_hotkey("Insert", vk) && vk == 0x2D);
    CHECK(!aurora::jiggle::parse_hotkey("F25", vk));
    CHECK(!aurora::jiggle::parse_hotkey("banana", vk));
    CHECK(std::string(aurora::jiggle::hotkey_name(0x76)) == "F7");
}

void test_gender_inheritance_and_detection() {
    const CompileResult result = compile(
        "[JiggleForce]\n"
        "Scale=1.0\n"
        "GutScale=0.5\n"
        "PecScale=1.5\n"
        "MinBlend=0.8\n"
        "[Male]\n"
        "PecScale=1.0\n"
        "[Female]\n"
        "GutScale=0.25\n"
        "PecScale=2.0\n");
    CHECK(result.ok());
    // Male inherits Scale, GutScale, QuadScale and MinBlend from the shared section.
    CHECK_NEAR(result.config.male.master, 1.0, 1e-6);
    CHECK_NEAR(result.config.male.area[0], 0.5, 1e-6);
    CHECK_NEAR(result.config.male.area[2], 1.0, 1e-6);
    CHECK_NEAR(result.config.male.min_blend, 0.8, 1e-6);
    CHECK_NEAR(result.config.female.area[0], 0.25, 1e-6);
    CHECK_NEAR(result.config.female.area[2], 2.0, 1e-6);

    CHECK(&result.config.profile_for(aurora::jiggle::Gender::Male) == &result.config.male);
    CHECK(&result.config.profile_for(aurora::jiggle::Gender::Female) == &result.config.female);
    CHECK(&result.config.profile_for(aurora::jiggle::Gender::Unknown) == &result.config.shared);

    const CompileResult off = compile("[JiggleForce]\nGenderDetect=0\n[Male]\nPecScale=2.0\n");
    CHECK(&off.config.profile_for(aurora::jiggle::Gender::Male) == &off.config.shared);
}

void test_per_bone_scale() {
    const CompileResult result = compile(
        "[JiggleForce]\n"
        "Scale=2.0\n"
        "PecScale=1.5\n"
        "PecLScale=0.5\n");
    CHECK_NEAR(result.config.shared.effective[5], 1.5, 1e-6);   // 2 * 1.5 * 0.5
    CHECK_NEAR(result.config.shared.effective[6], 3.0, 1e-6);   // pec R keeps 1.0
}

void test_invalid_sections_and_keys() {
    const CompileResult missing = compile("Enabled=1\n");
    CHECK(!missing.ok());
    CHECK(missing.count(Severity::Error) == 1);

    const CompileResult unknown = compile("[JiggleForce]\nBogusKey=1\n[Other]\nA=1\n");
    CHECK(unknown.ok());
    CHECK(unknown.count(Severity::Warning) >= 2);

    const CompileResult obsolete = compile("[JiggleForce]\nNopSkip3E5=1\n");
    CHECK(obsolete.ok());
    CHECK(obsolete.count(Severity::Info) == 1);

    const CompileResult bad = compile("[JiggleForce]\nScale=abc\nMinBlend=xyz\nEnabled=maybe\n");
    CHECK(bad.count(Severity::Warning) == 3);
    CHECK_NEAR(bad.config.shared.master, 1.0, 1e-6);
}

void test_json_shape() {
    const std::string json = aurora::jiggle::to_json(compile("[JiggleForce]\nMask=0x003\n"));
    CHECK(json.find("\"schema\": \"aurora-forge/jiggle-config/v1\"") != std::string::npos);
    CHECK(json.find("\"maskBones\": [\"Gut_C\", \"Gut_L\"]") != std::string::npos);
    CHECK(json.find("\"hotkey\": \"F7\"") != std::string::npos);
}

void test_pattern_engine() {
    Pattern pattern;
    std::string error;
    CHECK(aurora::jiggle::parse_pattern("AA BB ?? DD", pattern, error));
    CHECK(pattern.size() == 4);
    CHECK(pattern.fixed_bytes() == 3);
    CHECK(!aurora::jiggle::parse_pattern("AA B", pattern, error));
    CHECK(!aurora::jiggle::parse_pattern("AA ZZ", pattern, error));
    CHECK(!aurora::jiggle::parse_pattern("", pattern, error));

    const std::vector<std::uint8_t> data{0x00, 0xAA, 0xBB, 0x11, 0xDD, 0xAA, 0xBB, 0x22, 0xDD, 0xAA, 0xBB, 0x33, 0xEE};
    CHECK(aurora::jiggle::parse_pattern("AA BB ?? DD", pattern, error));
    const std::vector<std::size_t> matches = aurora::jiggle::find_pattern(data.data(), data.size(), pattern);
    CHECK(matches.size() == 2);
    CHECK(matches.size() == 2 && matches[0] == 1 && matches[1] == 5);
    CHECK(aurora::jiggle::find_pattern(data.data(), data.size(), pattern, 1).size() == 1);
    // Overlapping candidates must not be skipped.
    CHECK(aurora::jiggle::parse_pattern("AA AA", pattern, error));
    const std::vector<std::uint8_t> overlap{0xAA, 0xAA, 0xAA};
    CHECK(aurora::jiggle::find_pattern(overlap.data(), overlap.size(), pattern).size() == 2);
    // A pattern with only wildcards is rejected.
    CHECK(!aurora::jiggle::parse_pattern("?? ??", pattern, error));
}

std::vector<std::uint8_t> synthetic_image(std::size_t gap) {
    std::vector<std::uint8_t> image;
    for (const aurora::jiggle::AnchorDef &definition : aurora::jiggle::anchor_definitions()) {
        Pattern pattern;
        std::string error;
        if (!aurora::jiggle::parse_pattern(definition.pattern, pattern, error)) continue;
        for (std::size_t index = 0; index < pattern.size(); ++index) {
            image.push_back(pattern.masks[index] != 0 ? pattern.bytes[index] : 0x90);
        }
        image.insert(image.end(), gap, 0xCC);
    }
    return image;
}

void test_anchors() {
    CHECK(aurora::jiggle::anchor_definitions().size() >= 10);
    const std::vector<std::uint8_t> image = synthetic_image(16);
    const AnchorReport report = aurora::jiggle::verify_anchors(image.data(), image.size());
    CHECK(report.supported());
    CHECK(report.required_present == report.required_total);

    // An empty image must not be "supported".
    const AnchorReport empty = aurora::jiggle::verify_anchors(nullptr, 0);
    CHECK(!empty.supported());
    CHECK(empty.results.size() == aurora::jiggle::anchor_definitions().size());
    CHECK(aurora::jiggle::anchors_to_text(empty).find("UNSUPPORTED") != std::string::npos);
}

} // namespace

int main() {
    test_defaults();
    test_inline_comments_and_truncation();
    test_mask_bits();
    test_hotkey();
    test_gender_inheritance_and_detection();
    test_per_bone_scale();
    test_invalid_sections_and_keys();
    test_json_shape();
    test_pattern_engine();
    test_anchors();

    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
