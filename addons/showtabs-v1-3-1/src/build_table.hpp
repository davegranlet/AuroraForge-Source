#pragma once
// Aurora Forge — Show Tabs: per-build constants and layout, derived from the
// reference binary's machine code (see SPEC.md for every derivation).
//
// All RVAs are relative to the WWE 2K26 x64 game image, never to this plugin.

#include <array>
#include <cstdint>

namespace aurora::showtabs {

// ---------------------------------------------------------------------------
// Supported game builds.
//
// The reference keys its whole behaviour on the host exe's
// IMAGE_FILE_HEADER.TimeDateStamp and carries one row per build. On any other
// stamp it logs that the update is unsupported and leaves the game alone.
// ---------------------------------------------------------------------------
struct BuildProfile {
    std::uint32_t time_date_stamp;
    std::uint32_t roster_filter_function_rva; // function whose table slot is hooked
    std::uint32_t tab_info_function_rva;      // function whose table slot is hooked
    std::uint32_t tab_list_global_rva;        // global holding the string-table object
    std::uint32_t cycle_patch_rva;            // LB/RB tab-cycle function, patch window
};

inline constexpr std::array<BuildProfile, 2> kBuilds{{
    // Stamp 0x6AB5B298 == 2026-09-24 UTC. The shipped prose calls this the
    // "2026-09-24" update.
    {0x6AB5B298u, 0x01AEFD30u, 0x01CF0770u, 0x04A466D8u, 0x01A8E0F5u},
    // Stamp 0x6AD18546 == 2026-10-16 UTC; the prose calls it the 2026-10-28 update.
    {0x6AD18546u, 0x01AF0440u, 0x01CF0C40u, 0x04A4D750u, 0x01A8E845u},
}};

// ---------------------------------------------------------------------------
// Code anchors.
// ---------------------------------------------------------------------------

// 12-byte prologue of the function that holds the roster-filter table slot.
inline constexpr std::array<std::uint8_t, 12> kRosterFilterPrologue{
    0x4C, 0x8B, 0xDC, 0x53, 0x55, 0x57, 0x41, 0x55, 0x41, 0x56, 0x41, 0x57};

// 12-byte prologue of the function that holds the tab-info table slot.
inline constexpr std::array<std::uint8_t, 12> kTabInfoPrologue{
    0x48, 0x89, 0x5C, 0x24, 0x10, 0x48, 0x89, 0x6C, 0x24, 0x18, 0x56, 0x57};

// LB/RB tab-cycle patch window: 14 bytes checked as two overlapping qwords
// (offset 0 and offset 6). Two single bytes inside it are rewritten.
//
//   85 DB        test ebx,ebx
//   7F 04        jg  +4          -> patch to 79 (jns)
//   8B DF        mov ebx,edi
//   EB 06        jmp +6
//   3B DF        cmp ebx,edi
//   41 0F 4D DD  cmovge ebx,r13d -> patch 4D to 4F (cmovg)
inline constexpr std::array<std::uint8_t, 14> kCycleContext{
    0x85, 0xDB, 0x7F, 0x04, 0x8B, 0xDF, 0xEB, 0x06, 0x3B, 0xDF, 0x41, 0x0F, 0x4D, 0xDD};

inline constexpr std::array<std::uint8_t, 14> kCyclePatched{
    0x85, 0xDB, 0x79, 0x04, 0x8B, 0xDF, 0xEB, 0x06, 0x3B, 0xDF, 0x41, 0x0F, 0x4F, 0xDD};

inline constexpr std::uint32_t kCyclePatchOffsetA = 2;  // 0x7F -> 0x79
inline constexpr std::uint32_t kCyclePatchOffsetB = 12; // 0x4D -> 0x4F

// ---------------------------------------------------------------------------
// Tab list layout.
//
// The reference allocates one 0x1C6C-byte block: nine 0x328-byte records and a
// dword count in the last four bytes. Field offsets below are measured from its
// own `calloc(1, 0x1C6C)`, `stride 0x328`, `[0x1C68]` count and `+0x284` /
// `+0x288` accesses.
// ---------------------------------------------------------------------------
namespace tab_record {
inline constexpr std::uint32_t kStride = 0x328;
inline constexpr std::uint32_t kCapacity = 9;
inline constexpr std::uint32_t kBufferBytes = 0x1C6C;
inline constexpr std::uint32_t kCountOffset = 0x1C68;

inline constexpr std::uint32_t kStockIndex = 0x000; // int32; <0 means a user tab
inline constexpr std::uint32_t kName = 0x004;       // char[0x80]
inline constexpr std::uint32_t kNameBytes = 0x80;
inline constexpr std::uint32_t kMembers = 0x084;    // bitmask, id/8
inline constexpr std::uint32_t kMemberBytes = 0x200;
inline constexpr std::uint32_t kMemberCount = 0x284; // int32
inline constexpr std::uint32_t kLabel = 0x288;       // char[0xA0] "(MYSTERY ...)"
inline constexpr std::uint32_t kLabelBytes = 0xA0;
inline constexpr std::uint32_t kMaxWrestlerId = 0x1000;

inline constexpr std::uint32_t user_tab_marker = 0xFFFFFFFFu;
} // namespace tab_record

// Stock tabs, in the reference's own index order (case-insensitive names in
// tabs.ini, the `Stock=` key).
inline constexpr std::array<const char *, 11> kStockTabNames{
    "All", "Male", "Female", "CustomSuperstars", "Downloaded", "Cruiserweight",
    "LightHeavyweight", "Heavyweight", "SuperHeavyweight", "Champions", "Managers"};

// ---------------------------------------------------------------------------
// Tab descriptors as the game sees them, keyed by the text ids the reference
// maps in its "(MYSTERY ...)" hook. Kept as data so the mapping is auditable;
// only the first nine places exist on screen.
// ---------------------------------------------------------------------------
inline constexpr std::uint32_t kTabPlaces = 9;

} // namespace aurora::showtabs
