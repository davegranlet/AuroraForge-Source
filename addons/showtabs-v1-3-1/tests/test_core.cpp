// Offline tests for the Show Tabs core.
//
// No game, no launcher. The image is synthetic: a PE32+ header with one
// executable section and one data section, the two documented function
// prologues, the 14-byte tab-cycle window, and pointer slots that name the
// hooked functions.
//
// Build (see REPORT.md):
//   clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
//     src/tabs_model.cpp src/patch_engine.cpp tests/test_core.cpp -o test_core.exe

#include "build_table.hpp"
#include "patch_engine.hpp"
#include "tabs_model.hpp"

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace sl = aurora::showtabs;

namespace {

int g_checks = 0;
int g_failures = 0;

void check(bool condition, const char *what) {
    ++g_checks;
    if (!condition) {
        ++g_failures;
        std::printf("FAIL: %s\n", what);
    }
}

void check_eq_u32(std::uint32_t got, std::uint32_t want, const char *what) {
    ++g_checks;
    if (got != want) {
        ++g_failures;
        std::printf("FAIL: %s (got 0x%X, want 0x%X)\n", what, got, want);
    }
}

void check_eq_str(const std::string &got, const std::string &want, const char *what) {
    ++g_checks;
    if (got != want) {
        ++g_failures;
        std::printf("FAIL: %s (got '%s', want '%s')\n", what, got.c_str(), want.c_str());
    }
}

std::string hex(const std::uint8_t *p, std::size_t n) {
    static const char *digits = "0123456789abcdef";
    std::string out;
    for (std::size_t i = 0; i < n; ++i) {
        out.push_back(digits[p[i] >> 4]);
        out.push_back(digits[p[i] & 0xF]);
        if (i + 1 < n)
            out.push_back(' ');
    }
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

constexpr std::size_t kImageSize = 0x04A50000;
constexpr std::uintptr_t kBase = 0x140000000ull;
constexpr std::uint32_t kTextRva = 0x1000;
constexpr std::uint32_t kTextVSize = 0x1D20000; // covers 0x1AEFD30 .. 0x1CF0770
constexpr std::uint32_t kDataRva = 0x4A40000;
constexpr std::uint32_t kDataVSize = 0x40000;

std::vector<std::uint8_t> make_image(const sl::BuildProfile &build) {
    std::vector<std::uint8_t> image(kImageSize, 0);
    image[0] = 'M';
    image[1] = 'Z';
    const std::uint32_t e_lfanew = 0x80;
    store_u32(image.data() + 0x3C, e_lfanew);
    std::uint8_t *nt = image.data() + e_lfanew;
    nt[0] = 'P';
    nt[1] = 'E';
    store_u16(nt + 4, 0x8664);
    store_u16(nt + 6, 2);              // two sections
    store_u32(nt + 8, build.time_date_stamp);
    store_u16(nt + 20, 0xF0);          // SizeOfOptionalHeader
    store_u16(nt + 24, 0x20B);         // PE32+
    store_u32(nt + 0x50, static_cast<std::uint32_t>(kImageSize));

    std::uint8_t *table = nt + 24 + 0xF0;
    auto write_section = [&](int index, std::uint32_t rva, std::uint32_t vsize,
                             std::uint32_t characteristics) {
        std::uint8_t *s = table + index * 40;
        std::memcpy(s, (index == 0) ? ".text" : ".data", 5);
        store_u32(s + 8, vsize);
        store_u32(s + 12, rva);
        store_u32(s + 36, characteristics);
    };
    write_section(0, kTextRva, kTextVSize, 0x60000020); // code | execute | read
    write_section(1, kDataRva, kDataVSize, 0x40000040); // initialized data | read

    std::memcpy(image.data() + build.roster_filter_function_rva, sl::kRosterFilterPrologue.data(),
                sl::kRosterFilterPrologue.size());
    std::memcpy(image.data() + build.tab_info_function_rva, sl::kTabInfoPrologue.data(),
                sl::kTabInfoPrologue.size());
    std::memcpy(image.data() + build.cycle_patch_rva, sl::kCycleContext.data(),
                sl::kCycleContext.size());
    return image;
}

sl::ImageView view_of(std::vector<std::uint8_t> &image) {
    sl::ImageView view;
    view.data = image.data();
    view.size = image.size();
    view.image_base = kBase;
    return view;
}

// --------------------------------------------------------------- tab model ---

void test_label() {
    check_eq_str(sl::make_label("AEW Dynamite"), "(MYSTERY AEW DYNAMITE)", "label: upper-cased");
    check_eq_str(sl::make_label("WWE 2K26"), "(MYSTERY WWE 2K26)", "label: digits untouched");
    check_eq_str(sl::make_label("a-b_c"), "(MYSTERY A-B_C)", "label: punctuation untouched");

    const std::string long_name(200, 'x');
    const std::string label = sl::make_label(long_name);
    check(label.size() == sl::tab_record::kLabelBytes - 1, "label: truncated to field width");
    check(label.rfind("(MYSTERY ", 0) == 0, "label: keeps the prefix");
}

void test_parse_basic() {
    const char *text =
        "# header comment\n"
        "; another comment\n"
        "\n"
        "[Tab]\n"
        "Stock=All\n"
        "\n"
        "[Tab]\n"
        "Name=AEW Dynamite\n"
        "Wrestlers=1,2,3,3,0x10\n"
        "\n"
        "[tab]\n"
        "wrestlers = 4\n"
        "name = Second Show\n";

    const sl::TabSet tabs = sl::parse_tabs(text);
    check_eq_u32(static_cast<std::uint32_t>(tabs.tabs.size()), 3, "parse: three tabs");
    if (tabs.tabs.size() != 3)
        return;

    check(tabs.tabs[0].stock_index == 0, "parse: Stock=All is index 0");
    check(tabs.tabs[0].name.empty(), "parse: stock tab keeps no name");
    check_eq_str(tabs.tabs[0].label, "(MYSTERY )", "parse: stock tab label from empty name");

    check(tabs.tabs[1].is_user_tab(), "parse: user tab");
    check_eq_str(tabs.tabs[1].name, "AEW Dynamite", "parse: name");
    check_eq_u32(tabs.tabs[1].member_count, 4, "parse: duplicate id counted once");
    check(tabs.tabs[1].contains(1), "parse: id 1 member");
    check(tabs.tabs[1].contains(0x10), "parse: hex id member");
    check(!tabs.tabs[1].contains(4), "parse: id 4 not a member");

    check_eq_str(tabs.tabs[2].name, "Second Show", "parse: case-insensitive keys");
    check_eq_u32(tabs.tabs[2].member_count, 1, "parse: whitespace around value trimmed");
    check(tabs.notes.empty(), "parse: no notes for a clean file");
}

void test_parse_defaults_and_limits() {
    // A tab with no Name and no Stock is named TAB <n>.
    const sl::TabSet unnamed = sl::parse_tabs("[Tab]\nWrestlers=7\n");
    check_eq_u32(static_cast<std::uint32_t>(unnamed.tabs.size()), 1, "parse: one unnamed tab");
    check_eq_str(unnamed.tabs[0].name, "TAB 1", "parse: default name TAB 1");

    // Unknown Stock is reported and the tab shows nobody.
    const sl::TabSet unknown = sl::parse_tabs("[Tab]\nStock=Nope\n");
    check_eq_u32(static_cast<std::uint32_t>(unknown.notes.size()), 1, "parse: unknown Stock noted");
    check(unknown.tabs[0].is_user_tab(), "parse: unknown Stock stays a user tab");
    check_eq_u32(unknown.tabs[0].member_count, 0, "parse: unknown Stock has no members");

    // Ten [Tab] blocks: nine kept, one note.
    std::string many;
    for (int i = 0; i < 10; ++i)
        many += "[Tab]\nName=S" + std::to_string(i) + "\n";
    const sl::TabSet capped = sl::parse_tabs(many);
    check_eq_u32(static_cast<std::uint32_t>(capped.tabs.size()), 9, "parse: nine tabs kept");
    check_eq_u32(static_cast<std::uint32_t>(capped.notes.size()), 1, "parse: extra tab noted");

    // Keys before the first [Tab] are ignored; ids >= 0x1000 are dropped.
    const sl::TabSet guard = sl::parse_tabs("Name=before\n[Tab]\nName=x\nWrestlers=0x1000,5\n");
    check_eq_u32(static_cast<std::uint32_t>(guard.tabs.size()), 1, "parse: leading key ignored");
    check_eq_str(guard.tabs[0].name, "x", "parse: first record keeps its name");
    check_eq_u32(guard.tabs[0].member_count, 1, "parse: id 0x1000 rejected");
}

void test_membership() {
    const sl::TabSet tabs =
        sl::parse_tabs("[Tab]\nStock=Male\n[Tab]\nName=AEW\nWrestlers=10,11\n");
    check(sl::tab_shows(tabs, 0, 999), "shows: stock tab defers to the game");
    check(sl::tab_shows(tabs, 1, 10), "shows: member id passes");
    check(!sl::tab_shows(tabs, 1, 12), "shows: non-member filtered");
    check(sl::tab_shows(tabs, 7, 12), "shows: out-of-range tab defers to the game");
    check(!sl::tab_shows(tabs, 1, 0x1000), "shows: out-of-range id is not a member");

    check_eq_u32(sl::effective_tab(tabs, 5, 0), 0, "effective: clamps past the end to 0");
    check_eq_u32(sl::effective_tab(tabs, 1, 0), 1, "effective: in range");
    check_eq_u32(sl::effective_tab(tabs, 0, 2), 1, "effective: forced index wins");
}

void test_encode_layout() {
    const sl::TabSet tabs = sl::parse_tabs(
        "[Tab]\nStock=All\n"
        "[Tab]\nName=Aew\nWrestlers=1,9\n");
    const std::vector<std::uint8_t> buffer = sl::encode_tabs(tabs);
    check_eq_u32(static_cast<std::uint32_t>(buffer.size()), sl::tab_record::kBufferBytes,
                 "encode: buffer is 0x1C6C");

    std::uint32_t count = 0;
    std::memcpy(&count, buffer.data() + sl::tab_record::kCountOffset, 4);
    check_eq_u32(count, 2, "encode: tab count at 0x1C68");

    std::int32_t stock0 = 0;
    std::memcpy(&stock0, buffer.data(), 4);
    check(stock0 == 0, "encode: stock index 0 at record start");

    const std::uint8_t *second = buffer.data() + sl::tab_record::kStride;
    std::int32_t stock1 = 0;
    std::memcpy(&stock1, second, 4);
    check(stock1 == -1, "encode: user tab is -1");
    check_eq_str(reinterpret_cast<const char *>(second + sl::tab_record::kName), "Aew",
                 "encode: name at +4");

    // id 1 -> byte 0 bit 1 ; id 9 -> byte 1 bit 1
    check(second[sl::tab_record::kMembers + 0] == 0x02, "encode: id 1 bit");
    check(second[sl::tab_record::kMembers + 1] == 0x02, "encode: id 9 bit");

    std::uint32_t members = 0;
    std::memcpy(&members, second + sl::tab_record::kMemberCount, 4);
    check_eq_u32(members, 2, "encode: member count at +0x284");
    check_eq_str(reinterpret_cast<const char *>(second + sl::tab_record::kLabel),
                 "(MYSTERY AEW)", "encode: label at +0x288");

    // An empty set encodes a zero count.
    const std::vector<std::uint8_t> empty = sl::encode_tabs(sl::TabSet{});
    std::memcpy(&count, empty.data() + sl::tab_record::kCountOffset, 4);
    check_eq_u32(count, 0, "encode: empty set has count 0");
}

// ------------------------------------------------------------------ engine ---

void test_verify_accepts_both_builds() {
    for (const auto &build : sl::kBuilds) {
        auto image = make_image(build);
        const sl::VerifyResult result = sl::verify_image(view_of(image));
        ++g_checks;
        if (!result.ok) {
            ++g_failures;
            std::printf("FAIL: verify rejected supported stamp 0x%08X (%s)\n",
                        build.time_date_stamp, result.detail.c_str());
        }
        check(result.build == &build, "verify: build table row selected");
        check_eq_u32(result.time_date_stamp, build.time_date_stamp, "verify: stamp read");
        check(!result.sections.empty(), "verify: sections parsed");
    }
}

void test_verify_rejections() {
    const auto &build = sl::kBuilds[0];

    {
        auto image = make_image(build);
        store_u32(image.data() + 0x80 + 8, 0x11223344);
        const sl::VerifyResult result = sl::verify_image(view_of(image));
        check(!result.ok, "verify: unknown stamp rejected");
        check(result.fault == sl::Fault::unsupported_build, "verify: unknown stamp fault");
    }
    {
        auto image = make_image(build);
        image[build.roster_filter_function_rva + 5] ^= 0x01;
        const sl::VerifyResult result = sl::verify_image(view_of(image));
        check(!result.ok, "verify: roster-filter prologue drift rejected");
        check(result.fault == sl::Fault::prologue_mismatch, "verify: prologue fault");
    }
    {
        auto image = make_image(build);
        image[build.tab_info_function_rva + 2] ^= 0x01;
        const sl::VerifyResult result = sl::verify_image(view_of(image));
        check(!result.ok, "verify: tab-info prologue drift rejected");
        check(result.fault == sl::Fault::prologue_mismatch, "verify: tab-info prologue fault");
    }
    {
        auto image = make_image(build);
        image[build.cycle_patch_rva + 12] = 0x4F; // already patched
        const sl::VerifyResult result = sl::verify_image(view_of(image));
        check(!result.ok, "verify: already-patched cycle window is not accepted as original");
        check(result.fault == sl::Fault::cycle_context_mismatch, "verify: cycle window fault");
    }
}

void test_pointer_slots() {
    const auto &build = sl::kBuilds[0];
    auto image = make_image(build);
    const sl::VerifyResult verify = sl::verify_image(view_of(image));
    check(verify.ok, "slots: image verifies");

    const std::uint64_t roster = kBase + build.roster_filter_function_rva;
    const std::uint64_t tabinfo = kBase + build.tab_info_function_rva;

    // Two aligned slots for the roster filter, one for the tab info, and one
    // deliberately misaligned copy that must be ignored.
    store_u64(image.data() + 0x1B00000, roster);
    store_u64(image.data() + 0x1B01000, roster);
    store_u64(image.data() + 0x1B02000, tabinfo);
    store_u64(image.data() + 0x1B02008 + 4, roster); // unaligned: 0x1B0200C
    // A pointer that looks right but is not aligned.
    store_u64(image.data() + 0x1B0200C, roster);

    const sl::Plan plan = sl::make_plan(view_of(image), verify);
    check_eq_u32(static_cast<std::uint32_t>(plan.roster_filter_slots.size()), 2,
                 "slots: two aligned roster-filter slots");
    check_eq_u32(static_cast<std::uint32_t>(plan.tab_info_slots.size()), 1,
                 "slots: one tab-info slot");
    if (plan.roster_filter_slots.size() == 2) {
        check_eq_u32(plan.roster_filter_slots[0].rva, 0x1B00000, "slots: first rva");
        check_eq_u32(plan.roster_filter_slots[1].rva, 0x1B01000, "slots: second rva");
        check(plan.roster_filter_slots[0].original == roster, "slots: original value kept");
    }
    check_eq_u32(plan.cycle_rva, build.cycle_patch_rva, "slots: cycle rva from build table");
}

void test_cycle_patch() {
    const auto &build = sl::kBuilds[0];
    auto image = make_image(build);
    std::string detail;

    check(sl::apply_cycle_patch(image.data(), image.size(), build.cycle_patch_rva, detail),
          "cycle: patch applied");
    check_eq_str(hex(image.data() + build.cycle_patch_rva, 14),
                 "85 db 79 04 8b df eb 06 3b df 41 0f 4f dd", "cycle: exact patched bytes");
    check(image[build.cycle_patch_rva + 2] == 0x79, "cycle: jg became jns");
    check(image[build.cycle_patch_rva + 12] == 0x4F, "cycle: cmovge became cmovg");

    // Re-applying is a no-op and still reports success.
    check(sl::apply_cycle_patch(image.data(), image.size(), build.cycle_patch_rva, detail),
          "cycle: second apply is idempotent");

    check(sl::revert_cycle_patch(image.data(), image.size(), build.cycle_patch_rva, detail),
          "cycle: revert applied");
    check_eq_str(hex(image.data() + build.cycle_patch_rva, 14),
                 "85 db 7f 04 8b df eb 06 3b df 41 0f 4d dd", "cycle: exact original bytes");
    check(sl::revert_cycle_patch(image.data(), image.size(), build.cycle_patch_rva, detail),
          "cycle: revert is idempotent");

    // A drifted window is refused and left untouched.
    auto drifted = make_image(build);
    drifted[build.cycle_patch_rva + 1] ^= 0xFF;
    check(!sl::apply_cycle_patch(drifted.data(), drifted.size(), build.cycle_patch_rva, detail),
          "cycle: drifted window refused");
    check(!detail.empty(), "cycle: refusal explains itself");
}

} // namespace

int main() {
    test_label();
    test_parse_basic();
    test_parse_defaults_and_limits();
    test_membership();
    test_encode_layout();
    test_verify_accepts_both_builds();
    test_verify_rejections();
    test_pointer_slots();
    test_cycle_patch();

    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
