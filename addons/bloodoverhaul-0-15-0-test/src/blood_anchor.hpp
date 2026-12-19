// Aurora Forge — code-pattern anchor matcher (cleanroom implementation of SPEC §3.3).
//
// The reference resolves five game-image anchors from 19 hex signatures, each of which ends
// in a RIP-relative disp32 that points at the anchor. This header implements that contract as
// a standalone, testable unit:
//
//   * signatures are "48 8B 0D ?? ?? ?? ??" with '?' wildcards and a declared disp32 offset;
//   * a target is resolved as insn + disp_offset + 4 + disp32 (x64 RIP-relative);
//   * every signature in a group must agree on exactly one target, otherwise the group is
//     rejected ("patterns disagree") rather than silently picking the first hit;
//   * a target outside the supplied image range is rejected;
//   * nothing is ever written to the scanned buffer.
#pragma once

#include <array>
#include <cstdint>
#include <span>
#include <string>
#include <string_view>
#include <vector>

namespace aurora::blood {

constexpr int kAnchorGroupCount = 5;
const char* anchor_group_name(int group); // 0..4, or "unknown"

struct AnchorPattern {
  int group{0};
  std::uint32_t disp_offset{0}; // byte index of the disp32 operand inside `bytes`
  std::vector<std::uint8_t> bytes;
  std::vector<std::uint8_t> mask; // 0xFF = compare, 0x00 = wildcard
};

// One contiguous slice of the image buffer to scan (byte offsets into the buffer).
struct ImageRange {
  std::uint64_t offset{0};
  std::uint64_t size{0};
};

struct GroupResult {
  bool resolved{false};
  std::uint64_t address{0}; // absolute address of the anchor, valid only when resolved
  int hits{0};              // masked signature hits across all patterns of the group
  int distinct{0};          // distinct resolved targets (0, 1, or more)
  std::vector<std::uint64_t> observed; // every distinct target seen, in first-seen order
  std::string reason;
};

struct ScanResult {
  std::array<GroupResult, kAnchorGroupCount> groups{};
  int hits{0};
  bool all_resolved() const;
};

// Parse "4C 8B 2D ?? ?? ?? ??" into a pattern. `disp_offset` must leave room for 4 bytes.
bool compile_pattern(std::string_view text, int group, std::uint32_t disp_offset,
                     AnchorPattern* out, std::string* error);

// Scan `image` restricted to `ranges` (offsets are relative to the start of the image; the
// image is mapped at `image_base`). Returns one result per group, never throws.
ScanResult scan_anchors(const std::vector<AnchorPattern>& patterns, const std::uint8_t* image,
                        std::size_t image_size, std::uint64_t image_base,
                        const std::vector<ImageRange>& ranges);

} // namespace aurora::blood
