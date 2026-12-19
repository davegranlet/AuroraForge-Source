// Aurora Forge ??? offline tests for the infinite-finishers model.
// No game, no Windows API.
#include "finisher_model.hpp"

#include <cmath>
#include <cstdio>
#include <string>
#include <vector>

namespace {

int g_failures = 0;
int g_checks = 0;

#define CHECK(condition)                                                                     \
    do {                                                                                     \
        ++g_checks;                                                                          \
        if (!(condition)) {                                                                  \
            ++g_failures;                                                                    \
            std::fprintf(stderr, "FAIL %s:%d  %s\n", __FILE__, __LINE__, #condition);         \
        }                                                                                    \
    } while (false)

using namespace aurora::finisher;

constexpr std::uint64_t kBase = 0x140000000ull;
constexpr std::uint64_t kSeedRva = 0x4998360ull;
const std::vector<std::uint32_t> kChain{0x10, 0x368, 0xA0, 0x2F8, 0x1D8, 0x130, 0x8};

// Builds a snapshot whose chain terminates at `value_address`.
SnapshotReader build_chain(std::uint64_t seed_slot, const std::vector<std::uint32_t> &offsets,
                           std::uint64_t final_address, float final_value) {
    (void)seed_slot;
    SnapshotReader reader;
    // Walk backwards from the final address to derive the pointer each hop must hold.
    std::uint64_t address = kBase + kSeedRva;
    std::uint64_t next = final_address;
    std::vector<std::uint64_t> pointers(offsets.size());
    for (std::size_t index = offsets.size(); index-- > 0;) {
        pointers[index] = next - offsets[index];
        next = pointers[index];
    }
    for (std::size_t index = 0; index < offsets.size(); ++index) {
        reader.put_u64(address, pointers[index]);
        address = pointers[index] + offsets[index];
    }
    reader.put_f32(final_address, final_value);
    return reader;
}

void test_chain_happy_path() {
    const std::uint64_t target = 0x140100000ull;
    SnapshotReader reader = build_chain(0, kChain, target, 2.0f);
    const ChainResult chain = resolve_chain(reader, kBase, kSeedRva, kChain);
    CHECK(chain.ok());
    CHECK(chain.target == target);
    CHECK(chain.hops.size() == kChain.size());
    CHECK(chain.failed_hop == 0);
}

void test_chain_failures() {
    // Unreadable first hop.
    SnapshotReader empty;
    CHECK(resolve_chain(empty, kBase, kSeedRva, kChain).status == ChainStatus::Unreadable);

    // Null pointer at the first hop.
    SnapshotReader zero;
    zero.put_u64(kBase + kSeedRva, 0);
    CHECK(resolve_chain(zero, kBase, kSeedRva, kChain).status == ChainStatus::NullPointer);

    // Non-canonical pointer.
    SnapshotReader high;
    high.put_u64(kBase + kSeedRva, 0xFFFF800000000000ull);
    CHECK(resolve_chain(high, kBase, kSeedRva, kChain).status == ChainStatus::NonCanonical);

    // Misaligned pointer is refused when strict alignment is on.
    SnapshotReader odd;
    odd.put_u64(kBase + kSeedRva, 0x140100001ull);
    CHECK(resolve_chain(odd, kBase, kSeedRva, kChain, true).status == ChainStatus::Misaligned);
    CHECK(resolve_chain(odd, kBase, kSeedRva, kChain, false).status != ChainStatus::Misaligned);

    // A self-referencing slot is a cycle.
    SnapshotReader cycle;
    const std::uint64_t self = kBase + kSeedRva;
    cycle.put_u64(self, self - 0x10);   // +0x10 lands back on the same slot
    CHECK(resolve_chain(cycle, kBase, kSeedRva, {0x10, 0x0}).status == ChainStatus::Cycle);

    // Depth limit.
    std::vector<std::uint32_t> too_deep(kMaxChainDepth + 1, 8);
    SnapshotReader deep;
    CHECK(resolve_chain(deep, kBase, kSeedRva, too_deep).status == ChainStatus::TooDeep);
}

void test_write_policy() {
    CHECK(evaluate_write(0.0f).action == WriteAction::Write);
    CHECK(evaluate_write(1.5f).action == WriteAction::Write);
    CHECK(evaluate_write(3.0f).action == WriteAction::Skip);
    CHECK(evaluate_write(3.5f).action == WriteAction::Refuse);  // above the maximum is not a count
    CHECK(evaluate_write(-1.0f).action == WriteAction::Refuse);
    CHECK(evaluate_write(99.0f).action == WriteAction::Refuse);
    CHECK(evaluate_write(std::nanf("")).action == WriteAction::Refuse);
    CHECK(evaluate_write(INFINITY).action == WriteAction::Refuse);
    CHECK(evaluate_write(0.25f).action == WriteAction::Write);  // fractional counts are plausible mid-spend

    const WriteDecision decision = evaluate_write(2.0f);
    CHECK(decision.writes());
    CHECK(decision.target == kFinisherMax);
    CHECK(!decision.reason.empty());
}

void test_rollback() {
    Rollback rollback;
    CHECK(!rollback.has_original());
    float value = 0.0f;
    CHECK(!rollback.restore_value(value));

    rollback.observe(1.0f);
    CHECK(rollback.has_original());
    rollback.observe(2.0f);                          // second observation must not overwrite
    CHECK(rollback.original() == 1.0f);
    CHECK(rollback.restore_value(value) && value == 1.0f);

    rollback.clear();
    CHECK(!rollback.has_original());
    // Values that are not plausible counts are not recorded.
    rollback.observe(std::nanf(""));
    CHECK(!rollback.has_original());
}

void test_sampling() {
    SnapshotReader reader;
    reader.put_f32(0x140100000ull, 0.0f);
    const auto outcome = sample_and_decide(reader, 0x140100000ull);
    CHECK(outcome.read_ok);
    CHECK(outcome.decision.writes());
    CHECK(outcome.value == 0.0f);

    const auto missing = sample_and_decide(reader, 0x140200000ull);
    CHECK(!missing.read_ok);
    CHECK(!missing.decision.writes());
    CHECK(missing.decision.action == WriteAction::Refuse);
}

void test_reference_chain_end_to_end() {
    // Reproduces the reference's exact chain on a synthetic game image and shows
    // that the observed value drives the decision.
    const std::uint64_t target = 0x1402A0000ull;
    SnapshotReader reader = build_chain(0, kChain, target, 0.0f);
    const ChainResult chain = resolve_chain(reader, kBase, kSeedRva, kChain);
    CHECK(chain.ok() && chain.target == target);

    Rollback rollback;
    const auto before = sample_and_decide(reader, chain.target);
    CHECK(before.decision.writes());
    rollback.observe(before.value);

    // After the game spent one stock the value is 2.0 again; the model writes.
    reader.put_f32(target, 2.0f);
    CHECK(sample_and_decide(reader, target).decision.writes());

    // A value that is not a stock count is refused rather than overwritten.
    reader.put_f32(target, 1000.0f);
    CHECK(sample_and_decide(reader, target).decision.action == WriteAction::Refuse);

    float original = 0.0f;
    CHECK(rollback.restore_value(original) && original == 0.0f);
}

} // namespace

int main() {
    test_chain_happy_path();
    test_chain_failures();
    test_write_policy();
    test_rollback();
    test_sampling();
    test_reference_chain_end_to_end();
    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
