#pragma once
// Aurora Forge — VRAM Bypass: pure decision and patch logic.
//
// The plugin entry point is a thin adapter over this module, so every rule that
// can go wrong — which vtable slot is plausible, how large a descriptor must be
// before writing, what the code scan patches — is testable on a byte buffer with
// no game and no GPU.

#include "vram_layout.hpp"

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::vram {

// A field the budget override writes.
struct FieldWrite {
    std::uint32_t offset{0};
    std::uint64_t value{0};
    const char *label{nullptr};
};

// Which descriptor methods we override.
struct BudgetPlan {
    std::vector<FieldWrite> desc;        // DXGI_ADAPTER_DESC  (GetDesc)
    std::vector<FieldWrite> desc1;       // DXGI_ADAPTER_DESC1 (GetDesc1)
    std::uint64_t budget{kDefaultBudget};
    bool write_budget_query{true};       // DXGI_QUERY_VIDEO_MEMORY_INFO.Budget
    bool write_available_reservation{false};
    std::uint32_t minimum_desc_bytes{adapter_desc::kMinimumWritable};
};

// Builds the plan. `budget` is clamped into [1 GiB, 1 TiB] so a config typo
// cannot ask for 0 (which many heuristics treat as "unknown") or overflow.
BudgetPlan make_plan(std::uint64_t budget);

// True when a vtable slot holds a pointer inside the given module. This is the
// fail-closed check that stops us hooking an unrelated interface if DXGI changes
// shape or another proxy has already replaced the vtable.
bool slot_is_plausible(const std::uint64_t *vtable, std::uint32_t index,
                       std::uintptr_t module_base, std::size_t module_size);

// Applies the field writes to a descriptor-sized buffer.
// Returns the number of fields written, or -1 when `size` is too small for any
// write (nothing is modified in that case). Writing a value that is already
// present is skipped, so repeated calls are idempotent.
int apply_fields(std::uint8_t *buffer, std::size_t size, const std::vector<FieldWrite> &fields,
                 std::string &detail);

// Finds every occurrence of the 10-byte code marker in a buffer.
std::vector<std::size_t> scan_marker(const std::uint8_t *data, std::size_t size);

// Number of 6-byte JB instructions inside a marker's window, and whether they
// are already NOPs. `nop` performs the rewrite; without it the call only counts.
struct WindowScan {
    std::uint32_t present{0};
    std::uint32_t already_patched{0};
    std::uint32_t patched_now{0};
};
WindowScan scan_window(std::uint8_t *data, std::size_t size, std::size_t marker_offset,
                       bool nop, std::string &detail);

} // namespace aurora::vram
