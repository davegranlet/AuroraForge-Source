// Aurora Forge — offline hook-site pre-screen.
//
// Reversing the reference framework showed three installation techniques
// (inline detour, IAT patch, vtable swap). Before Aurora ever installs any of
// them, a candidate site must pass a deterministic, offline check. This module
// is that check: given a snapshot of the image, the candidate site and the
// number of bytes that would be overwritten, it decodes the stolen window and
// reports the first reason the site is unsafe.
//
// It is deliberately fail-closed and deliberately not a full disassembler: an
// opcode outside the supported prologue subset is reported as unknown rather
// than guessed at.
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::cakehook {

struct SectionRange {
    std::uint64_t va = 0;
    std::uint64_t virtual_size = 0;
    bool executable = false;
};

struct FunctionRange {
    std::uint64_t begin = 0;
    std::uint64_t end = 0;
};

enum class Hazard : std::uint8_t {
    None = 0,
    SiteOutOfImage,
    NotExecutable,
    WindowOutOfRange,
    CrossesFunctionEnd,
    TruncatedInstruction,
    UnknownInstruction,
    RelativeBranchInsideWindow,   // a relocated jump would point at the wrong place
    RipRelativeOperand,           // usable, but the stolen bytes need a fixup
};

const char *describe(Hazard hazard);

struct StolenInstruction {
    std::size_t offset = 0;      // from the site
    std::size_t length = 0;
    bool relative_branch = false;
    bool rip_relative = false;
    std::string mnemonic;        // short label, for the report only
};

struct HookSiteReport {
    Hazard hazard = Hazard::None;
    std::size_t stolen = 0;                 // bytes that would be overwritten
    std::uint64_t site = 0;
    std::vector<StolenInstruction> instructions;

    bool safe() const { return hazard == Hazard::None || hazard == Hazard::RipRelativeOperand; }
};

// `image` is a snapshot indexed by virtual address: image[0] is `image_base`.
HookSiteReport pre_screen(const std::uint8_t *image, std::size_t image_size, std::uint64_t image_base,
                          std::uint64_t site, std::size_t steal_length,
                          const std::vector<SectionRange> &sections,
                          const std::vector<FunctionRange> &functions);

std::string hook_site_text(const HookSiteReport &report);
std::string hook_site_json(const HookSiteReport &report);

} // namespace aurora::cakehook
