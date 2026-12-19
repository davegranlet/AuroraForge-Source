#pragma once

// Aurora Forge — alt attire class-id range, cleanroom implementation.
//
// The target program resolves one attire record at a time and encodes the
// result as a one-byte "attire class id": 0x14 (20) is the first alternate
// attire and the mapping function clamps the accepted index at 9, so stock
// builds can address ten alternate attires (class ids 0x14..0x1D).
//
// The clamp is an immediate byte inside two instructions of one function. This
// header describes those two sites as data so the guard can be unit tested
// against an artificial buffer without the game.
//
// Everything here is platform independent: no Windows headers, no globals.

#include <cstddef>
#include <cstdint>
#include <stdexcept>
#include <string_view>
#include <utility>
#include <vector>

namespace aurora::attire_limit {

// Alt attire class ids start at 0x14 and the class id is a single byte, so the
// largest index we can encode is 0xFF - 0x14 = 0xEB (235).
inline constexpr std::uint8_t kBaseClassId = 0x14;
inline constexpr std::uint8_t kStockLimit = 0x09;   // ten alt attires
inline constexpr std::uint8_t kDefaultLimit = 0x32; // 51 alt attires
inline constexpr std::uint8_t kMinimumLimit = 0x01;
inline constexpr std::uint8_t kMaximumLimit = 0xEB;

// One byte of a scan pattern: either a fixed value or a one-byte wildcard.
struct PatternByte {
    std::uint8_t value = 0;
    bool wildcard = false;
};

struct PatchSite {
    std::size_t pattern_offset; // index into the parsed pattern
    std::uint8_t expected;      // value shipped by the game
};

struct Anchor {
    const char *label;
    const char *pattern;            // space separated hex bytes, '?' as wildcard
    PatchSite site;
};

struct SiteResult {
    const char *label = "";
    bool found = false;
    std::size_t match_offset = 0;  // offset of the pattern inside the image
    std::size_t patch_offset = 0;  // offset of the byte we would rewrite
    std::uint8_t observed = 0;     // byte currently at patch_offset
};

enum class Status {
    applied,            // plan is valid, writes pending
    already_applied,    // every site already holds the requested limit
    anchor_missing,     // a pattern did not match this build
    anchor_ambiguous,   // a pattern matched more than once
    unexpected_bytes,   // the byte is neither stock nor requested value
    limit_out_of_range, // requested limit outside [kMinimumLimit, kMaximumLimit]
};

struct Plan {
    Status status = Status::unexpected_bytes;
    std::vector<SiteResult> sites;
    std::vector<std::pair<std::size_t, std::uint8_t>> writes; // offset -> new byte

    bool ok() const { return status == Status::applied; }
};

const char *status_name(Status status) noexcept;

// Parse "41 8D ?? ? E8" into fixed bytes and wildcards.
// Throws std::invalid_argument on a malformed token or an empty pattern.
std::vector<PatternByte> parse_pattern(std::string_view text);

// All offsets at which `pattern` matches inside the buffer, in ascending order.
// A pattern that is entirely wildcards is refused (returns no matches).
std::vector<std::size_t> find_matches(const std::uint8_t *image, std::size_t size,
                                      const std::vector<PatternByte> &pattern);

// The two sites that encode the alt attire class-id bound. Returned by
// reference so callers cannot mutate the table.
const std::vector<Anchor> &default_anchors();

// Locate every anchor and decide what to write. Nothing is modified.
Plan plan_patches(const std::uint8_t *image, std::size_t size,
                  std::uint8_t limit = kDefaultLimit);

// plan_patches() followed by the actual byte writes. Used by tests and by any
// caller that already has a writable image. Returns the plan that was executed;
// the image is only modified when plan.status == Status::applied.
Plan apply_patches(std::uint8_t *image, std::size_t size,
                   std::uint8_t limit = kDefaultLimit);

// Format a one-line, human readable summary of a plan. Intended for logs.
std::string describe(const Plan &plan);

} // namespace aurora::attire_limit
