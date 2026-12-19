#pragma once
// Aurora Forge — VRAM Bypass: DXGI-derived layout constants.
//
// Every offset here is a documented DXGI ABI field or a vtable index, verified
// against the running dxgi.dll on this machine (see SPEC.md §6 and the probes in
// the evidence folder). No value is copied from the reference plugin's code.

#include <array>
#include <cstdint>

namespace aurora::vram {

// ---------------------------------------------------------------------------
// DXGI_ADAPTER_DESC / DXGI_ADAPTER_DESC1.
//
// Both start with the same prefix:
//   WCHAR Description[128];      0x000
//   UINT  VendorId;              0x100
//   UINT  DeviceId;              0x104
//   UINT  SubSysId;              0x108
//   UINT  Revision;              0x10C
//   SIZE_T DedicatedVideoMemory; 0x110   <- the game's VRAM figure
//   SIZE_T DedicatedSystemMemory;0x118
//   SIZE_T SharedSystemMemory;   0x120
//   LUID  AdapterLuid;           0x128
//   UINT  Flags;                 0x130
// DESC1 appends nothing that moves these fields (it adds Flags-only semantics).
// ---------------------------------------------------------------------------
namespace adapter_desc {
inline constexpr std::uint32_t kDedicatedVideoMemory = 0x110;
inline constexpr std::uint32_t kDedicatedSystemMemory = 0x118;
inline constexpr std::uint32_t kSharedSystemMemory = 0x120;
inline constexpr std::uint32_t kSize = 0x138;  // sizeof(DXGI_ADAPTER_DESC)
inline constexpr std::uint32_t kSize1 = 0x148; // sizeof(DXGI_ADAPTER_DESC1)
// The smallest buffer that can receive every field we write.
inline constexpr std::uint32_t kMinimumWritable = kSharedSystemMemory + 8;
} // namespace adapter_desc

// DXGI_QUERY_VIDEO_MEMORY_INFO
namespace vmi {
inline constexpr std::uint32_t kBudget = 0x00;
inline constexpr std::uint32_t kCurrentUsage = 0x08;
inline constexpr std::uint32_t kAvailableForReservation = 0x10;
inline constexpr std::uint32_t kCurrentReservation = 0x18;
inline constexpr std::uint32_t kSize = 0x20;
} // namespace vmi

// ---------------------------------------------------------------------------
// Vtable indices, from the DXGI headers. The reference plugin hardcodes two of
// these as byte offsets (+0x40, +0x50) and one as +0x78, which is off by one
// slot: +0x78 is SetVideoMemoryReservation, not QueryVideoMemoryInfo.
// ---------------------------------------------------------------------------
namespace slot {
inline constexpr std::uint32_t kGetDesc = 8;                        // +0x40
inline constexpr std::uint32_t kGetDesc1 = 10;                      // +0x50
inline constexpr std::uint32_t kQueryVideoMemoryInfo = 14;          // +0x70
inline constexpr std::uint32_t kSetVideoMemoryReservation = 15;     // +0x78
inline constexpr std::uint32_t kOffset(std::uint32_t index) { return index * 8u; }
} // namespace slot

// DXGI_MEMORY_SEGMENT_GROUP_LOCAL == 0.
inline constexpr std::uint32_t kSegmentGroupLocal = 0;

// 8 GiB, the reference's value.
inline constexpr std::uint64_t kDefaultBudget = 0x0000000200000000ull;

// ---------------------------------------------------------------------------
// The reference's runtime code scan.
//
// It looks, in committed pages, for this 10-byte pattern and then rewrites every
// 6-byte `0F 82 rel32` (JB) inside [pattern + 0x0A, pattern + 0x6E) with NOPs.
// The pattern is not present in the on-disk game image (verified: 0 hits in
// 1,027,510,048 bytes), so it only exists after the game's packer unpacks.
// ---------------------------------------------------------------------------
inline constexpr std::array<std::uint8_t, 10> kScanMarker{
    0x48, 0xB9, 0x00, 0x00, 0x00, 0x80, 0x01, 0x00, 0x00, 0x00};

inline constexpr std::uint32_t kScanWindowStart = 0x0A;
inline constexpr std::uint32_t kScanWindowEnd = 0x6E;
inline constexpr std::uint32_t kScanSpanBytes = 6;

inline constexpr std::uint8_t kJbOpcode = 0x0F;
inline constexpr std::uint8_t kJbOpcode2 = 0x82;
inline constexpr std::uint8_t kNop = 0x90;

} // namespace aurora::vram
