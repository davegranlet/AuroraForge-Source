#include "finisher_model.hpp"

#include <cmath>
#include <cstring>
#include <set>
#include <sstream>

namespace aurora::finisher {
namespace {

// Windows x64 user-mode canonical range: everything above the 47-bit user space
// cannot be dereferenced from the game process.
constexpr std::uint64_t kUserSpaceLimit = 0x00007FFFFFFEFFFFull;

bool canonical(std::uint64_t address) { return address != 0 && address <= kUserSpaceLimit; }

bool aligned(std::uint64_t address, std::size_t alignment) {
    return alignment == 0 || (address % alignment) == 0;
}

} // namespace

void SnapshotReader::put(std::uint64_t address, const std::vector<std::uint8_t> &bytes) {
    blocks_[address] = bytes;
}

void SnapshotReader::put_u64(std::uint64_t address, std::uint64_t value) {
    std::vector<std::uint8_t> bytes(8);
    std::memcpy(bytes.data(), &value, 8);
    put(address, bytes);
}

void SnapshotReader::put_f32(std::uint64_t address, float value) {
    std::vector<std::uint8_t> bytes(4);
    std::memcpy(bytes.data(), &value, 4);
    put(address, bytes);
}

const std::uint8_t *SnapshotReader::locate(std::uint64_t address, std::size_t size) const {
    for (const auto &block : blocks_) {
        const std::uint64_t begin = block.first;
        const std::uint64_t end = begin + block.second.size();
        if (address >= begin && address + size <= end) {
            return block.second.data() + (address - begin);
        }
    }
    return nullptr;
}

bool SnapshotReader::read(std::uint64_t address, void *destination, std::size_t size) {
    const std::uint8_t *source = locate(address, size);
    if (source == nullptr) return false;
    std::memcpy(destination, source, size);
    return true;
}

bool SnapshotReader::readable(std::uint64_t address, std::size_t size) {
    return locate(address, size) != nullptr;
}

const char *describe(ChainStatus status) {
    switch (status) {
    case ChainStatus::Ok: return "chain resolved";
    case ChainStatus::TooDeep: return "chain exceeds the configured depth limit";
    case ChainStatus::NullPointer: return "a hop read a null pointer";
    case ChainStatus::NonCanonical: return "a hop produced a non-canonical user address";
    case ChainStatus::Misaligned: return "a hop produced an unaligned address";
    case ChainStatus::Unreadable: return "a hop address is not readable";
    case ChainStatus::Cycle: return "a hop revisits an address (pointer cycle)";
    case ChainStatus::TargetNull: return "the chain resolved to a null target";
    }
    return "unknown";
}

ChainResult resolve_chain(MemoryReader &reader, std::uint64_t module_base, std::uint64_t seed_rva,
                          const std::vector<std::uint32_t> &offsets, bool strict_alignment) {
    ChainResult result;
    if (offsets.size() + 1 > kMaxChainDepth) {
        result.status = ChainStatus::TooDeep;
        return result;
    }

    std::uint64_t address = module_base + seed_rva;
    std::set<std::uint64_t> visited;

    // Exactly one (read, add) pair per offset, as the reference does: the address
    // after the last addition is the write target.
    for (std::size_t index = 0; index < offsets.size(); ++index) {
        ChainHop hop;
        hop.index = index;
        hop.address = address;
        hop.offset = offsets[index];

        if (!canonical(address)) {
            result.status = ChainStatus::NonCanonical;
            result.failed_hop = index;
            result.hops.push_back(hop);
            return result;
        }
        if (strict_alignment && !aligned(address, 8)) {
            result.status = ChainStatus::Misaligned;
            result.failed_hop = index;
            result.hops.push_back(hop);
            return result;
        }
        if (!reader.readable(address, 8)) {
            result.status = ChainStatus::Unreadable;
            result.failed_hop = index;
            result.hops.push_back(hop);
            return result;
        }
        if (!visited.insert(address).second) {
            result.status = ChainStatus::Cycle;
            result.failed_hop = index;
            result.hops.push_back(hop);
            return result;
        }

        std::uint64_t value = 0;
        if (!reader.read(address, &value, 8)) {
            result.status = ChainStatus::Unreadable;
            result.failed_hop = index;
            result.hops.push_back(hop);
            return result;
        }
        hop.value = value;
        if (value == 0) {
            result.status = ChainStatus::NullPointer;
            result.failed_hop = index;
            result.hops.push_back(hop);
            return result;
        }
        address = value + hop.offset;
        hop.result = address;
        result.hops.push_back(hop);
    }

    if (!canonical(address)) {
        result.status = ChainStatus::NonCanonical;
        result.failed_hop = offsets.size();
        return result;
    }
    result.target = address;
    result.status = ChainStatus::Ok;
    return result;
}

const char *describe(WriteAction action) {
    switch (action) {
    case WriteAction::Write: return "write";
    case WriteAction::Skip: return "skip";
    case WriteAction::Refuse: return "refuse";
    }
    return "unknown";
}

WriteDecision evaluate_write(float observed, float target, float max) {
    WriteDecision decision;
    decision.observed = observed;
    decision.target = target;

    if (!std::isfinite(observed)) {
        decision.action = WriteAction::Refuse;
        decision.reason = "value is not a finite float";
        return decision;
    }
    const float upper = std::max(target, max);
    if (observed < 0.0f || observed > upper) {
        decision.action = WriteAction::Refuse;
        decision.reason = "value is outside the plausible finisher range 0..max";
        return decision;
    }
    if (observed >= target) {
        decision.action = WriteAction::Skip;
        decision.reason = "value is already at or above the target";
        return decision;
    }
    decision.action = WriteAction::Write;
    decision.reason = "value is below the target";
    return decision;
}

void Rollback::observe(float value) {
    if (has_original_ || !std::isfinite(value) || value < 0.0f) return;
    original_ = value;
    has_original_ = true;
}

bool Rollback::restore_value(float &out) const {
    if (!has_original_) return false;
    out = original_;
    return true;
}

void Rollback::clear() {
    has_original_ = false;
    original_ = 0.0f;
}

SampleOutcome sample_and_decide(MemoryReader &reader, std::uint64_t address, float target) {
    SampleOutcome outcome;
    float value = 0.0f;
    if (!reader.readable(address, 4) || !reader.read(address, &value, 4)) {
        outcome.read_ok = false;
        outcome.decision.action = WriteAction::Refuse;
        outcome.decision.observed = 0.0f;
        outcome.decision.target = target;
        outcome.decision.reason = "target address is not readable";
        return outcome;
    }
    outcome.read_ok = true;
    outcome.value = value;
    outcome.decision = evaluate_write(value, target);
    return outcome;
}

} // namespace aurora::finisher
