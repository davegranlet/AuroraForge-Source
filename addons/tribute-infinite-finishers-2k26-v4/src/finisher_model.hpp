// Aurora Forge — safe model of the "infinite finishers" capability.
//
// The reference tool attaches to the running game and blindly writes 3.0f to an
// address reached through a fixed pointer chain once per second. This module
// keeps the observable behaviour (a finisher counter kept at its maximum) and
// replaces every unsafe part with a fail-closed check:
//
//   * each chain hop is validated before it is followed;
//   * the terminal value must look like a finisher count before anything is
//     written, and the original value is recorded so the change is reversible.
//
// No Windows dependency: memory is reached through MemoryReader, which a test
// can back with a synthetic map and a future plug-in can back with the live
// process.
#pragma once

#include <cstddef>
#include <cstdint>
#include <map>
#include <string>
#include <vector>

namespace aurora::finisher {

// Upper bound for a chain: the reference uses seven hops plus the seed.
inline constexpr std::size_t kMaxChainDepth = 12;
// The game's finisher stock maximum, as a float (the reference writes exactly this).
inline constexpr float kFinisherMax = 3.0f;

class MemoryReader {
public:
    virtual ~MemoryReader() = default;
    // Reads exactly `size` bytes at `address`. Returns false when any byte is unavailable.
    virtual bool read(std::uint64_t address, void *destination, std::size_t size) = 0;
    // True when the whole range is mapped and readable. Used for validation only.
    virtual bool readable(std::uint64_t address, std::size_t size) = 0;
};

// Sparse snapshot: a map of address to byte block, used for offline replay and tests.
class SnapshotReader : public MemoryReader {
public:
    void put(std::uint64_t address, const std::vector<std::uint8_t> &bytes);
    void put_u64(std::uint64_t address, std::uint64_t value);
    void put_f32(std::uint64_t address, float value);
    bool read(std::uint64_t address, void *destination, std::size_t size) override;
    bool readable(std::uint64_t address, std::size_t size) override;

private:
    std::map<std::uint64_t, std::vector<std::uint8_t>> blocks_;
    const std::uint8_t *locate(std::uint64_t address, std::size_t size) const;
};

enum class ChainStatus : std::uint8_t {
    Ok = 0,
    TooDeep,
    NullPointer,
    NonCanonical,
    Misaligned,
    Unreadable,
    Cycle,
    TargetNull,
};

const char *describe(ChainStatus status);

struct ChainHop {
    std::size_t index = 0;       // 0 = the seed address, 1..n = the offsets
    std::uint64_t address = 0;   // address that was read from
    std::uint64_t value = 0;     // pointer value read there
    std::uint32_t offset = 0;    // offset added after the read
    std::uint64_t result = 0;    // address after the offset
};

struct ChainResult {
    ChainStatus status = ChainStatus::Ok;
    std::size_t failed_hop = 0;
    std::uint64_t target = 0;
    std::vector<ChainHop> hops;

    bool ok() const { return status == ChainStatus::Ok; }
};

// Follows `p = *(u64*)p; p += offsets[i]` from `module_base + seed_rva`, validating
// every step. `strict_alignment` requires 8-byte aligned reads (the reference has
// no such requirement; we default to on).
ChainResult resolve_chain(MemoryReader &reader, std::uint64_t module_base, std::uint64_t seed_rva,
                          const std::vector<std::uint32_t> &offsets, bool strict_alignment = true);

enum class WriteAction : std::uint8_t {
    Write = 0,
    Skip,      // already at or above the maximum
    Refuse,    // the value is not a plausible finisher count
};

const char *describe(WriteAction action);

struct WriteDecision {
    WriteAction action = WriteAction::Refuse;
    float observed = 0.0f;
    float target = kFinisherMax;
    std::string reason;

    bool writes() const { return action == WriteAction::Write; }
};

// Decides whether `observed` should be forced to `target`. Refuses anything that
// is not a finite float inside [0, max], and skips idempotent writes.
WriteDecision evaluate_write(float observed, float target = kFinisherMax, float max = kFinisherMax);

// Records the first observed value so a disable can put it back.
class Rollback {
public:
    void observe(float value);                 // first non-refused observation wins
    bool has_original() const { return has_original_; }
    float original() const { return original_; }
    // Returns the value to restore, or an empty optional-like flag.
    bool restore_value(float &out) const;
    void clear();

private:
    bool has_original_ = false;
    float original_ = 0.0f;
};

// Convenience: read the float at `address` and evaluate it in one step.
struct SampleOutcome {
    bool read_ok = false;
    WriteDecision decision;
    float value = 0.0f;
};

SampleOutcome sample_and_decide(MemoryReader &reader, std::uint64_t address, float target = kFinisherMax);

} // namespace aurora::finisher
