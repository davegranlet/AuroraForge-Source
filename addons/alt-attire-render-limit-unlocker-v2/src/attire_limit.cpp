#include "attire_limit.hpp"

#include <cstring>
#include <iterator>
#include <sstream>

namespace aurora::attire_limit {
namespace {

constexpr std::size_t kAnchorCount = 2;

// Site 1 (P1): the render path. `cmp al, 9` decides whether the caller's class
// id maps to a real alternate attire (0x14..0x1D) or falls back to the default
// record. Raising 9 to the requested limit widens that window from ten class
// ids to (limit + 1).
//
// Site 2 (P2): the mapping path. `cmp ax, 9` decides whether an index read from
// the attire record becomes class id = index + 0x14, or class id 0x14 when the
// index is out of range. Both comparisons must agree or the two paths disagree
// about the same record.
//
// The compared immediate itself is a wildcard in the pattern: that keeps the
// anchor usable to recognise an already-patched image, and it lets the runtime
// distinguish "stock", "already at our limit" and "some other value" instead of
// silently reporting a missing anchor.
const Anchor kAnchors[kAnchorCount] = {
    {"attire class-id render bound",
     "41 8D 44 24 EC 41 0F B6 CC 3C ? 41 0F 47 C8 0F B6 D1 83 EA 14 44 0F B7 "
     "C6 48 8D 4D ? E8",
     {10, kStockLimit}},
    {"attire index to class-id bound",
     "E8 ? ? ? ? 44 0F B7 E0 66 83 F8 ? 77 ? 41 80 C4 14", {12, kStockLimit}},
};

std::uint8_t hex_value(std::string_view token) {
    auto nibble = [](char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    if (token.size() != 2) throw std::invalid_argument("pattern token is not a byte");
    const int hi = nibble(token[0]);
    const int lo = nibble(token[1]);
    if (hi < 0 || lo < 0) throw std::invalid_argument("pattern token is not hex");
    return static_cast<std::uint8_t>((hi << 4) | lo);
}

bool fixed_equal(const std::uint8_t *where, const std::vector<PatternByte> &pattern,
                 std::size_t first_fixed) {
    for (std::size_t i = first_fixed; i < pattern.size(); ++i) {
        if (!pattern[i].wildcard && where[i] != pattern[i].value) return false;
    }
    return true;
}

} // namespace

std::vector<std::size_t> find_matches(const std::uint8_t *image, std::size_t size,
                                     const std::vector<PatternByte> &pattern) {
    std::vector<std::size_t> hits;
    if (image == nullptr || pattern.empty() || size < pattern.size()) return hits;

    // Skip on the first fixed byte; a leading wildcard run would otherwise make
    // every offset a candidate.
    std::size_t probe = 0;
    while (probe < pattern.size() && pattern[probe].wildcard) ++probe;
    if (probe == pattern.size()) return hits; // all wildcards: refuse to scan

    const std::size_t last_start = size - pattern.size();
    const std::uint8_t needle = pattern[probe].value;

    // A candidate start at `next` puts the first fixed byte at `next + probe`.
    // Walking candidate starts (not raw byte offsets) keeps the skip exact.
    for (std::size_t next = 0; next <= last_start;) {
        const std::uint8_t *hay = image + next + probe;
        const std::size_t hay_length = (last_start - next) + 1;
        const void *found = std::memchr(hay, needle, hay_length);
        if (!found) break;
        const std::size_t start =
            static_cast<std::size_t>(static_cast<const std::uint8_t *>(found) - image) - probe;
        if (fixed_equal(image + start, pattern, probe)) hits.push_back(start);
        next = start + 1;
    }
    return hits;
}

const char *status_name(Status status) noexcept {
    switch (status) {
    case Status::applied: return "applied";
    case Status::already_applied: return "already-applied";
    case Status::anchor_missing: return "anchor-missing";
    case Status::anchor_ambiguous: return "anchor-ambiguous";
    case Status::unexpected_bytes: return "unexpected-bytes";
    case Status::limit_out_of_range: return "limit-out-of-range";
    }
    return "unknown";
}

std::vector<PatternByte> parse_pattern(std::string_view text) {
    std::vector<PatternByte> out;
    std::size_t i = 0;
    while (i < text.size()) {
        while (i < text.size() && (text[i] == ' ' || text[i] == '\t' || text[i] == '\n')) ++i;
        if (i >= text.size()) break;
        std::size_t start = i;
        while (i < text.size() && text[i] != ' ' && text[i] != '\t' && text[i] != '\n') ++i;
        const std::string_view token = text.substr(start, i - start);
        if (token == "?" || token == "??") {
            out.push_back(PatternByte{0, true});
        } else {
            out.push_back(PatternByte{hex_value(token), false});
        }
    }
    if (out.empty()) throw std::invalid_argument("pattern is empty");
    return out;
}

const std::vector<Anchor> &default_anchors() {
    static const std::vector<Anchor> anchors(std::begin(kAnchors), std::end(kAnchors));
    return anchors;
}

Plan plan_patches(const std::uint8_t *image, std::size_t size, std::uint8_t limit) {
    Plan plan;
    plan.sites.reserve(kAnchorCount);

    if (limit < kMinimumLimit || limit > kMaximumLimit) {
        plan.status = Status::limit_out_of_range;
        return plan;
    }
    if (image == nullptr || size == 0) {
        plan.status = Status::anchor_missing;
        return plan;
    }

    std::vector<std::vector<std::size_t>> matches;
    matches.reserve(kAnchorCount);

    for (const auto &anchor : default_anchors()) {
        SiteResult site;
        site.label = anchor.label;
        plan.sites.push_back(site);
        const auto pattern = parse_pattern(anchor.pattern);
        matches.push_back(find_matches(image, size, pattern));
    }

    for (std::size_t a = 0; a < matches.size(); ++a) {
        if (matches[a].empty()) {
            plan.status = Status::anchor_missing;
            return plan;
        }
        if (matches[a].size() > 1) {
            plan.status = Status::anchor_ambiguous;
            return plan;
        }
    }

    std::size_t already = 0;
    for (std::size_t a = 0; a < matches.size(); ++a) {
        const Anchor &anchor = default_anchors()[a];
        const std::size_t match = matches[a].front();
        const std::size_t patch = match + anchor.site.pattern_offset;
        const std::uint8_t observed = image[patch];

        SiteResult &site = plan.sites[a];
        site.found = true;
        site.match_offset = match;
        site.patch_offset = patch;
        site.observed = observed;

        if (observed == limit) {
            ++already;
            continue;
        }
        if (observed != anchor.site.expected) {
            plan.status = Status::unexpected_bytes;
            plan.writes.clear();
            return plan;
        }
        plan.writes.emplace_back(patch, limit);
    }

    if (already == matches.size()) {
        plan.status = Status::already_applied;
        plan.writes.clear();
        return plan;
    }

    plan.status = plan.writes.empty() ? Status::already_applied : Status::applied;
    return plan;
}

Plan apply_patches(std::uint8_t *image, std::size_t size, std::uint8_t limit) {
    Plan plan = plan_patches(image, size, limit);
    if (plan.status != Status::applied) return plan;
    for (const auto &write : plan.writes) {
        image[write.first] = write.second;
    }
    return plan;
}

std::string describe(const Plan &plan) {
    std::ostringstream out;
    out << status_name(plan.status);
    for (const auto &site : plan.sites) {
        out << " | " << site.label << ": ";
        if (!site.found) {
            out << "not found";
            continue;
        }
        out << "match 0x" << std::hex << site.match_offset << " patch 0x" << site.patch_offset
            << " value 0x" << static_cast<unsigned>(site.observed) << std::dec;
    }
    return out.str();
}

} // namespace aurora::attire_limit
