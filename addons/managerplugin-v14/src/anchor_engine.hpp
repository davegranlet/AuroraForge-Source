// Aurora Forge — addon anchor engine.
//
// Pure buffer code: no Windows headers, no global state. The live loader plugin
// wraps the game module in an Image and commits the resulting Write list; the
// offline tests wrap an artificial buffer and assert the exact bytes.
//
// Cleanroom note: this file is our own design. It exists because the reference
// plugins each re-implemented signature scanning, unique-pointer resolution and
// vtable patching privately; we implement the same *capability* once.

#pragma once

#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace aurora::anchors {

// ---------------------------------------------------------------------------
// AOB pattern: hex byte pairs and "??" wildcards, separated by spaces.
// ---------------------------------------------------------------------------
struct Pattern {
    static constexpr std::size_t kMaxBytes = 96;

    std::uint8_t bytes[kMaxBytes]{};
    std::uint8_t fixed[kMaxBytes]{}; // 1 = compare this byte
    std::size_t length = 0;
    const char* name = "";

    bool matches(const std::uint8_t* at) const {
        for (std::size_t i = 0; i < length; ++i) {
            if (fixed[i] && at[i] != bytes[i]) return false;
        }
        return true;
    }
};

inline int hex_nibble(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

inline bool parse_pattern(const char* text, Pattern& out) {
    out.length = 0;
    if (text == nullptr) return false;
    const char* p = text;
    while (*p != '\0') {
        while (*p == ' ') ++p;
        if (*p == '\0') break;
        if (out.length >= Pattern::kMaxBytes) return false;
        if (p[0] == '?' && p[1] == '?') {
            out.bytes[out.length] = 0;
            out.fixed[out.length] = 0;
            p += 2;
        } else {
            const int hi = hex_nibble(p[0]);
            const int lo = hex_nibble(p[1]);
            if (hi < 0 || lo < 0) return false;
            out.bytes[out.length] = static_cast<std::uint8_t>((hi << 4) | lo);
            out.fixed[out.length] = 1;
            p += 2;
        }
        ++out.length;
        // One separator is required between tokens (except at the end).
        if (*p != '\0' && *p != ' ') return false;
    }
    return out.length > 0;
}

// ---------------------------------------------------------------------------
// Image view: either the whole buffer, or an explicit list of scan ranges
// (executable sections for live use). Ranges are [base, base+size).
// ---------------------------------------------------------------------------
struct Range {
    std::uint8_t* base = nullptr;
    std::size_t size = 0;
};

struct Image {
    std::uint8_t* data = nullptr;
    std::size_t size = 0;
    const Range* ranges = nullptr;
    std::size_t range_count = 0;
};

inline bool image_contains(const Image& img, const void* ptr, std::size_t n) {
    const auto* p = static_cast<const std::uint8_t*>(ptr);
    const auto* lo = img.data;
    const auto* hi = img.data + img.size;
    return p >= lo && p <= hi && n <= static_cast<std::size_t>(hi - p);
}

struct Match {
    std::uint8_t* address = nullptr;
    std::size_t count = 0; // capped at 2; 0 = absent, 1 = unique, 2 = ambiguous
};

// Scans for a unique occurrence. Anything other than exactly one match yields
// address == nullptr and a count that tells absent (0) from ambiguous (>=2).
inline Match find_unique(const Image& img, const Pattern& pattern) {
    Match result{};
    if (img.data == nullptr || pattern.length == 0 || pattern.length > img.size) return result;

    auto scan = [&](std::uint8_t* base, std::size_t size) {
        if (base == nullptr || size < pattern.length) return;
        const std::size_t last = size - pattern.length;
        for (std::size_t i = 0; i <= last; ++i) {
            if (!pattern.matches(base + i)) continue;
            if (result.count == 0) result.address = base + i;
            ++result.count;
            if (result.count > 1) return;
        }
    };

    if (img.ranges != nullptr && img.range_count != 0) {
        for (std::size_t r = 0; r < img.range_count && result.count < 2; ++r) {
            scan(img.ranges[r].base, img.ranges[r].size);
        }
    } else {
        scan(img.data, img.size);
    }
    if (result.count != 1) result.address = nullptr;
    return result;
}

struct PointerHit {
    std::uint8_t* slot = nullptr;
    std::size_t count = 0; // capped at 2
};

// Finds the 8-byte-aligned qword that equals `target`. Used to locate the vtable
// slot that refers to a function we matched by signature.
inline PointerHit find_unique_pointer(const Image& img, const std::uint8_t* target) {
    PointerHit hit{};
    if (img.data == nullptr || target == nullptr) return hit;

    const std::uint64_t needle = static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(target));

    auto scan = [&](std::uint8_t* base, std::size_t size) {
        if (base == nullptr || size < sizeof(std::uint64_t)) return;
        const std::uintptr_t raw = reinterpret_cast<std::uintptr_t>(base);
        const std::uintptr_t aligned = (raw + 7u) & ~static_cast<std::uintptr_t>(7u);
        if (aligned - raw >= size) return;
        base += (aligned - raw);
        size -= static_cast<std::size_t>(aligned - raw);
        const std::size_t slots = size / sizeof(std::uint64_t);
        for (std::size_t i = 0; i < slots; ++i) {
            std::uint64_t value = 0;
            std::memcpy(&value, base + i * sizeof(std::uint64_t), sizeof(value));
            if (value != needle) continue;
            if (hit.count == 0) hit.slot = base + i * sizeof(std::uint64_t);
            ++hit.count;
            if (hit.count > 1) return;
        }
    };

    if (img.ranges != nullptr && img.range_count != 0) {
        for (std::size_t r = 0; r < img.range_count && hit.count < 2; ++r) {
            scan(img.ranges[r].base, img.ranges[r].size);
        }
    } else {
        scan(img.data, img.size);
    }
    if (hit.count != 1) hit.slot = nullptr;
    return hit;
}

// ---------------------------------------------------------------------------
// Patch plan: an ordered list of byte writes plus a log. Fail-closed: any error
// discards every write, so a partially-resolved build never gets half-patched.
// ---------------------------------------------------------------------------
struct Write {
    std::uint8_t* address = nullptr;
    std::uint8_t bytes[32]{};
    std::uint8_t before[32]{};
    std::size_t size = 0;
    const char* what = "";
};

struct Plan {
    std::vector<Write> writes;
    std::vector<std::string> log;
    bool ok = true;

    void note(const std::string& text) { log.push_back(text); }

    void fail(const std::string& text) {
        ok = false;
        log.push_back("FAILED: " + text);
        writes.clear();
    }

    // Records a write of size <= 32 with its pre-patch bytes for rollback.
    bool write(std::uint8_t* address, const void* bytes_in, std::size_t size_in, const char* what) {
        if (!ok) return false;
        if (address == nullptr || bytes_in == nullptr || size_in == 0 || size_in > sizeof(Write::bytes)) {
            fail(std::string(what) + ": invalid write request");
            return false;
        }
        Write w{};
        w.address = address;
        w.size = size_in;
        w.what = what;
        std::memcpy(w.bytes, bytes_in, size_in);
        std::memcpy(w.before, address, size_in); // caller guarantees readability
        writes.push_back(w);
        return true;
    }
};

inline std::string hex_value(std::uint64_t value) {
    char buffer[32];
    std::snprintf(buffer, sizeof(buffer), "0x%llX", static_cast<unsigned long long>(value));
    return std::string(buffer);
}

inline std::string hex_address(const void* p) {
    return hex_value(static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(p)));
}

inline std::string describe_match(const char* name, const Match& m) {
    if (m.count == 0) return std::string(name) + ": not found";
    if (m.count > 1) return std::string(name) + ": ambiguous (2+ matches)";
    return std::string(name) + ": found at " + hex_address(m.address);
}

// ---------------------------------------------------------------------------
// Little-endian helpers used by the patch tables.
// ---------------------------------------------------------------------------
inline std::int32_t read_i32(const std::uint8_t* p) {
    std::int32_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return v;
}

inline std::uint64_t read_u64(const std::uint8_t* p) {
    std::uint64_t v = 0;
    std::memcpy(&v, p, sizeof(v));
    return v;
}

inline void put_u64(std::uint8_t* dst, const void* pointer) {
    const std::uint64_t value = static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(pointer));
    std::memcpy(dst, &value, sizeof(value));
}

} // namespace aurora::anchors
