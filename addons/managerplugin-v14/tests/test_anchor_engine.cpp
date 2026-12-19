// Aurora Forge - offline tests for the managerplugin-v14 anchor engine.
//
// Everything below runs on an artificial image buffer. No game, no Windows
// process patching. The assertions cover:
//   * pattern parsing and matching semantics;
//   * unique-match vs ambiguous vs absent;
//   * unique pointer-slot resolution;
//   * NoManagerEject: exact replacement bytes and fail-closed behaviour;
//   * ManagerBrawl: vtable derivation, witness-slot validation, 14-byte inline
//     jump and trampoline bytes;
//   * the pure targeting rules and nearest-target selection.

#include "anchor_engine.hpp"
#include "manager_brawl_table.hpp"
#include "no_manager_eject_table.hpp"
#include "target_rules.hpp"

#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>

namespace {

namespace mpe = aurora::mpe;

int g_failures = 0;

void check(bool condition, const std::string& what) {
    if (condition) {
        std::printf("  ok   %s\n", what.c_str());
    } else {
        std::printf("  FAIL %s\n", what.c_str());
        ++g_failures;
    }
}

// ---------------------------------------------------------------------------
// Artificial image helpers.
// ---------------------------------------------------------------------------
struct TestImage {
    alignas(16) std::uint8_t bytes[0x4000]{};

    std::uint8_t* base() { return bytes; }
    aurora::anchors::Image view() {
        aurora::anchors::Image img{};
        img.data = bytes;
        img.size = sizeof(bytes);
        return img;
    }
    std::uint8_t* at(std::size_t offset) { return bytes + offset; }
};

// Writes the fixed bytes of `text` at `offset`; wildcards are zeroed.
bool stamp(TestImage& image, std::size_t offset, const char* text) {
    aurora::anchors::Pattern pattern;
    if (!aurora::anchors::parse_pattern(text, pattern)) return false;
    for (std::size_t i = 0; i < pattern.length; ++i) {
        image.bytes[offset + i] = pattern.fixed[i] ? pattern.bytes[i] : 0x00;
    }
    return true;
}

void put_i32(TestImage& image, std::size_t offset, std::int32_t value) {
    std::memcpy(image.bytes + offset, &value, sizeof(value));
}

void put_u64(TestImage& image, std::size_t offset, std::uint64_t value) {
    std::memcpy(image.bytes + offset, &value, sizeof(value));
}

std::uint64_t read_u64_at(TestImage& image, std::size_t offset) {
    std::uint64_t value = 0;
    std::memcpy(&value, image.bytes + offset, sizeof(value));
    return value;
}

std::uint64_t address_value(const void* p) {
    return static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(p));
}

// (Re)writes the two slot qwords from this instance's own addresses. Copies of a
// TestImage keep the old absolute pointers, so every copy must be rewired.
void wire_eject_slots(TestImage& image, std::size_t transition, std::size_t behaviour,
                      std::size_t transition_slot, std::size_t behaviour_slot) {
    put_u64(image, transition_slot, address_value(image.at(transition)));
    put_u64(image, behaviour_slot, address_value(image.at(behaviour)));
}

// ---------------------------------------------------------------------------
// Part 1 - pattern engine.
// ---------------------------------------------------------------------------
void test_pattern_engine() {
    std::printf("pattern engine\n");

    aurora::anchors::Pattern parsed;
    check(aurora::anchors::parse_pattern("48 8B ?? 90", parsed), "parse accepts hex and wildcards");
    check(parsed.length == 4, "parse reports 4 bytes");
    check(parsed.fixed[0] == 1 && parsed.fixed[2] == 0 && parsed.fixed[3] == 1,
          "parse marks wildcard bytes");

    aurora::anchors::Pattern bad;
    check(!aurora::anchors::parse_pattern("48 8G", bad), "parse rejects non-hex digits");
    check(!aurora::anchors::parse_pattern("", bad), "parse rejects empty text");
    check(!aurora::anchors::parse_pattern("488B", bad), "parse requires separators");

    TestImage image;
    const std::uint8_t needle[] = {0x48, 0x8B, 0x11, 0x90};
    std::memcpy(image.at(0x40), needle, sizeof(needle));

    aurora::anchors::Pattern p;
    aurora::anchors::parse_pattern("48 8B ?? 90", p);
    const auto found = aurora::anchors::find_unique(image.view(), p);
    check(found.count == 1 && found.address == image.at(0x40), "unique match reports its address");

    std::memcpy(image.at(0x80), needle, sizeof(needle));
    const auto ambiguous = aurora::anchors::find_unique(image.view(), p);
    check(ambiguous.count >= 2 && ambiguous.address == nullptr,
          "two matches are reported as ambiguous, not as a hit");

    aurora::anchors::Pattern missing;
    aurora::anchors::parse_pattern("DE AD BE EF", missing);
    const auto absent = aurora::anchors::find_unique(image.view(), missing);
    check(absent.count == 0 && absent.address == nullptr, "absent pattern reports not-found");
}

// ---------------------------------------------------------------------------
// Part 2 - pointer-slot resolution.
// ---------------------------------------------------------------------------
void test_pointer_slots() {
    std::printf("pointer slots\n");

    TestImage image;
    std::uint8_t* target = image.at(0x123);

    put_u64(image, 0x400, address_value(target));
    put_u64(image, 0x800, address_value(image.at(0x999)));

    const auto unique = aurora::anchors::find_unique_pointer(image.view(), target);
    check(unique.count == 1 && unique.slot == image.at(0x400), "unique slot is reported");

    put_u64(image, 0x408, address_value(target));
    const auto twice = aurora::anchors::find_unique_pointer(image.view(), target);
    check(twice.count >= 2 && twice.slot == nullptr, "duplicate slot is ambiguous");

    const auto none = aurora::anchors::find_unique_pointer(image.view(), image.at(0x1000));
    check(none.count == 0 && none.slot == nullptr, "unreferenced function has no slot");
}

// ---------------------------------------------------------------------------
// Part 3 - NoManagerEject plan.
// ---------------------------------------------------------------------------
void test_eject_plan() {
    std::printf("NoManagerEject plan\n");

    TestImage image;
    const std::size_t kTransition = 0x200;
    const std::size_t kBehaviour = 0x600;
    const std::size_t kTransitionSlot = 0x1000;
    const std::size_t kBehaviourSlot = 0x1008;

    check(stamp(image, kTransition, mpe::kEjectEntries[0].pattern), "transition anchor stamped");
    check(stamp(image, kBehaviour, mpe::kEjectEntries[1].pattern), "AI behaviour anchor stamped");
    put_u64(image, kTransitionSlot, address_value(image.at(kTransition)));
    put_u64(image, kBehaviourSlot, address_value(image.at(kBehaviour)));

    std::uint8_t stub_bytes[2] = {0};
    std::uint8_t* stubs[2] = {stub_bytes, stub_bytes + 1};
    const bool enabled[2] = {true, true};

    const auto img = image.view();
    aurora::anchors::Plan plan;
    const bool ok = mpe::build_eject_plan(img, img, enabled, stubs, plan);
    check(ok && plan.ok, "both anchors resolve");
    check(plan.writes.size() == 2, "exactly two slot writes are planned");

    if (plan.writes.size() == 2) {
        check(plan.writes[0].address == image.at(kTransitionSlot), "first write targets the transition slot");
        check(plan.writes[0].size == 8, "slot write is 8 bytes");
        check(read_u64_at(image, kTransitionSlot) == address_value(image.at(kTransition)),
              "slot still holds the original before commit");
        check(*reinterpret_cast<const std::uint64_t*>(plan.writes[0].bytes) ==
                  address_value(stub_bytes),
              "replacement is the stub address");
        check(plan.writes[1].address == image.at(kBehaviourSlot), "second write targets the behaviour slot");
    }

    // Ambiguous signature: two copies of the transition anchor -> nothing written.
    TestImage dup = image;
    wire_eject_slots(dup, kTransition, kBehaviour, kTransitionSlot, kBehaviourSlot);
    stamp(dup, 0x2C00, mpe::kEjectEntries[0].pattern);
    aurora::anchors::Plan dup_plan;
    const auto dup_img = dup.view();
    const bool dup_ok = mpe::build_eject_plan(dup_img, dup_img, enabled, stubs, dup_plan);
    check(!dup_ok && dup_plan.writes.empty(), "ambiguous anchor fails closed with no writes");

    // Missing reference: the behaviour function has no slot -> nothing written.
    TestImage orphan = image;
    wire_eject_slots(orphan, kTransition, kBehaviour, kTransitionSlot, kBehaviourSlot);
    put_u64(orphan, kBehaviourSlot, address_value(orphan.at(0x3000)));
    aurora::anchors::Plan orphan_plan;
    const auto orphan_img = orphan.view();
    const bool orphan_ok = mpe::build_eject_plan(orphan_img, orphan_img, enabled, stubs, orphan_plan);
    check(!orphan_ok && orphan_plan.writes.empty(), "missing pointer reference fails closed");

    // One entry disabled: only the other is written.
    TestImage single = image;
    wire_eject_slots(single, kTransition, kBehaviour, kTransitionSlot, kBehaviourSlot);
    const bool one_enabled[2] = {true, false};
    aurora::anchors::Plan single_plan;
    const auto single_img = single.view();
    const bool single_ok = mpe::build_eject_plan(single_img, single_img, one_enabled, stubs, single_plan);
    check(single_ok && single_plan.writes.size() == 1, "disabled entry is skipped");
}

// ---------------------------------------------------------------------------
// Part 4 - ManagerBrawl plan.
// ---------------------------------------------------------------------------
struct BrawlFixture {
    TestImage image;
    std::uint8_t trampoline[0x40]{};
    std::uint8_t hook_a[4]{};
    std::uint8_t hook_b[4]{};
    std::uint8_t hook_c[4]{};

    std::size_t ai_site = 0x100;
    std::size_t referee_site = 0x200;
    std::size_t ai_vtable = 0x1800;
    std::size_t referee_vtable = 0x1900;
    std::size_t ai_update_fn = 0x400;
    std::size_t ai_secondary_fn = 0x500;
    std::size_t referee_update_fn = 0x700;
    std::size_t picker = 0x900;
    std::size_t meter = 0xA00;
    std::size_t bell = 0xC00;
    std::size_t bell_byte = 0x1000;

    bool build() {
        using namespace aurora::mpe;
        if (!stamp(image, ai_site, brawl_patterns::kAiVtableSite)) return false;
        if (!stamp(image, referee_site, brawl_patterns::kRefereeVtableSite)) return false;
        if (!stamp(image, ai_update_fn, brawl_patterns::kAiUpdateFunction)) return false;
        if (!stamp(image, ai_secondary_fn, brawl_patterns::kAiSecondarySlotFunction)) return false;
        if (!stamp(image, referee_update_fn, brawl_patterns::kRefereeUpdateFunction)) return false;
        if (!stamp(image, picker, brawl_patterns::kTargetPicker)) return false;
        if (!stamp(image, meter, brawl_patterns::kMeterAccessor)) return false;
        if (!stamp(image, bell, brawl_patterns::kBellFlag)) return false;

        set_disp32(ai_site, ai_vtable);
        set_disp32(referee_site, referee_vtable);

        // vtable slot contents
        put_u64(image, ai_vtable + kAiPatchSlot, address_value(image.at(ai_update_fn)));
        put_u64(image, ai_vtable + kAiWitnessSlot, address_value(image.at(ai_secondary_fn)));
        put_u64(image, referee_vtable + kRefereePatchSlot, address_value(image.at(referee_update_fn)));

        // meter accessor displacements: two disp32 and one disp8 (vmovss)
        put_i32(image, meter + kMeterDisp1, 0x1C58);
        put_i32(image, meter + kMeterDisp2, 0x2100);
        image.bytes[meter + kMeterDisp3] = 0x34;

        // bell: displacement so that site + disp + 0x1A == bell_byte
        put_i32(image, bell + kBellDispOffset,
                static_cast<std::int32_t>(bell_byte) - static_cast<std::int32_t>(bell + kBellAddend));
        return true;
    }

    // disp for `lea rax,[rip+disp]` such that site + disp + 0x0D == target
    void set_disp32(std::size_t site, std::size_t target) {
        put_i32(image, site + mpe::kVtableDispOffset,
                static_cast<std::int32_t>(target) - static_cast<std::int32_t>(site + mpe::kVtableAddend));
    }

    mpe::BrawlReplacements replacements() {
        mpe::BrawlReplacements r{};
        r.ai_update_hook = hook_a;
        r.referee_hook = hook_b;
        r.target_hook = hook_c;
        r.trampoline = trampoline;
        return r;
    }
};

void test_brawl_plan() {
    std::printf("ManagerBrawl plan\n");

    BrawlFixture f;
    check(f.build(), "fixture anchors stamped");

    mpe::BrawlLayout layout;
    aurora::anchors::Plan plan;
    const bool ok = mpe::build_brawl_plan(f.image.view(), f.replacements(), layout, plan);
    check(ok && plan.ok, "all mandatory anchors resolve and validate");
    check(layout.bell_flag == f.image.at(f.bell_byte), "bell flag derived from the displacement");
    check(layout.ai_vtable == f.image.at(f.ai_vtable), "AI vtable derived from the construction site");
    check(layout.referee_vtable == f.image.at(f.referee_vtable), "referee vtable derived");
    check(layout.meter_disp[0] == 0x1C58 && layout.meter_disp[1] == 0x2100 &&
              layout.meter_disp[2] == 0x34,
          "meter displacements read out of the accessor");
    check(layout.target_picker == f.image.at(f.picker), "target picker matched");
    check(plan.writes.size() == 4, "four writes planned (trampoline, jump, two slots)");

    if (plan.writes.size() == 4) {
        const aurora::anchors::Write& tramp = plan.writes[0];
        check(tramp.address == f.trampoline, "first write is the trampoline");
        check(tramp.size == 14 + 6 + 8, "trampoline is stolen bytes + jmp + address");
        check(std::memcmp(tramp.bytes, f.image.at(f.picker), 14) == 0,
              "trampoline starts with the stolen prologue");
        check(tramp.bytes[14] == 0xFF && tramp.bytes[15] == 0x25, "trampoline jumps through a pointer");
        check(*reinterpret_cast<const std::uint64_t*>(tramp.bytes + 20) ==
                  address_value(f.image.at(f.picker + 14)),
              "trampoline resumes after the stolen bytes");

        const aurora::anchors::Write& jump = plan.writes[1];
        check(jump.address == f.image.at(f.picker), "second write is the picker site");
        check(jump.size == 14, "inline jump is 14 bytes");
        check(jump.bytes[0] == 0xFF && jump.bytes[1] == 0x25 && jump.bytes[2] == 0 &&
                  jump.bytes[3] == 0 && jump.bytes[4] == 0 && jump.bytes[5] == 0,
              "inline jump is ff 25 00000000");
        check(*reinterpret_cast<const std::uint64_t*>(jump.bytes + 6) == address_value(f.hook_c),
              "inline jump points at our hook");
        check(std::memcmp(jump.before, f.image.at(f.picker), 14) == 0,
              "pre-patch bytes were recorded for rollback");

        check(*reinterpret_cast<const std::uint64_t*>(plan.writes[2].bytes) == address_value(f.hook_a),
              "AI slot gets the AI hook");
        check(*reinterpret_cast<const std::uint64_t*>(plan.writes[3].bytes) == address_value(f.hook_b),
              "referee slot gets the referee hook");
    }

    // Witness slot mismatch -> fail closed.
    BrawlFixture witness = f;
    put_u64(witness.image, f.ai_vtable + mpe::kAiWitnessSlot, 0);
    mpe::BrawlLayout bad_layout;
    aurora::anchors::Plan bad_plan;
    const bool bad_ok =
        mpe::build_brawl_plan(witness.image.view(), witness.replacements(), bad_layout, bad_plan);
    check(!bad_ok && bad_plan.writes.empty(), "vtable witness mismatch fails closed");

    // Missing target picker -> fail closed.
    BrawlFixture no_picker = f;
    std::memset(no_picker.image.at(f.picker), 0xCC, 64);
    mpe::BrawlLayout no_layout;
    aurora::anchors::Plan no_plan;
    const bool no_ok =
        mpe::build_brawl_plan(no_picker.image.view(), no_picker.replacements(), no_layout, no_plan);
    check(!no_ok && no_plan.writes.empty(), "missing target picker fails closed");
}

// ---------------------------------------------------------------------------
// Part 5 - targeting rules.
// ---------------------------------------------------------------------------
void test_target_rules() {
    std::printf("targeting rules\n");

    mpe::TargetRequest r{};
    r.requester_id = 5;
    r.target_id = 9;
    check(mpe::evaluate_target_request(r) == mpe::Refusal::none, "ordinary attack is allowed");

    r = mpe::TargetRequest{};
    r.requester_id = 5;
    r.requester_is_manager = true;
    r.requester_own_superstar_id = 9;
    r.target_id = 9;
    check(mpe::evaluate_target_request(r) == mpe::Refusal::manager_targets_own_superstar,
          "manager cannot target its own superstar");

    r = mpe::TargetRequest{};
    r.requester_id = 9;
    r.target_id = 5;
    r.target_is_manager = true;
    r.target_is_fighting = true;
    r.target_own_superstar_id = 9;
    check(mpe::evaluate_target_request(r) == mpe::Refusal::superstar_targets_own_manager,
          "superstar cannot target its own manager");

    r = mpe::TargetRequest{};
    r.requester_id = 1;
    r.requester_is_referee = true;
    r.target_id = 5;
    r.target_is_manager = true;
    r.target_is_fighting = true;
    check(mpe::evaluate_target_request(r) == mpe::Refusal::referee_targets_fighting_manager,
          "referee cannot target a fighting manager");

    r.target_is_fighting = false;
    check(mpe::evaluate_target_request(r) == mpe::Refusal::none,
          "referee may still officiate a manager that is not fighting");

    mpe::Candidate list[3];
    list[0] = {1, 10.0f, 0.0f, 0.0f, true};
    list[1] = {2, 1.0f, 0.0f, 0.0f, true};
    list[2] = {3, 0.5f, 0.0f, 0.0f, false};
    std::int32_t picked = -1;
    check(mpe::nearest_legal_target(list, 3, 0.0f, 0.0f, 0.0f, nullptr, 0, &picked) && picked == 2,
          "nearest legal candidate wins and illegal ones are skipped");

    const std::int32_t exclude[1] = {2};
    check(mpe::nearest_legal_target(list, 3, 0.0f, 0.0f, 0.0f, exclude, 1, &picked) && picked == 1,
          "excluded ids are skipped");

    const std::int32_t exclude_all[2] = {1, 2};
    check(!mpe::nearest_legal_target(list, 3, 0.0f, 0.0f, 0.0f, exclude_all, 2, &picked),
          "no legal candidate reports failure");

    check(mpe::roll_percent(0, 0) == false, "0% never rolls");
    check(mpe::roll_percent(100, 99) == true, "100% always rolls");
    check(mpe::roll_percent(65, 64) == true, "65% accepts 64");
    check(mpe::roll_percent(65, 65) == false, "65% rejects 65");
}

} // namespace

int main() {
    std::printf("managerplugin-v14 offline tests\n");
    test_pattern_engine();
    test_pointer_slots();
    test_eject_plan();
    test_brawl_plan();
    test_target_rules();

    if (g_failures == 0) {
        std::printf("all checks passed\n");
        return 0;
    }
    std::printf("%d check(s) failed\n", g_failures);
    return 1;
}

