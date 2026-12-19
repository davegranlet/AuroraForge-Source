// Independent check that the production anchor table matches the installed game
// build. Read-only: the file is opened for reading and never written.
//
// The anchors and the observed byte are asserted against the values recorded in
// SPEC.md for WWE2K26_x64.exe
// SHA-256 7F9C2461BDB4A662D8A25012BAEAEC73CE0C7F0429C6B77395BBE9232F63FDD5.
//
//   clang++ -std=c++17 -O2 -I src tests/probe_installed_exe.cpp src/attire_limit.cpp
//
// Exit code 0 = anchors confirmed or game not installed (skipped), 1 = mismatch.

#include "attire_limit.hpp"

#include <cstdint>
#include <cstdio>
#include <fstream>
#include <vector>

namespace {

constexpr const char *kExe = "C:\\SteamLibrary\\steamapps\\common\\WWE 2K26\\WWE2K26_x64.exe";
constexpr std::size_t kChunk = 8u << 20;
constexpr std::size_t kOverlap = 64;

// File offsets of the two anchor matches in that build (raw file coordinates).
constexpr std::size_t kExpectedMatches[2] = {0x18F6F5Bu, 0x18F6BCDu};
constexpr std::size_t kExpectedPatchBytes[2] = {0x18F6F65u, 0x18F6BD9u};

int failures = 0;

void check(bool condition, const char *what) {
    if (!condition) {
        ++failures;
        std::printf("  FAIL %s\n", what);
    }
}

} // namespace

int main() {
    std::ifstream file(kExe, std::ios::binary);
    if (!file) {
        std::printf("SKIP: %s not readable on this machine\n", kExe);
        return 0;
    }
    file.seekg(0, std::ios::end);
    const auto size = static_cast<std::size_t>(file.tellg());
    file.seekg(0, std::ios::beg);
    std::printf("scanning %zu bytes: %s\n", size, kExe);

    const auto &anchors = aurora::attire_limit::default_anchors();
    std::vector<std::vector<std::size_t>> hits(anchors.size());

    std::vector<std::vector<aurora::attire_limit::PatternByte>> parsed;
    for (const auto &anchor : anchors) {
        parsed.push_back(aurora::attire_limit::parse_pattern(anchor.pattern));
    }

    std::vector<std::uint8_t> buffer(kChunk + kOverlap);
    std::size_t base = 0;
    while (base < size) {
        std::size_t want = size - base;
        if (want > buffer.size()) want = buffer.size();

        // Seek per window: a single sequential read across a 1 GB file hit a
        // short final read on the reference machine. Seeking makes each window
        // independent and reproducible.
        file.clear();
        file.seekg(static_cast<std::streamoff>(base), std::ios::beg);
        file.read(reinterpret_cast<char *>(buffer.data()), static_cast<std::streamsize>(want));
        const auto got = static_cast<std::size_t>(file.gcount());
        if (got < 30) {
            std::printf("  FAIL short read at 0x%zX (wanted %zu, got %zu)\n", base, want, got);
            return 1;
        }
        for (std::size_t a = 0; a < anchors.size(); ++a) {
            for (const auto offset :
                 aurora::attire_limit::find_matches(buffer.data(), got, parsed[a])) {
                const std::size_t absolute = base + offset;
                if (hits[a].empty() || hits[a].back() != absolute) hits[a].push_back(absolute);
            }
        }
        if (base + got >= size) break;
        base += kChunk;
    }

    for (std::size_t a = 0; a < anchors.size(); ++a) {
        std::printf("anchor '%s': %zu hit(s)", anchors[a].label, hits[a].size());
        for (const auto hit : hits[a]) std::printf(" 0x%zX", hit);
        std::printf("\n");
        check(hits[a].size() == 1, "anchor must be unique in this build");
        if (hits[a].size() != 1) continue;

        check(hits[a][0] == kExpectedMatches[a], "anchor offset differs from the recorded build");
        const std::size_t patch = hits[a][0] + anchors[a].site.pattern_offset;
        check(patch == kExpectedPatchBytes[a], "patch offset differs from the recorded build");

        file.clear();
        file.seekg(static_cast<std::streamoff>(patch), std::ios::beg);
        std::uint8_t value = 0;
        file.read(reinterpret_cast<char *>(&value), 1);
        std::printf("  patch byte at 0x%zX = 0x%02X (stock 0x%02X)\n", patch, value,
                    anchors[a].site.expected);
        check(value == anchors[a].site.expected, "stock byte differs from the recorded build");
    }

    std::printf("%s\n", failures == 0 ? "PASS: production anchors match this build"
                                      : "FAIL: anchors do not match this build");
    return failures == 0 ? 0 : 1;
}
