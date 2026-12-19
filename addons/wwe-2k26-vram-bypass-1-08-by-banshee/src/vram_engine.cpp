#include "vram_engine.hpp"

#include <algorithm>
#include <cstring>

namespace aurora::vram {
namespace {

constexpr std::uint64_t kMinimumBudget = 0x40000000ull;      // 1 GiB
constexpr std::uint64_t kMaximumBudget = 0x10000000000ull;   // 1 TiB

} // namespace

BudgetPlan make_plan(std::uint64_t budget) {
    BudgetPlan plan;
    plan.budget = std::clamp(budget, kMinimumBudget, kMaximumBudget);

    plan.desc = {
        {adapter_desc::kDedicatedVideoMemory, plan.budget, "DedicatedVideoMemory"},
        {adapter_desc::kSharedSystemMemory, plan.budget, "SharedSystemMemory"},
    };
    plan.desc1 = {
        {adapter_desc::kDedicatedVideoMemory, plan.budget, "DedicatedVideoMemory (desc1)"},
    };
    return plan;
}

bool slot_is_plausible(const std::uint64_t *vtable, std::uint32_t index,
                       std::uintptr_t module_base, std::size_t module_size) {
    if (vtable == nullptr || module_base == 0 || module_size == 0)
        return false;
    const std::uint64_t entry = vtable[index];
    if (entry == 0)
        return false;
    const auto address = static_cast<std::uintptr_t>(entry);
    return address >= module_base && address - module_base < module_size;
}

int apply_fields(std::uint8_t *buffer, std::size_t size, const std::vector<FieldWrite> &fields,
                 std::string &detail) {
    // All-or-nothing: refuse the batch if any field would fall outside the
    // caller's buffer, so a short descriptor is never half-written.
    for (const auto &field : fields) {
        if (static_cast<std::size_t>(field.offset) + 8 > size) {
            detail = std::string("descriptor is smaller than the ") +
                     (field.label ? field.label : "target") + " field";
            return -1;
        }
    }
    int written = 0;
    for (const auto &field : fields) {
        std::uint8_t *at = buffer + field.offset;
        std::uint8_t encoded[8];
        for (int i = 0; i < 8; ++i)
            encoded[i] = static_cast<std::uint8_t>((field.value >> (8 * i)) & 0xFF);
        if (std::memcmp(at, encoded, 8) == 0)
            continue;
        std::memcpy(at, encoded, 8);
        ++written;
    }
    return written;
}

std::vector<std::size_t> scan_marker(const std::uint8_t *data, std::size_t size) {
    std::vector<std::size_t> hits;
    if (data == nullptr || size < kScanMarker.size())
        return hits;
    const std::size_t last = size - kScanMarker.size();
    for (std::size_t i = 0; i <= last; ++i) {
        if (data[i] != kScanMarker[0])
            continue;
        if (std::memcmp(data + i, kScanMarker.data(), kScanMarker.size()) == 0)
            hits.push_back(i);
    }
    return hits;
}

WindowScan scan_window(std::uint8_t *data, std::size_t size, std::size_t marker_offset, bool nop,
                       std::string &detail) {
    WindowScan result;
    if (data == nullptr || marker_offset >= size) {
        detail = "marker offset is outside the buffer";
        return result;
    }
    const std::size_t begin = marker_offset + kScanWindowStart;
    const std::size_t end = std::min(size, static_cast<std::size_t>(marker_offset + kScanWindowEnd));
    if (begin >= end)
        return result;

    for (std::size_t at = begin; at + kScanSpanBytes <= end; ++at) {
        const bool is_jb = data[at] == kJbOpcode && data[at + 1] == kJbOpcode2;
        const bool is_nop = data[at] == kNop && data[at + 1] == kNop;
        if (is_jb) {
            ++result.present;
            if (nop) {
                std::memset(data + at, kNop, kScanSpanBytes);
                ++result.patched_now;
            }
        } else if (is_nop && at + kScanSpanBytes <= end &&
                   std::all_of(data + at, data + at + kScanSpanBytes,
                               [](std::uint8_t b) { return b == kNop; })) {
            // A NOP run this long is our own earlier patch, counted so repeated
            // passes can report "already patched" instead of "nothing found".
            ++result.already_patched;
            at += kScanSpanBytes - 1;
        }
    }
    return result;
}

} // namespace aurora::vram
