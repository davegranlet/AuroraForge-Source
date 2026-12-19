#include "plugin_interface.hpp"
#include "logging.hpp"

#include <windows.h>
#include <cstddef>
#include <cstdint>
#include <cstring>

// Aurora Forge quality-of-life skip.
//
// Skips the boot intro movie while still reporting it as finished, using the
// completion path documented in
// umbrella-app/docs/not-tribute/EXTRACTED-TOOLS-RUNTIME-QOL-EVIDENCE.md.
//
// The plugin is fail-closed. It verifies three anchors before touching anything:
//
//   0x1A5EEA0  boot intro handler prologue
//   0x1A5EEDB  the branch that decides whether to mark the movie finished
//   0x1A5EF02  the completion write (mov dword [rbx+0x50], 0xAEBB86A0)
//
// If any anchor does not match the running image, nothing is patched and the
// reason is logged. A game update that moves the code therefore disables the
// plugin instead of corrupting it.

namespace {

secure_dcl::PluginContext g_context;

struct Anchor {
    std::size_t rva;
    const std::uint8_t *bytes;
    std::size_t length;
    const char *label;
};

// Verified against Steam 2026-10-28 (SHA-256 7f9c2461...f63fdd5).
const std::uint8_t kHandler[] = {
    0x48, 0x89, 0x5C, 0x24, 0x10, 0x57, 0x48, 0x83, 0xEC, 0x30, 0x48, 0x8B, 0x05, 0x8F, 0x21, 0xC2,
    0x02, 0x48, 0x33, 0xC4, 0x48, 0x89, 0x44, 0x24, 0x28, 0x48, 0x8B, 0xD9, 0x4C, 0x8D, 0x05, 0xDD};
const std::uint8_t kBranch[] = {
    0x84, 0xC0, 0x74, 0x2A, 0x48, 0x8B, 0x4C, 0x24, 0x20, 0x48, 0x85, 0xC9, 0x74, 0x19, 0x80, 0xB9,
    0x34, 0x01, 0x00, 0x00, 0x07, 0x48, 0x0F, 0x45, 0xCF, 0x48, 0x85, 0xC9};
const std::uint8_t kCompletion[] = {
    0xC7, 0x43, 0x50, 0xA0, 0x86, 0xBB, 0xAE, 0x48, 0x8B, 0x4C, 0x24, 0x28, 0x48, 0x33, 0xCC, 0xE8,
    0xDA, 0x65, 0xAD, 0x01, 0x48, 0x8B, 0x5C, 0x24, 0x48, 0x48, 0x83, 0xC4, 0x30, 0x5F, 0xC3};

constexpr Anchor kAnchors[] = {
    {0x1A5EEA0, kHandler, sizeof(kHandler), "boot intro handler"},
    {0x1A5EEDB, kBranch, sizeof(kBranch), "finished branch"},
    {0x1A5EF02, kCompletion, sizeof(kCompletion), "completion write"},
};

// 0x1A5EEDB: "test al, al" (84 C0) becomes "jmp +0x25" (EB 25), which lands on
// the completion write at 0x1A5EF02 and therefore marks the movie finished
// without playing it.
constexpr std::size_t kPatchRva = 0x1A5EEDB;
const std::uint8_t kOriginalBytes[] = {0x84, 0xC0};
const std::uint8_t kPatchedBytes[] = {0xEB, 0x25};

// Release-notes gate. The reference tool patches the same function prologue with
// "xor eax, eax; ret" for the news gate, so the gate reports "nothing to show".
// Verified against Steam 2026-10-28: the function at this RVA starts with exactly
// these bytes and is preceded by ret + nop padding.
const std::uint8_t kNewsGate[] = {
    0x40, 0x53, 0x48, 0x83, 0xEC, 0x20, 0x48, 0x89, 0xCB, 0xB1, 0x01, 0xE8,
    0x20, 0x0C, 0xEA, 0xF2};
constexpr std::size_t kNewsGateRva = 0xEA92550;
const std::uint8_t kNewsPatched[] = {0x31, 0xC0, 0xC3};

std::size_t module_size(HMODULE module) {
    const auto *base = reinterpret_cast<const std::uint8_t *>(module);
    const auto *dos = reinterpret_cast<const IMAGE_DOS_HEADER *>(base);
    if (!dos || dos->e_magic != IMAGE_DOS_SIGNATURE)
        return 0;
    const auto *nt = reinterpret_cast<const IMAGE_NT_HEADERS *>(base + dos->e_lfanew);
    if (!nt || nt->Signature != IMAGE_NT_SIGNATURE)
        return 0;
    return nt->OptionalHeader.SizeOfImage;
}

bool anchor_matches(const std::uint8_t *image, std::size_t image_size, const Anchor &anchor) {
    if (anchor.rva + anchor.length > image_size)
        return false;
    return std::memcmp(image + anchor.rva, anchor.bytes, anchor.length) == 0;
}

void apply_skip() {
    const auto *image = reinterpret_cast<const std::uint8_t *>(g_context.game_module);
    const std::size_t size = module_size(g_context.game_module);
    if (size == 0) {
        g_context.log("QoL Skip: could not read the game module headers; nothing patched");
        return;
    }

    for (const auto &anchor : kAnchors) {
        if (!anchor_matches(image, size, anchor)) {
            g_context.log(std::string("QoL Skip: anchor '") + anchor.label + "' does not match at RVA 0x" +
                          std::to_string(anchor.rva) + "; nothing patched (unsupported build)");
            return;
        }
    }

    void *target = const_cast<std::uint8_t *>(image) + kPatchRva;
    if (std::memcmp(target, kOriginalBytes, sizeof(kOriginalBytes)) != 0) {
        g_context.log("QoL Skip: patch site holds unexpected bytes; nothing patched");
        return;
    }

    DWORD previous = 0;
    if (!VirtualProtect(target, sizeof(kPatchedBytes), PAGE_EXECUTE_READWRITE, &previous)) {
        g_context.log("QoL Skip: VirtualProtect failed; nothing patched");
        return;
    }
    std::memcpy(target, kPatchedBytes, sizeof(kPatchedBytes));
    FlushInstructionCache(GetCurrentProcess(), target, sizeof(kPatchedBytes));
    DWORD ignored = 0;
    VirtualProtect(target, sizeof(kPatchedBytes), previous, &ignored);

    g_context.log("QoL Skip: enabled. Boot intro movie will be skipped and reported finished (RVA 0x1A5EEDB)");
}

// Patch a 3-byte prologue at an absolute RVA, guarded by a longer expected prefix.
void apply_three_byte_patch(std::size_t rva, const std::uint8_t *expected, std::size_t expected_length,
                            const std::uint8_t *replacement, const char *label) {
    const auto *image = reinterpret_cast<const std::uint8_t *>(g_context.game_module);
    const std::size_t size = module_size(g_context.game_module);
    if (size == 0 || rva + expected_length > size) {
        g_context.log(std::string("QoL Skip: ") + label + " is outside the game module; nothing patched");
        return;
    }
    if (std::memcmp(image + rva, expected, expected_length) != 0) {
        g_context.log(std::string("QoL Skip: ") + label + " anchor does not match at RVA 0x" + std::to_string(rva) +
                      "; nothing patched (unsupported build)");
        return;
    }
    void *target = const_cast<std::uint8_t *>(image) + rva;
    if (std::memcmp(target, replacement, 3) == 0) {
        g_context.log(std::string("QoL Skip: ") + label + " already patched");
        return;
    }
    DWORD previous = 0;
    if (!VirtualProtect(target, 3, PAGE_EXECUTE_READWRITE, &previous)) {
        g_context.log(std::string("QoL Skip: ") + label + " VirtualProtect failed; nothing patched");
        return;
    }
    std::memcpy(target, replacement, 3);
    FlushInstructionCache(GetCurrentProcess(), target, 3);
    DWORD ignored = 0;
    VirtualProtect(target, 3, previous, &ignored);
    g_context.log(std::string("QoL Skip: ") + label + " patched (RVA 0x" + std::to_string(rva) + ")");
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;
    g_context.log("QoL Skip: verifying anchors before patching");
    apply_skip();
    apply_three_byte_patch(kNewsGateRva, kNewsGate, sizeof(kNewsGate), kNewsPatched, "release-notes gate");
    return true;
}
