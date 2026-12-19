#include "jiggle_pattern.hpp"

#include <cctype>
#include <cstring>
#include <sstream>

namespace aurora::jiggle {
namespace {

int hex_digit(char character) {
    if (character >= '0' && character <= '9') return character - '0';
    if (character >= 'a' && character <= 'f') return character - 'a' + 10;
    if (character >= 'A' && character <= 'F') return character - 'A' + 10;
    return -1;
}

} // namespace

std::size_t Pattern::fixed_bytes() const {
    std::size_t total = 0;
    for (const std::uint8_t mask : masks) total += mask != 0 ? 1u : 0u;
    return total;
}

bool parse_pattern(const std::string &text, Pattern &pattern, std::string &error) {
    pattern = Pattern{};
    pattern.source = text;
    std::istringstream stream(text);
    std::string token;
    while (stream >> token) {
        if (token == "?" || token == "??") {
            pattern.bytes.push_back(0);
            pattern.masks.push_back(0);
            continue;
        }
        if (token.size() != 2) {
            error = "token '" + token + "' is not a byte";
            pattern = Pattern{};
            return false;
        }
        const int high = hex_digit(token[0]);
        const int low = hex_digit(token[1]);
        if (high < 0 || low < 0) {
            error = "token '" + token + "' is not hexadecimal";
            pattern = Pattern{};
            return false;
        }
        pattern.bytes.push_back(static_cast<std::uint8_t>((high << 4) | low));
        pattern.masks.push_back(1);
    }
    if (pattern.bytes.empty()) {
        error = "pattern is empty";
        return false;
    }
    if (pattern.fixed_bytes() == 0) {
        error = "pattern has no fixed byte";
        pattern = Pattern{};
        return false;
    }
    return true;
}

std::vector<std::size_t> find_pattern(const std::uint8_t *data, std::size_t size, const Pattern &pattern,
                                      std::size_t limit) {
    std::vector<std::size_t> matches;
    if (data == nullptr || size == 0 || !pattern.valid() || pattern.size() > size) return matches;

    // Anchor the search on the longest fixed run so a wildcard-heavy pattern
    // still costs one memmem-style scan instead of a byte-by-byte walk.
    std::size_t best_start = 0;
    std::size_t best_length = 0;
    std::size_t run_start = 0;
    std::size_t run_length = 0;
    for (std::size_t index = 0; index < pattern.size(); ++index) {
        if (pattern.masks[index] != 0) {
            if (run_length == 0) run_start = index;
            ++run_length;
            if (run_length > best_length) {
                best_length = run_length;
                best_start = run_start;
            }
        } else {
            run_length = 0;
        }
    }
    if (best_length == 0) return matches;

    const std::uint8_t *needle = pattern.bytes.data() + best_start;
    const std::size_t last_start = size - pattern.size();
    for (std::size_t offset = 0; offset <= last_start;) {
        const void *found = std::memchr(data + offset + best_start, needle[0], size - offset - best_start);
        if (found == nullptr) break;
        const std::size_t position =
            static_cast<std::size_t>(static_cast<const std::uint8_t *>(found) - data) - best_start;
        if (position > last_start) break;

        bool match = std::memcmp(data + position + best_start, needle, best_length) == 0;
        if (match) {
            for (std::size_t index = 0; index < pattern.size(); ++index) {
                if (pattern.masks[index] != 0 && data[position + index] != pattern.bytes[index]) {
                    match = false;
                    break;
                }
            }
        }
        if (match) {
            matches.push_back(position);
            if (limit != 0 && matches.size() >= limit) break;
        }
        offset = position + 1;
    }
    return matches;
}

} // namespace aurora::jiggle
