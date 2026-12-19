// Aurora Forge — ManagerBrawl patch table (cleanroom reimplementation).
//
// Three patches, all derived from the game image:
//   1. AI-controller vtable slot +0x28            -> our AI update hook
//   2. Referee-AI vtable slot +0x28               -> our referee hook
//   3. game target picker, 14-byte inline jmp     -> our target hook (+ trampoline)
// plus two derived, non-patched facts: the opening-bell byte and the three
// character->meter displacements.
//
// Signatures and derivations: SPEC.md Part B. Fail-closed at plugin level.

#pragma once

#include "anchor_engine.hpp"

namespace aurora::mpe {

namespace brawl_patterns {

// AI-controller vtable construction site.
inline constexpr const char* kAiVtableSite =
    "E8 ?? ?? ?? ?? 90 48 8D 05 ?? ?? ?? ?? 49 89 06 "
    "4C 8B 3D ?? ?? ?? ?? 49 81 C7 40 8B 03 00";

// Referee-AI vtable construction site.
inline constexpr const char* kRefereeVtableSite =
    "E8 ?? ?? ?? ?? 90 48 8D 05 ?? ?? ?? ?? 49 89 06 "
    "48 8B 35 ?? ?? ?? ?? 48 81 C6 40 8B 03 00";

// Opening-bell global: `c6 05 disp32 01` inside the bell handler.
inline constexpr const char* kBellFlag =
    "48 8B 8B A0 00 00 00 48 8B 7C 24 30 C6 83 AC 00 00 00 01 "
    "C6 05 ?? ?? ?? ?? 01 48 85 C9";

// Character -> component -> meter accessor; yields the three displacements.
inline constexpr const char* kMeterAccessor =
    "48 8B 80 ?? ?? ?? ?? 48 85 C0 74 ?? "
    "48 8B 88 ?? ?? ?? ?? 48 85 C9 74 ?? C5 FA 10 41 ?? EB";

// Expected vtable slot contents (used as consistency checks, never patched).
inline constexpr const char* kAiUpdateFunction =
    "40 53 48 83 EC 20 80 B9 EE 10 00 00 00 48 8B D9 74 09 "
    "48 8B 01 FF 90 B8 00 00 00";
inline constexpr const char* kAiSecondarySlotFunction =
    "48 89 5C 24 18 48 89 74 24 20 57 48 83 EC 20 "
    "48 8B 81 38 10 00 00 48 8B F9 48 63 F2";
inline constexpr const char* kRefereeUpdateFunction =
    "40 53 48 83 EC 20 48 8B 05 ?? ?? ?? ?? 48 8B D9 80 78 3E 00 74 05 "
    "E8 ?? ?? ?? ?? 48 8B 43 10 48 83 B8 00 07 00 00 00";

// The game's own "pick a target" routine (index in edx, 0..0xFE).
inline constexpr const char* kTargetPicker =
    "48 89 5C 24 18 48 89 6C 24 20 56 57 41 56 48 83 EC 40 "
    "48 8B 05 ?? ?? ?? ?? 48 33 C4 48 89 44 24 38 45 33 F6 8B F2 "
    "41 0F B6 E8 48 8B D9 81 FA FF 00 00 00";

} // namespace brawl_patterns

// Offsets/derivations measured from the matched bytes.
inline constexpr std::int32_t kVtableDispOffset = 0x09; // int32 inside `lea rax,[rip+disp]`
inline constexpr std::int32_t kVtableAddend = 0x0D;     // to the vtable base
inline constexpr std::int32_t kAiPatchSlot = 0x28;      // AI update slot
inline constexpr std::int32_t kAiWitnessSlot = 0x48;    // must hold the secondary function
inline constexpr std::int32_t kRefereePatchSlot = 0x28;
inline constexpr std::int32_t kBellDispOffset = 0x15;
inline constexpr std::int32_t kBellAddend = 0x1A;
inline constexpr std::int32_t kMeterDisp1 = 0x03;
inline constexpr std::int32_t kMeterDisp2 = 0x0F;
inline constexpr std::int32_t kMeterDisp3 = 0x1C;

inline constexpr std::size_t kTargetPickerStolenBytes = 14; // all prologue, no RIP-relative
inline constexpr std::size_t kTrampolineBytes = 0x40;

struct BrawlReplacements {
    std::uint8_t* ai_update_hook = nullptr;
    std::uint8_t* referee_hook = nullptr;
    std::uint8_t* target_hook = nullptr;
    std::uint8_t* trampoline = nullptr; // >= kTrampolineBytes writable bytes
};

struct BrawlLayout {
    std::uint8_t* bell_flag = nullptr;      // may be null (documented fallback)
    std::uint8_t* ai_vtable = nullptr;
    std::uint8_t* referee_vtable = nullptr;
    std::uint8_t* target_picker = nullptr;
    std::uint8_t* target_picker_resume = nullptr;
    std::int32_t meter_disp[3] = {0, 0, 0};
};

namespace detail {

inline bool resolve_pattern(const anchors::Image& image, const char* text, const char* label,
                            std::uint8_t** out, anchors::Plan& plan) {
    anchors::Pattern pattern;
    pattern.name = label;
    if (!anchors::parse_pattern(text, pattern)) {
        plan.fail(std::string(label) + ": signature text is not valid");
        return false;
    }
    const anchors::Match match = anchors::find_unique(image, pattern);
    plan.note(anchors::describe_match(label, match));
    if (match.count != 1) {
        plan.fail(std::string(label) + (match.count == 0 ? ": anchor not present in this image"
                                                         : ": anchor is not unique"));
        return false;
    }
    *out = match.address;
    return true;
}

inline bool read_vtable_base(std::uint8_t* site, std::uint8_t** out, const char* label,
                             anchors::Plan& plan) {
    const std::int32_t disp = anchors::read_i32(site + kVtableDispOffset);
    std::uint8_t* base = site + disp + kVtableAddend;
    if (base <= site) {
        plan.fail(std::string(label) + ": derived vtable is behind the construction site");
        return false;
    }
    *out = base;
    plan.note(std::string(label) + ": vtable at " + anchors::hex_address(base));
    return true;
}

inline bool slot_holds(std::uint8_t* slot, std::uint8_t* expected, const char* label,
                       anchors::Plan& plan) {
    const std::uint64_t value = anchors::read_u64(slot);
    const std::uint64_t want = static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(expected));
    if (value != want) {
        plan.fail(std::string(label) + ": slot does not hold the expected function");
        return false;
    }
    return true;
}

} // namespace detail

// Builds the complete plan. `layout` is filled even when the plan fails, so the
// caller can log what was derived.
inline bool build_brawl_plan(const anchors::Image& image, const BrawlReplacements& replace,
                             BrawlLayout& layout, anchors::Plan& plan) {
    if (replace.ai_update_hook == nullptr || replace.referee_hook == nullptr ||
        replace.target_hook == nullptr || replace.trampoline == nullptr) {
        plan.fail("replacement set is incomplete");
        return false;
    }
    // The trampoline is caller-provided writable+readable scratch (VirtualAlloc in
    // the live loader, a stack buffer in tests); it is deliberately outside the
    // game image view.

    // --- expected slot contents -------------------------------------------
    std::uint8_t* ai_update_fn = nullptr;
    std::uint8_t* ai_secondary_fn = nullptr;
    std::uint8_t* referee_update_fn = nullptr;
    if (!detail::resolve_pattern(image, brawl_patterns::kAiUpdateFunction, "AI update function",
                                 &ai_update_fn, plan) ||
        !detail::resolve_pattern(image, brawl_patterns::kAiSecondarySlotFunction,
                                 "AI secondary slot function", &ai_secondary_fn, plan) ||
        !detail::resolve_pattern(image, brawl_patterns::kRefereeUpdateFunction,
                                 "referee update function", &referee_update_fn, plan)) {
        return false;
    }

    // --- vtable sites ------------------------------------------------------
    std::uint8_t* ai_site = nullptr;
    std::uint8_t* referee_site = nullptr;
    if (!detail::resolve_pattern(image, brawl_patterns::kAiVtableSite, "AI vtable site", &ai_site,
                                 plan) ||
        !detail::resolve_pattern(image, brawl_patterns::kRefereeVtableSite, "referee vtable site",
                                 &referee_site, plan)) {
        return false;
    }
    if (!detail::read_vtable_base(ai_site, &layout.ai_vtable, "AI vtable", plan) ||
        !detail::read_vtable_base(referee_site, &layout.referee_vtable, "referee vtable", plan)) {
        return false;
    }
    if (!anchors::image_contains(image, layout.ai_vtable, kAiWitnessSlot + 8) ||
        !anchors::image_contains(image, layout.referee_vtable, kRefereePatchSlot + 8)) {
        plan.fail("derived vtable lies outside the game image");
        return false;
    }

    // --- target picker -----------------------------------------------------
    if (!detail::resolve_pattern(image, brawl_patterns::kTargetPicker, "target picker",
                                 &layout.target_picker, plan)) {
        return false;
    }
    layout.target_picker_resume = layout.target_picker + kTargetPickerStolenBytes;
    if (!anchors::image_contains(image, layout.target_picker, kTargetPickerStolenBytes)) {
        plan.fail("target picker lies outside the game image");
        return false;
    }

    // --- character -> meter accessor (three displacements) -----------------
    std::uint8_t* meter = nullptr;
    if (!detail::resolve_pattern(image, brawl_patterns::kMeterAccessor, "meter accessor", &meter,
                                 plan)) {
        return false;
    }
    layout.meter_disp[0] = anchors::read_i32(meter + kMeterDisp1);
    layout.meter_disp[1] = anchors::read_i32(meter + kMeterDisp2);
    layout.meter_disp[2] = static_cast<std::int32_t>(meter[kMeterDisp3]); // vmovss uses a disp8
    if (layout.meter_disp[0] <= 0 || layout.meter_disp[1] <= 0 || layout.meter_disp[2] <= 0) {
        plan.fail("meter accessor displacements are not plausible");
        return false;
    }
    plan.note("meter displacements: " + anchors::hex_value(static_cast<std::uint64_t>(layout.meter_disp[0])) +
              ", " + anchors::hex_value(static_cast<std::uint64_t>(layout.meter_disp[1])) + ", " +
              anchors::hex_value(static_cast<std::uint64_t>(layout.meter_disp[2])));

    // --- bell flag (optional, documented fallback) -------------------------
    {
        anchors::Pattern pattern;
        pattern.name = "bell flag";
        std::uint8_t* bell_site = nullptr;
        if (anchors::parse_pattern(brawl_patterns::kBellFlag, pattern)) {
            const anchors::Match m = anchors::find_unique(image, pattern);
            if (m.count == 1) {
                bell_site = m.address;
                layout.bell_flag =
                    bell_site + anchors::read_i32(bell_site + kBellDispOffset) + kBellAddend;
                if (anchors::image_contains(image, layout.bell_flag, 1)) {
                    plan.note("bell flag at " + anchors::hex_address(layout.bell_flag));
                } else {
                    layout.bell_flag = nullptr;
                    plan.note("bell flag derived outside the image (documented fallback)");
                }
            } else {
                plan.note(anchors::describe_match("bell flag", m) +
                          " (documented fallback: count from match load)");
            }
        }
    }

    // --- validate before writing ------------------------------------------
    if (!detail::slot_holds(layout.ai_vtable + kAiPatchSlot, ai_update_fn, "AI update slot", plan) ||
        !detail::slot_holds(layout.ai_vtable + kAiWitnessSlot, ai_secondary_fn,
                            "AI secondary witness slot", plan) ||
        !detail::slot_holds(layout.referee_vtable + kRefereePatchSlot, referee_update_fn,
                            "referee update slot", plan)) {
        return false;
    }

    // --- writes ------------------------------------------------------------
    // 1. trampoline: stolen prologue, then an absolute jmp back.
    std::uint8_t trampoline[kTargetPickerStolenBytes + 6 + 8];
    std::memcpy(trampoline, layout.target_picker, kTargetPickerStolenBytes);
    trampoline[kTargetPickerStolenBytes + 0] = 0xFF;
    trampoline[kTargetPickerStolenBytes + 1] = 0x25;
    std::memset(trampoline + kTargetPickerStolenBytes + 2, 0, 4);
    anchors::put_u64(trampoline + kTargetPickerStolenBytes + 6, layout.target_picker_resume);
    if (!plan.write(replace.trampoline, trampoline, sizeof(trampoline), "target trampoline")) {
        return false;
    }

    // 2. site: jmp qword ptr [rip+0] -> our hook.
    std::uint8_t jump[14];
    jump[0] = 0xFF;
    jump[1] = 0x25;
    std::memset(jump + 2, 0, 4);
    anchors::put_u64(jump + 6, replace.target_hook);
    if (!plan.write(layout.target_picker, jump, sizeof(jump), "target picker hook")) {
        return false;
    }

    // 3. AI vtable slot.
    std::uint8_t slot_value[8];
    anchors::put_u64(slot_value, replace.ai_update_hook);
    if (!plan.write(layout.ai_vtable + kAiPatchSlot, slot_value, sizeof(slot_value),
                    "AI update slot")) {
        return false;
    }

    // 4. referee vtable slot.
    anchors::put_u64(slot_value, replace.referee_hook);
    if (!plan.write(layout.referee_vtable + kRefereePatchSlot, slot_value, sizeof(slot_value),
                    "referee update slot")) {
        return false;
    }

    return true;
}

} // namespace aurora::mpe
