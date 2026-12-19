// Aurora Forge — offline replay tool for the "infinite finishers" model.
//
//   resolve <snapshot> <base> <seed-rva> <offset>...   follow the pointer chain
//   decide  <snapshot> <address> [target]              judge one value
//   lock    <snapshot> <base> <seed-rva> <offset>... [--target N]
//                                                       full plan: chain + value + rollback
//
// A snapshot is a text file, one record per line:
//   u64 0x1404998360 0x1404a0000
//   f32 0x1404a0000 3.0
//   raw 0x1404a0000 0000c03f
// Lines starting with '#' and blank lines are ignored. Nothing is ever written
// to a live process by this tool.
#include "finisher_model.hpp"

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

namespace {

using aurora::finisher::SnapshotReader;

bool parse_u64(const std::string &text, std::uint64_t &value) {
    if (text.empty()) return false;
    char *end = nullptr;
    const unsigned long long parsed = std::strtoull(text.c_str(), &end, 0);
    if (end == text.c_str() || *end != '\0') return false;
    value = parsed;
    return true;
}

bool parse_f32(const std::string &text, float &value) {
    if (text.empty()) return false;
    char *end = nullptr;
    const double parsed = std::strtod(text.c_str(), &end);
    if (end == text.c_str() || *end != '\0') return false;
    value = static_cast<float>(parsed);
    return true;
}

int load_snapshot(const std::string &path, SnapshotReader &reader) {
    std::ifstream stream(path);
    if (!stream) {
        std::fprintf(stderr, "finisher-tool: cannot read %s\n", path.c_str());
        return 1;
    }
    std::string line;
    std::size_t line_number = 0;
    while (std::getline(stream, line)) {
        ++line_number;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        std::istringstream parts(line);
        std::string kind, address_text, value_text;
        if (!(parts >> kind) || kind[0] == '#') continue;
        if (!(parts >> address_text) || !(parts >> value_text)) {
            std::fprintf(stderr, "snapshot line %zu: expected '<kind> <address> <value>'\n", line_number);
            return 1;
        }
        std::uint64_t address = 0;
        if (!parse_u64(address_text, address)) {
            std::fprintf(stderr, "snapshot line %zu: bad address\n", line_number);
            return 1;
        }
        if (kind == "u64") {
            std::uint64_t value = 0;
            if (!parse_u64(value_text, value)) {
                std::fprintf(stderr, "snapshot line %zu: bad u64\n", line_number);
                return 1;
            }
            reader.put_u64(address, value);
        } else if (kind == "f32") {
            float value = 0.0f;
            if (!parse_f32(value_text, value)) {
                std::fprintf(stderr, "snapshot line %zu: bad f32\n", line_number);
                return 1;
            }
            reader.put_f32(address, value);
        } else if (kind == "raw") {
            std::vector<std::uint8_t> bytes;
            for (std::size_t index = 0; index + 1 < value_text.size(); index += 2) {
                const std::string pair = value_text.substr(index, 2);
                char *end = nullptr;
                const long byte = std::strtol(pair.c_str(), &end, 16);
                if (end != pair.c_str() + 2) {
                    std::fprintf(stderr, "snapshot line %zu: bad hex byte\n", line_number);
                    return 1;
                }
                bytes.push_back(static_cast<std::uint8_t>(byte));
            }
            reader.put(address, bytes);
        } else {
            std::fprintf(stderr, "snapshot line %zu: unknown kind '%s'\n", line_number, kind.c_str());
            return 1;
        }
    }
    return 0;
}

void print_chain(const aurora::finisher::ChainResult &chain) {
    char buffer[256];
    for (const auto &hop : chain.hops) {
        std::snprintf(buffer, sizeof(buffer), "  hop %zu: [0x%llx] = 0x%llx + 0x%x -> 0x%llx\n", hop.index,
                      static_cast<unsigned long long>(hop.address), static_cast<unsigned long long>(hop.value),
                      hop.offset, static_cast<unsigned long long>(hop.result));
        std::fputs(buffer, stdout);
    }
    std::snprintf(buffer, sizeof(buffer), "  chain: %s", aurora::finisher::describe(chain.status));
    std::fputs(buffer, stdout);
    if (chain.ok()) {
        std::snprintf(buffer, sizeof(buffer), ", target = 0x%llx\n", static_cast<unsigned long long>(chain.target));
        std::fputs(buffer, stdout);
    } else {
        std::snprintf(buffer, sizeof(buffer), " at hop %zu\n", chain.failed_hop);
        std::fputs(buffer, stdout);
    }
}

} // namespace

int main(int argc, char **argv) {
    std::vector<std::string> arguments;
    for (int index = 1; index < argc; ++index) arguments.emplace_back(argv[index]);
    if (arguments.size() < 2) {
        std::fprintf(stderr, "usage: finisher-tool <resolve|decide|lock> <snapshot> ...\n");
        return 1;
    }
    const std::string command = arguments[0];
    SnapshotReader reader;
    if (load_snapshot(arguments[1], reader) != 0) return 1;

    if (command == "decide") {
        if (arguments.size() < 3) {
            std::fprintf(stderr, "usage: decide <snapshot> <address> [target]\n");
            return 1;
        }
        std::uint64_t address = 0;
        if (!parse_u64(arguments[2], address)) {
            std::fprintf(stderr, "finisher-tool: bad address\n");
            return 1;
        }
        float target = aurora::finisher::kFinisherMax;
        if (arguments.size() > 3 && !parse_f32(arguments[3], target)) {
            std::fprintf(stderr, "finisher-tool: bad target\n");
            return 1;
        }
        const auto outcome = aurora::finisher::sample_and_decide(reader, address, target);
        std::printf("value %.6g -> %s (%s)\n", static_cast<double>(outcome.value),
                    aurora::finisher::describe(outcome.decision.action), outcome.decision.reason.c_str());
        return outcome.decision.writes() ? 0 : 2;
    }

    if (command != "resolve" && command != "lock") {
        std::fprintf(stderr, "finisher-tool: unknown command\n");
        return 1;
    }
    if (arguments.size() < 4) {
        std::fprintf(stderr, "usage: %s <snapshot> <base> <seed-rva> <offset>...\n", command.c_str());
        return 1;
    }
    std::uint64_t base = 0, seed = 0;
    if (!parse_u64(arguments[2], base) || !parse_u64(arguments[3], seed)) {
        std::fprintf(stderr, "finisher-tool: bad base or seed\n");
        return 1;
    }
    std::vector<std::uint32_t> offsets;
    float target = aurora::finisher::kFinisherMax;
    for (std::size_t index = 4; index < arguments.size(); ++index) {
        if (arguments[index] == "--target") {
            if (index + 1 >= arguments.size() || !parse_f32(arguments[index + 1], target)) {
                std::fprintf(stderr, "finisher-tool: bad --target\n");
                return 1;
            }
            ++index;
            continue;
        }
        std::uint64_t offset = 0;
        if (!parse_u64(arguments[index], offset) || offset > 0xFFFFFFFFull) {
            std::fprintf(stderr, "finisher-tool: bad offset '%s'\n", arguments[index].c_str());
            return 1;
        }
        offsets.push_back(static_cast<std::uint32_t>(offset));
    }
    if (offsets.empty()) {
        std::fprintf(stderr, "finisher-tool: at least one offset is required\n");
        return 1;
    }

    const auto chain = aurora::finisher::resolve_chain(reader, base, seed, offsets);
    print_chain(chain);
    if (!chain.ok()) return 3;
    if (command == "resolve") return 0;

    const auto outcome = aurora::finisher::sample_and_decide(reader, chain.target, target);
    aurora::finisher::Rollback rollback;
    if (outcome.read_ok) rollback.observe(outcome.value);
    std::printf("  value %.6g -> %s (%s)\n", static_cast<double>(outcome.value),
                aurora::finisher::describe(outcome.decision.action), outcome.decision.reason.c_str());
    float original = 0.0f;
    if (rollback.restore_value(original)) {
        std::printf("  rollback: original %.6g recorded at 0x%llx\n", static_cast<double>(original),
                    static_cast<unsigned long long>(chain.target));
    } else {
        std::printf("  rollback: no original value recorded; the feature would refuse to write\n");
    }
    return outcome.decision.writes() ? 0 : 2;
}
