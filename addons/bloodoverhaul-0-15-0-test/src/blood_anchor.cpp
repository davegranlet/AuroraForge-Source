// Aurora Forge — code-pattern anchor matcher (cleanroom implementation of SPEC §3.3).
#include "blood_anchor.hpp"

#include <algorithm>
#include <cstdio>

namespace aurora::blood {
namespace {

const char* const kGroupNames[kAnchorGroupCount] = {
    "EnvBlood manager", "EnvBlood vtable", "decal table", "decal count", "game data",
};

int hex_digit(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

std::uint32_t read_disp32(const std::uint8_t* p) {
  return static_cast<std::uint32_t>(p[0]) | (static_cast<std::uint32_t>(p[1]) << 8) |
         (static_cast<std::uint32_t>(p[2]) << 16) | (static_cast<std::uint32_t>(p[3]) << 24);
}

bool matches_at(const AnchorPattern& pattern, const std::uint8_t* at) {
  for (std::size_t i = 0; i < pattern.bytes.size(); ++i) {
    if (pattern.mask[i] != 0 && at[i] != pattern.bytes[i]) return false;
  }
  return true;
}

void add_target(GroupResult& result, std::uint64_t target, std::uint64_t image_base,
                std::uint64_t image_size) {
  ++result.hits;
  const bool in_image = target >= image_base && target - image_base < image_size;
  if (!in_image) {
    if (result.distinct == 0) result.distinct = 2; // keep "rejected", never "resolved"
    result.reason = "resolved target outside the module image";
    if (std::find(result.observed.begin(), result.observed.end(), target) == result.observed.end())
      result.observed.push_back(target);
    return;
  }
  if (result.distinct == 0) {
    result.address = target;
    result.distinct = 1;
    result.observed.push_back(target);
    return;
  }
  if (target != result.address) {
    result.distinct = 2;
    result.reason = "patterns disagree";
    if (std::find(result.observed.begin(), result.observed.end(), target) == result.observed.end())
      result.observed.push_back(target);
  }
}

} // namespace

const char* anchor_group_name(int group) {
  if (group < 0 || group >= kAnchorGroupCount) return "unknown";
  return kGroupNames[group];
}

bool ScanResult::all_resolved() const {
  for (const GroupResult& g : groups) {
    if (!g.resolved) return false;
  }
  return true;
}

bool compile_pattern(std::string_view text, int group, std::uint32_t disp_offset,
                     AnchorPattern* out, std::string* error) {
  AnchorPattern pattern;
  pattern.group = group;
  pattern.disp_offset = disp_offset;

  std::size_t i = 0;
  while (i < text.size()) {
    const char c = text[i];
    if (c == ' ' || c == '\t' || c == ',') {
      ++i;
      continue;
    }
    if (i + 1 >= text.size()) {
      if (error) *error = "odd hex digit at end of pattern";
      return false;
    }
    const char hi_c = text[i];
    const char lo_c = text[i + 1];
    i += 2;
    if (hi_c == '?' && lo_c == '?') {
      pattern.bytes.push_back(0);
      pattern.mask.push_back(0);
      continue;
    }
    const int hi = hex_digit(hi_c);
    const int lo = hex_digit(lo_c);
    if (hi < 0 || lo < 0) {
      if (error) *error = "invalid hex digit in pattern";
      return false;
    }
    pattern.bytes.push_back(static_cast<std::uint8_t>((hi << 4) | lo));
    pattern.mask.push_back(0xFF);
  }

  if (pattern.bytes.empty()) {
    if (error) *error = "empty pattern";
    return false;
  }
  if (pattern.bytes.size() < static_cast<std::size_t>(disp_offset) + 4) {
    if (error) *error = "pattern is shorter than the declared disp32 operand";
    return false;
  }
  for (std::uint32_t k = 0; k < 4; ++k) {
    if (pattern.mask[disp_offset + k] != 0) {
      if (error) *error = "disp32 operand must be a wildcard in the signature text";
      return false;
    }
  }
  *out = std::move(pattern);
  return true;
}

ScanResult scan_anchors(const std::vector<AnchorPattern>& patterns, const std::uint8_t* image,
                        std::size_t image_size, std::uint64_t image_base,
                        const std::vector<ImageRange>& ranges) {
  ScanResult result;
  for (GroupResult& group : result.groups) {
    group = GroupResult{};
    group.reason = "no signature matched";
  }
  if (image == nullptr || image_size == 0) {
    for (GroupResult& group : result.groups) group.reason = "empty image";
    return result;
  }

  for (const ImageRange& range : ranges) {
    const std::uint64_t begin = std::min<std::uint64_t>(range.offset, image_size);
    const std::uint64_t end =
        std::min<std::uint64_t>(range.offset + range.size, image_size); // clamp, never OOB
    for (const AnchorPattern& pattern : patterns) {
      if (pattern.group < 0 || pattern.group >= kAnchorGroupCount) continue;
      const std::size_t length = pattern.bytes.size();
      if (end < begin + length) continue;
      const std::uint64_t last = end - length;
      for (std::uint64_t at = begin; at <= last; ++at) {
        const std::uint8_t* base = image + at;
        if (!matches_at(pattern, base)) continue;
        const std::uint32_t disp = read_disp32(base + pattern.disp_offset);
        const std::uint64_t insn = image_base + at;
        const std::uint64_t next = insn + pattern.disp_offset + 4;
        const std::int64_t signed_disp = static_cast<std::int32_t>(disp);
        const std::uint64_t target = static_cast<std::uint64_t>(
            static_cast<std::int64_t>(next) + signed_disp);
        add_target(result.groups[static_cast<std::size_t>(pattern.group)], target, image_base,
                   image_size);
        ++result.hits;
      }
    }
  }

  for (GroupResult& group : result.groups) {
    if (group.distinct == 1) {
      group.resolved = true;
      group.reason = "ok";
    } else if (group.distinct == 0) {
      group.resolved = false;
      if (group.hits == 0) group.reason = "no signature matched";
    } else {
      group.resolved = false;
      group.address = 0;
      if (group.reason.empty()) group.reason = "patterns disagree";
    }
  }
  return result;
}

} // namespace aurora::blood
