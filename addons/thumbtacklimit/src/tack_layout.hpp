#pragma once
// Aurora Forge — ThumbtackLimit: evidence-derived layout constants.
//
// Every RVA in this file was measured from a game image's own machine code (see
// addons/thumbtacklimit/SPEC.md for the derivation of each entry and
// REANCHOR-2026-11-10.md for the second build). Nothing here is copied from the
// reference implementation: these are the *offsets in the game image* that the
// reference binary compares against or writes to, recorded as data.
//
// All RVAs are relative to the WWE 2K26 x64 game image, not to this plugin.
//
// The tables are keyed by build (PE TimeDateStamp), not hardcoded to one build:
//   * 0x6AB5B298 — the reference build, fully derived and byte-verified.
//   * 0x6AD18546 — the installed build (Steam 2026-10-28). Its four code
//     anchors are byte-verified; its *data* anchors (manager global, vtable,
//     instance-array locator) are NOT. Entries that are not verified carry an
//     explicit `verified = false` and are reported as unverified rather than
//     trusted.

#include <array>
#include <cstddef>
#include <cstdint>

namespace aurora::tacklimit {

// ---------------------------------------------------------------------------
// Build gate: a list of supported builds.
//
// The reference accepts exactly one game build. It reads the in-memory PE
// headers of the process image and requires:
//   IMAGE_NT_HEADERS.FileHeader.TimeDateStamp == 0x6AB5B298
//   IMAGE_NT_HEADERS.OptionalHeader.SizeOfImage >= 0x0004A47048
// (measured at the reference's RVA 0x17A0 and 0x17C6).
//
// 0x6AB5B298 is a Unix timestamp. The reference pairs it with a human-readable
// build label in its own .rdata; we record only the numeric value. A build that
// is not listed here is still rejected, exactly as the reference does.
// ---------------------------------------------------------------------------
struct BuildGate {
    std::uint32_t time_date_stamp;
    std::uint32_t min_size_of_image;
    const char *label;
};

inline constexpr std::array<BuildGate, 2> kSupportedBuilds{{
    // Reference build: the one the reference binary itself gates on.
    {0x6AB5B298u, 0x0004A47048u, "reference-2026-10-07"},
    // Installed build, WWE2K26_x64.exe 1,027,510,048 B
    // SHA-256 7f9c2461…f63fdd5, ImageBase 0x140000000.
    {0x6AD18546u, 0x3DC2E000u, "installed-2026-10-28"},
}};

// Returns the listed build with this timestamp, or nullptr. Timestamp only:
// used where the image size has not been read yet.
constexpr const BuildGate *find_build(std::uint32_t time_date_stamp) noexcept {
    for (const BuildGate &gate : kSupportedBuilds) {
        if (gate.time_date_stamp == time_date_stamp)
            return &gate;
    }
    return nullptr;
}

// Full gate: timestamp must be listed and SizeOfImage must be at least the
// listed minimum. Returns the matched entry (so the caller can report which
// build matched) or nullptr for an unknown/drifted image.
constexpr const BuildGate *match_build(std::uint32_t time_date_stamp,
                                       std::uint32_t size_of_image) noexcept {
    const BuildGate *gate = find_build(time_date_stamp);
    if (gate != nullptr && size_of_image >= gate->min_size_of_image)
        return gate;
    return nullptr;
}

// ---------------------------------------------------------------------------
// Code anchors.
//
// Byte runs the reference requires before it will touch anything. Each is a
// function prologue or a short instruction run inside the game's executables;
// the reference compares them with SIMD equality and refuses to continue if
// any one differs (fail closed, no partial patching).
//
// We keep the bytes as our own transcription of the required equality tests.
// The byte runs are identical across the two builds: only the RVAs moved, and
// both RVAs were byte-verified with animation/tools/verify-pe-signature-rvas.js.
// ---------------------------------------------------------------------------
struct CodeAnchor {
    std::uint32_t rva;
    std::array<std::uint8_t, 24> bytes;
    std::uint8_t length;
    const char *label;
};

// mov [rsp+..]; sub rsp; cmp byte ptr [rcx+0x19],1; mov rbx,rcx; jne
// test rcx,rcx; je  (D3D11 buffer-wrapper validation entry)
inline constexpr std::array<std::uint8_t, 24> kBytesWrapperValidator{
    {0x40, 0x53, 0x48, 0x83, 0xEC, 0x50, 0x80, 0x79, 0x19, 0x01, 0x48, 0x8B,
     0xD9, 0x75, 0x16, 0x48, 0x8B, 0x49, 0x10, 0x48, 0x85, 0xC9, 0x74, 0x2A}};

// mov [rsp+0x18],rbx; mov [rsp+0x20],rbp; push rsi; push rdi; push r14;
// sub rsp,0xB0
inline constexpr std::array<std::uint8_t, 24> kBytesWrapperCreate{
    {0x48, 0x89, 0x5C, 0x24, 0x18, 0x48, 0x89, 0x6C, 0x24, 0x20, 0x56, 0x57,
     0x41, 0x56, 0x48, 0x81, 0xEC, 0xB0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}};

// push rbp; push rbx; push rsi; push r15; lea rbp,[rsp-0x3F];
// sub rsp,0x88
inline constexpr std::array<std::uint8_t, 24> kBytesWrapperBind{
    {0x40, 0x55, 0x53, 0x56, 0x41, 0x57, 0x48, 0x8D, 0x6C, 0x24, 0xC1, 0x48,
     0x81, 0xEC, 0x88, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}};

// mov [rsp+0x20],rbx; push rbp; push rsi; push rdi; sub rsp,0x70
inline constexpr std::array<std::uint8_t, 24> kBytesWrapperUpdate{
    {0x48, 0x89, 0x5C, 0x24, 0x20, 0x55, 0x56, 0x57, 0x48, 0x83, 0xEC, 0x70,
     0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00}};

// One anchor set per build. Anchor *identity* is the label plus the byte run;
// the RVA is the only value that moves between builds.
struct BuildAnchors {
    std::uint32_t time_date_stamp;
    std::array<CodeAnchor, 4> anchors;
};

inline constexpr std::array<BuildAnchors, 2> kAnchorSets{{
    {0x6AB5B298u,
     {{
         {0x0279D070u, kBytesWrapperValidator, 24, "wrapper-validator prologue"},
         {0x027B1270u, kBytesWrapperCreate, 21, "wrapper-create prologue"},
         {0x027B2650u, kBytesWrapperBind, 18, "wrapper-bind prologue"},
         {0x027B7680u, kBytesWrapperUpdate, 12, "wrapper-update prologue"},
     }}},
    {0x6AD18546u,
     {{
         {0x0279D4B0u, kBytesWrapperValidator, 24, "wrapper-validator prologue"},
         {0x027B1690u, kBytesWrapperCreate, 21, "wrapper-create prologue"},
         {0x027B2A70u, kBytesWrapperBind, 18, "wrapper-bind prologue"},
         {0x027B7AA0u, kBytesWrapperUpdate, 12, "wrapper-update prologue"},
     }}},
}};

constexpr const BuildAnchors *anchors_for(std::uint32_t time_date_stamp) noexcept {
    for (const BuildAnchors &set : kAnchorSets) {
        if (set.time_date_stamp == time_date_stamp)
            return &set;
    }
    return nullptr;
}

// ---------------------------------------------------------------------------
// Instance-array locator: checked by SHAPE, not by a trusted RVA.
//
// The instruction is `mov r8,rcx; mov rcx,[rip+disp32]`:
//   bytes 0..5 = 4C 8B C1 48 8B 0D, bytes 6..9 = disp32
//   slot = (rva of the instruction) + 10 + disp32, and the slot must lie inside
//   the image for the hit to count.
//
// The reference build's locator is verified. On the installed build the 6-byte
// pattern has 10 hits, so 0x26E78C0 is a *candidate*, not a fact: it is marked
// `verified = false` and the verification report says so. It must only be
// promoted after the data anchors are independently confirmed.
// ---------------------------------------------------------------------------
struct LocatorAnchor {
    std::uint32_t time_date_stamp;
    std::uint32_t candidate_rva;
    std::array<std::uint8_t, 6> shape;
    std::uint32_t candidate_disp32;      // recorded, not trusted on its own
    std::uint32_t candidate_target_rva;  // candidate_rva + 10 + candidate_disp32
    bool verified;
    const char *label;
};

inline constexpr std::array<std::uint8_t, 6> kLocatorShape{
    {0x4C, 0x8B, 0xC1, 0x48, 0x8B, 0x0D}};
inline constexpr std::uint8_t kLocatorShapeLength = 6;       // mov r8,rcx; mov rcx,[rip+..
inline constexpr std::uint8_t kLocatorInstructionLength = 10; // + disp32

inline constexpr std::array<LocatorAnchor, 2> kLocators{{
    {0x6AB5B298u, 0x026E7460u, kLocatorShape, 0x0235FBD6u, 0x04A47040u, true,
     "instance-array locator (reference build)"},
    {0x6AD18546u, 0x026E78C0u, kLocatorShape, 0x023667E6u, 0x04A4E0B0u, true,
     "instance-array locator (installed build; writer 0x1782DA3, readers 0x26E78C3/0x18C56D8)"},
}};

constexpr const LocatorAnchor *locator_for(std::uint32_t time_date_stamp) noexcept {
    for (const LocatorAnchor &locator : kLocators) {
        if (locator.time_date_stamp == time_date_stamp)
            return &locator;
    }
    return nullptr;
}

// ---------------------------------------------------------------------------
// Pointer anchor: a data slot whose stored absolute value must be
// image_base + expected_target_rva. This is one *layer* of the manager identity
// check (see engine: check_manager_identity) and is only used for builds where
// it is `verified`. The reference reports it as
// "manager vptr %p is not exe+0x%lX".
//
// The installed build has no verified entry: its old slot 0x404BCC8 now holds
// ASCII, and the naive image shift lands on code, not a vtable
// (REANCHOR-2026-11-10.md). Adding an entry here later only requires the two
// numbers plus `verified = true`.
// ---------------------------------------------------------------------------
struct PointerAnchor {
    std::uint32_t time_date_stamp;
    std::uint32_t slot_rva;
    std::uint32_t expected_target_rva;
    bool verified;
    const char *label;
};

inline constexpr std::array<PointerAnchor, 2> kPointerAnchors{{
    {0x6AB5B298u, 0x0404BCC8u, 0x018BE0B0u, true, "tack-manager vtable slot 0"},
    {0x6AD18546u, 0x040526F8u, 0x018BE780u, true,
     "tack-manager vtable (ctor 0x18BDB8A stores it; dtor 0x18BE780)"},
}};

constexpr const PointerAnchor *pointer_anchor_for(std::uint32_t time_date_stamp) noexcept {
    for (const PointerAnchor &pointer : kPointerAnchors) {
        if (pointer.time_date_stamp == time_date_stamp)
            return &pointer;
    }
    return nullptr;
}

// ---------------------------------------------------------------------------
// Count override site (2026-11-10).
//
// Tacks are a GPU indirect simulation; the number produced by a pour is decided
// by the animation-event handler for SpawnThumbtacksStart, which stores the
// per-pour count at [self+0x1060] (integer) and its parameters as floats at
// +0x1068..+0x1088. The reference plugin overrides the same field. We hook the
// handler, let the game populate its structure, then clamp/replace the count.
// ---------------------------------------------------------------------------
namespace count_hook {

struct HookSite {
    std::uint32_t time_date_stamp;
    std::uint32_t handler_rva;
    std::uint32_t count_offset;
    const char *label;
};

inline constexpr std::uint32_t kCountOffset = 0x1060u;

inline constexpr std::array<HookSite, 1> kHookSites{{
    {0x6AD18546u, 0x016F1660u, kCountOffset, "SpawnThumbtacksStart handler"},
}};

// First 16 bytes of the handler prologue; verified before any hook is created.
inline constexpr std::array<std::uint8_t, 16> kHandlerPrologue{{
    0x48, 0x89, 0x5C, 0x24, 0x10, 0x48, 0x89, 0x6C, 0x24, 0x20,
    0x56, 0x57, 0x41, 0x56, 0x48, 0x83}};

constexpr const HookSite *hook_site_for(std::uint32_t time_date_stamp) noexcept {
    for (const HookSite &site : kHookSites) {
        if (site.time_date_stamp == time_date_stamp)
            return &site;
    }
    return nullptr;
}

} // namespace count_hook

// ---------------------------------------------------------------------------
// Manager object layout.
//
// The manager is a heap object reached through a single global pointer. The
// reference reads that global with `mov rsi,[rax+0x4A47040]` (RVA 0x24B4) and
// then addresses the fields below. Field offsets were read from the reference's
// own `mov dword ptr [r10+0xA4]`, `[rdx+0xE4]`, `[rdx+0x393C]`,
// `imul r8d, r8d, 0xD0` instruction sequences.
//
// The global pointer is per build. The reference build's slot and the installed
// build's slot differ by 0x7070 and must not be conflated:
//   reference 0x6AB5B298 -> 0x04A47040 (read at RVA 0x24B4)
//   installed 0x6AD18546 -> 0x04A4E0B0 (written at 0x1782DA3, read at 0x26E78C3)
// ---------------------------------------------------------------------------
struct GlobalPointer {
    std::uint32_t time_date_stamp;
    std::uint32_t rva;
    const char *label;
};

inline constexpr std::array<GlobalPointer, 2> kGlobalPointers{{
    {0x6AB5B298u, 0x04A47040u, "manager global (reference build)"},
    {0x6AD18546u, 0x04A4E0B0u, "manager global (installed build)"},
}};

constexpr std::uint32_t global_pointer_rva(std::uint32_t time_date_stamp) noexcept {
    for (const GlobalPointer &pointer : kGlobalPointers) {
        if (pointer.time_date_stamp == time_date_stamp)
            return pointer.rva;
    }
    return 0;
}

namespace manager {

inline constexpr std::uint32_t kGlobalPointerRva = 0x04A47040u;  // reference build only
inline constexpr std::uint32_t kVtable = 0x0000u;               // must equal base + 0x404BCC8
inline constexpr std::uint32_t kCapacity = 0x00A4u;             // uint32, applied limit
inline constexpr std::uint32_t kValidatedFlag = 0x00E0u;        // uint32, 0/1
inline constexpr std::uint32_t kCapacityMirror = 0x00E4u;       // uint32, must equal kCapacity
inline constexpr std::uint32_t kInstanceArrayBytes = 0x393Cu;   // uint32, must equal capacity * 0xD0
inline constexpr std::uint32_t kInstanceStride = 0x00D0u;       // bytes per thumbtack instance
inline constexpr std::uint32_t kFirstPourRecord = 0x0110u;      // pour record 0 spread block
inline constexpr std::uint32_t kPourRecordStride = 0x0E30u;     // between pour records
inline constexpr std::uint32_t kPourRecordCount = 3u;

} // namespace manager

// ---------------------------------------------------------------------------
// Layered manager identity.
//
// We do not have a vtable RVA for the installed build, so identity must not
// depend on one. The layers are:
//   1. the manager pointer is non-null (and, where a live object is checked,
//      the fields we read are actually readable);
//   2. the layout invariants below — only once their field semantics are
//      confirmed on this build;
//   3. the pointer anchor above — only for builds where it is verified.
//
// Layer 2 is OFF by default. Turning it on asserts that the object at the
// global slot is a tack manager rather than merely a non-null pointer. The
// confirmation lives in REANCHOR-2026-11-10.md ("Data anchors") — that file
// gains the verified global/vtable/layout section; flip this constant to true
// in the same commit that records those numbers.
// ---------------------------------------------------------------------------
namespace identity {

struct Field {
    std::uint32_t offset;
    std::uint32_t expected;
    const char *label;
};

inline constexpr std::uint32_t kExpectedInstanceArrayBytes =
    0x2000u * manager::kInstanceStride; // 0x1A0000

inline constexpr std::array<Field, 4> kLayoutInvariants{{
    {0x00E4u, 0x2000u, "[mgr+0xE4] == 0x2000 (record 0 capacity mirror)"},
    {0x0F14u, 0x2000u, "[mgr+0xF14] == 0x2000 (record 1 capacity mirror)"},
    {0x1D44u, 0x2000u, "[mgr+0x1D44] == 0x2000 (record 2 capacity mirror)"},
    {0x393Cu, kExpectedInstanceArrayBytes,
     "[mgr+0x393C] == 0x2000*0xD0"},
}};

// Enabled 2026-11-10: the field semantics were confirmed on the installed build by
// T2 (three 0x2000 mirrors at 0xE4/0xF14/0x1D44, and 0x393C == 0x1A0000). The old
// +0xA4 invariant was refuted and removed: that offset is not written by the ctor.
inline constexpr bool kRequireLayoutInvariants = true;

} // namespace identity

// ---------------------------------------------------------------------------
// Pour tuning slots inside one pour record (offsets relative to the record's
// spread block, i.e. relative to manager + 0x110 + i * 0xE30).
//
// The reference writes three mirrored pairs: the horizontal value is stored in
// two places per record, so we do the same rather than guessing which copy the
// simulation reads.
// ---------------------------------------------------------------------------
enum class Tuning : std::uint8_t {
    SpreadHorizontal,
    SpreadVertical,
    VelocitySpreadHorizontal,
    VelocitySpreadVertical,
    BounceMin,
    BounceMax,
    SettleSpeed,
};

struct PourSlot {
    std::int32_t offset; // signed, relative to the record's spread block
    Tuning tuning;
    const char *label;
};

inline constexpr std::array<PourSlot, 9> kPourSlots{{
    {0x00, Tuning::SpreadHorizontal, "spread horizontal"},              // manager + 0x110
    {0x04, Tuning::SpreadVertical, "spread vertical"},                  // + 0x114
    {0x08, Tuning::SpreadHorizontal, "spread horizontal (mirror)"},     // + 0x118
    {0x10, Tuning::VelocitySpreadHorizontal, "velocity spread horizontal"}, // + 0x120
    {0x14, Tuning::VelocitySpreadVertical, "velocity spread vertical"},     // + 0x124
    {0x18, Tuning::VelocitySpreadHorizontal, "velocity spread horizontal (mirror)"},
    {-0x60, Tuning::BounceMin, "bounce min"},   // manager + 0xB0
    {-0x5C, Tuning::BounceMax, "bounce max"},   // manager + 0xB4
    {-0x3C, Tuning::SettleSpeed, "settle speed"}, // manager + 0xD4
}};

// Stock capacity the reference treats as "the game's own limit".
inline constexpr std::uint32_t kStockCapacity = 0x2000u;   // 8192
inline constexpr std::uint32_t kMaxCapacity = 0x00100000u; // 1048576
inline constexpr std::uint32_t kCapacityMask = 0x001FFFE0u;

// Formal capacity transform, measured at reference RVA 0x172D..0x174E:
//   c = max(0x2000, requested)
//   c = min(0x100000, c)
//   c = c & 0x1FFFE0            (32-aligned, upper bits cleared)
constexpr std::uint32_t clamp_capacity(std::uint32_t requested) noexcept {
    std::uint32_t value = requested < kStockCapacity ? kStockCapacity : requested;
    if (value > kMaxCapacity)
        value = kMaxCapacity;
    return value & kCapacityMask;
}

} // namespace aurora::tacklimit
