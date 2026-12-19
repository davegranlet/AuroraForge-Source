// Aurora Forge — NoManagerEject patch table (cleanroom reimplementation).
//
// Behaviour reproduced: two function pointers in the game's referee-AI object
// are replaced by stubs that return 0, so the referee neither walks over to
// eject a manager nor performs the ejection.
//
// Measured anchors and derivation are documented in SPEC.md Part A. The
// signature strings are measurements of the *game* image (what the routine looks
// like), not text taken from the reference plugin.

#pragma once

#include "anchor_engine.hpp"

namespace aurora::mpe {

struct EjectEntry {
    const char* name;      // our label
    const char* ini_key;   // published config interface (interoperability)
    const char* pattern;   // AOB signature over the game image
};

// Index 0 = the ejection transition, index 1 = the walk-over AI behaviour.
inline constexpr EjectEntry kEjectEntries[2] = {
    {"eject transition", "BlockEjection",
     "83 FA 4B 0F 94 C0 C3 CC CC CC CC CC CC CC CC CC "
     "40 53 48 83 EC 20 48 8B D9 E8 ?? ?? ?? ?? 4C 8B 43 08 B9 C9 02 00 00"},
    {"eject AI behaviour", "BlockRefereeApproach",
     "48 89 5C 24 08 48 89 74 24 10 57 48 83 EC 30 80 3D ?? ?? ?? ?? 00 "
     "48 8B FA 0F 85 ?? ?? ?? ?? 48 8B 9A 58 1C 00 00 48 85 DB 0F 84 ?? ?? ?? "
     "0F B6 83 C8 4C 00 00 3C 02 74 ?? 3C 14 0F 85"},
};

struct EjectResolution {
    std::uint8_t* function = nullptr; // matched code address
    std::uint8_t* slot = nullptr;     // unique qword in the image pointing at it
};

// Resolves one entry. `code` is the executable-section view (signatures) and
// `data` the non-executable view (the vtable slot). Returns false with a
// human-readable reason recorded in `plan`.
inline bool resolve_eject_entry(const anchors::Image& code, const anchors::Image& data,
                                const EjectEntry& entry, EjectResolution& out,
                                anchors::Plan& plan) {
    anchors::Pattern pattern;
    pattern.name = entry.name;
    if (!anchors::parse_pattern(entry.pattern, pattern)) {
        plan.fail(std::string(entry.name) + ": signature text is not valid");
        return false;
    }

    const anchors::Match match = anchors::find_unique(code, pattern);
    plan.note(anchors::describe_match(entry.name, match));
    if (match.count == 0) {
        plan.fail(std::string(entry.name) + ": anchor not present in this image");
        return false;
    }
    if (match.count > 1) {
        plan.fail(std::string(entry.name) + ": anchor is not unique");
        return false;
    }

    const anchors::PointerHit hit = anchors::find_unique_pointer(data, match.address);
    if (hit.count == 0) {
        plan.fail(std::string(entry.name) + ": no vtable slot points at the function");
        return false;
    }
    if (hit.count > 1) {
        plan.fail(std::string(entry.name) + ": more than one slot points at the function");
        return false;
    }

    out.function = match.address;
    out.slot = hit.slot;
    plan.note(std::string(entry.name) + ": slot at " + anchors::hex_address(hit.slot));
    return true;
}

// Builds the whole plan. Fail-closed: if any enabled entry cannot be resolved
// and validated, no write survives (the reference plugin degrades per entry; we
// deliberately do not — half a referee fix is worse than none).
inline bool build_eject_plan(const anchors::Image& code, const anchors::Image& data,
                             const bool enabled[2], std::uint8_t* const stubs[2],
                             anchors::Plan& plan) {
    EjectResolution resolved[2];
    int active = 0;

    for (int i = 0; i < 2; ++i) {
        if (!enabled[i]) {
            plan.note(std::string(kEjectEntries[i].name) + ": disabled by configuration");
            continue;
        }
        if (stubs[i] == nullptr) {
            plan.fail(std::string(kEjectEntries[i].name) + ": no replacement stub supplied");
            return false;
        }
        if (!resolve_eject_entry(code, data, kEjectEntries[i], resolved[i], plan)) {
            return false;
        }
        ++active;
    }

    if (active == 0) {
        plan.note("all entries disabled; nothing to do");
        return true;
    }

    for (int i = 0; i < 2; ++i) {
        if (!enabled[i]) continue;

        std::uint8_t replacement[8];
        anchors::put_u64(replacement, stubs[i]);
        if (!plan.write(resolved[i].slot, replacement, sizeof(replacement), kEjectEntries[i].name)) {
            return false;
        }
    }
    return true;
}

// Still used by the module: the stub body we install is a bare
// `xor eax,eax; ret`, allocated once per plugin instance.
inline constexpr std::uint8_t kFalseStub[] = {0x31, 0xC0, 0xC3};

} // namespace aurora::mpe
