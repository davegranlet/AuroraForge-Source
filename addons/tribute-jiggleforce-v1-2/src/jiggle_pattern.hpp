// Aurora Forge — wildcard byte-pattern matching (our own implementation).
//
// A pattern is textual: hexadecimal bytes separated by spaces, with "??" as a
// single-byte wildcard, e.g. "8B 91 F8 00 00 00 49 8B F0". This is the shape
// used by every native plug-in in the reference set for locating game code.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace aurora::jiggle {

struct Pattern {
    std::vector<std::uint8_t> bytes;   // 0 marks a wildcard
    std::vector<std::uint8_t> masks;   // 1 = compare, 0 = wildcard
    std::string source;

    std::size_t size() const { return bytes.size(); }
    std::size_t fixed_bytes() const;
    bool valid() const { return !bytes.empty(); }
};

// Parses the textual form. Returns false and fills `error` on bad input.
bool parse_pattern(const std::string &text, Pattern &pattern, std::string &error);

// Returns every offset at which `pattern` matches `data`. `limit` stops the
// scan once that many matches were found (0 = unlimited).
std::vector<std::size_t> find_pattern(const std::uint8_t *data, std::size_t size, const Pattern &pattern,
                                      std::size_t limit = 0);

} // namespace aurora::jiggle
