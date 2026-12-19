#pragma once

#include <cstdint>

namespace secure_dcl {

// WWE 2K26 entrance frame-rate field, verified against the installed
// WWE2K26_x64.exe (SHA-256 7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5).
//
// The value sits inside a 0x20-byte record in .rodata:
//
//   +0x00  float  426.4102 (0x43D53480)
//   +0x04  uint32 frame-rate field, 1 at rest, 60 once patched
//   +0x08  uint32
//   +0x0C  uint32 hash
//   +0x10  float
//   ...
//
// The external reference tool writes one byte (0x3C) to 0x1446B8C24 and
// 0x1446B8C40. The first address is this field. The second is the low byte of a
// neighbouring float and has no effect, which is why only one write matters.
inline constexpr std::uint32_t kEntranceFpsRecordHeadRva = 0x46B8C20;
inline constexpr std::uint32_t kEntranceFpsFieldRva = 0x46B8C24;
inline constexpr std::uint32_t kEntranceFpsRecordHeadValue = 0x43D53480; // 426.4102f
inline constexpr std::uint32_t kEntranceFpsStockValue = 1;
inline constexpr std::uint32_t kEntranceFpsTargetValue = 60;

enum class FpsPatchDecision {
    apply,     // stock record, safe to write 60
    already,   // already 60, nothing to do
    mismatch,  // anchors do not match this build; do not write
};

// Decide what to do from the two observed 32-bit values. Pure so the guard can
// be tested without the game.
inline FpsPatchDecision evaluate_entrance_fps_patch(std::uint32_t record_head,
                                                    std::uint32_t field) noexcept {
    if (record_head != kEntranceFpsRecordHeadValue) return FpsPatchDecision::mismatch;
    if (field == kEntranceFpsTargetValue) return FpsPatchDecision::already;
    if (field == kEntranceFpsStockValue) return FpsPatchDecision::apply;
    return FpsPatchDecision::mismatch;
}

} // namespace secure_dcl
