// Offline tests for the VRAM Bypass core.
//
// No game, no GPU, no hooking: a synthetic DXGI_ADAPTER_DESC buffer, a synthetic
// vtable, and a synthetic code buffer carrying the reference's 10-byte marker
// plus the bound-check jumps that follow it.
//
// Build (see REPORT.md):
//   clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src ^
//     src/vram_engine.cpp tests/test_core.cpp -o test_core.exe

#include "vram_engine.hpp"
#include "vram_layout.hpp"

#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace vr = aurora::vram;

namespace {

int g_checks = 0;
int g_failures = 0;

void check(bool condition, const char *what) {
    ++g_checks;
    if (!condition) {
        ++g_failures;
        std::printf("FAIL: %s\n", what);
    }
}

void check_eq_u64(std::uint64_t got, std::uint64_t want, const char *what) {
    ++g_checks;
    if (got != want) {
        ++g_failures;
        std::printf("FAIL: %s (got 0x%llX, want 0x%llX)\n", what,
                    static_cast<unsigned long long>(got), static_cast<unsigned long long>(want));
    }
}

std::uint64_t load_u64(const std::uint8_t *p) {
    std::uint64_t value = 0;
    for (int i = 7; i >= 0; --i)
        value = (value << 8) | p[i];
    return value;
}

// --------------------------------------------------------------- the plan ---

void test_plan_values() {
    const vr::BudgetPlan plan = vr::make_plan(vr::kDefaultBudget);
    check_eq_u64(plan.budget, 0x200000000ull, "plan: 8 GiB kept");
    check(plan.desc.size() == 2, "plan: GetDesc writes two fields");
    check(plan.desc1.size() == 1, "plan: GetDesc1 writes one field");
    check(plan.desc[0].offset == 0x110, "plan: DedicatedVideoMemory offset");
    check(plan.desc[1].offset == 0x120, "plan: SharedSystemMemory offset");
    check(plan.desc1[0].offset == 0x110, "plan: desc1 DedicatedVideoMemory offset");
    check_eq_u64(plan.desc[0].value, 0x200000000ull, "plan: dedicated value");
    check(plan.minimum_desc_bytes == 0x128, "plan: minimum writable descriptor");
}

void test_plan_clamps() {
    check_eq_u64(vr::make_plan(0).budget, 0x40000000ull, "clamp: zero becomes 1 GiB");
    check_eq_u64(vr::make_plan(0x100).budget, 0x40000000ull, "clamp: tiny becomes 1 GiB");
    check_eq_u64(vr::make_plan(0xFFFFFFFFFFFFFFFFull).budget, 0x10000000000ull,
                 "clamp: huge becomes 1 TiB");
    check_eq_u64(vr::make_plan(0x300000000ull).budget, 0x300000000ull, "clamp: normal kept");
}

// ------------------------------------------------------- descriptor writes ---

void test_apply_to_desc() {
    const vr::BudgetPlan plan = vr::make_plan(vr::kDefaultBudget);

    std::vector<std::uint8_t> desc(vr::adapter_desc::kSize, 0xEE);
    std::string detail;
    const int written = vr::apply_fields(desc.data(), desc.size(), plan.desc, detail);
    check(written == 2, "desc: both fields written");
    check(detail.empty(), "desc: no error");
    check_eq_u64(load_u64(desc.data() + 0x110), 0x200000000ull, "desc: DedicatedVideoMemory bytes");
    check_eq_u64(load_u64(desc.data() + 0x120), 0x200000000ull, "desc: SharedSystemMemory bytes");
    // Everything before 0x110 must be untouched (Description, ids).
    check(desc[0] == 0xEE && desc[0x10F] == 0xEE, "desc: header left alone");
    check(desc[0x118] == 0xEE, "desc: DedicatedSystemMemory left alone");

    // Idempotent second pass.
    const int again = vr::apply_fields(desc.data(), desc.size(), plan.desc, detail);
    check(again == 0, "desc: second pass writes nothing");

    // DESC1 buffer: only the dedicated field.
    std::vector<std::uint8_t> desc1(vr::adapter_desc::kSize1, 0xEE);
    const int w1 = vr::apply_fields(desc1.data(), desc1.size(), plan.desc1, detail);
    check(w1 == 1, "desc1: one field written");
    check_eq_u64(load_u64(desc1.data() + 0x110), 0x200000000ull, "desc1: value");
    check(desc1[0x120] == 0xEE, "desc1: shared memory untouched");
}

void test_apply_refuses_short_buffer() {
    const vr::BudgetPlan plan = vr::make_plan(vr::kDefaultBudget);
    std::string detail;

    // A caller that passed only the pre-0x110 part of the struct.
    std::vector<std::uint8_t> short_desc(0x110, 0xEE);
    const int written = vr::apply_fields(short_desc.data(), short_desc.size(), plan.desc, detail);
    check(written == -1, "short: refused");
    check(!detail.empty(), "short: explains itself");
    check(short_desc[0x10F] == 0xEE, "short: nothing written");

    // Exactly enough for the first field but not the second: still refused as a
    // batch, so a descriptor is never half-overridden.
    std::vector<std::uint8_t> partial(0x118, 0xEE);
    const int partial_result = vr::apply_fields(partial.data(), partial.size(), plan.desc, detail);
    check(partial_result == -1, "partial: whole batch refused");
    check_eq_u64(load_u64(partial.data() + 0x110), 0xEEEEEEEEEEEEEEEEull,
                 "partial: first field not written either");

    // DESC1 only needs 0x118, so the same buffer is fine for it.
    const int desc1_result = vr::apply_fields(partial.data(), partial.size(), plan.desc1, detail);
    check(desc1_result == 1, "partial: desc1 accepts a 0x118 buffer");
}

// ------------------------------------------------------------- vtable check ---

void test_slot_plausibility() {
    constexpr std::uintptr_t kBase = 0x7FF800000000ull;
    constexpr std::size_t kSize = 0x200000;
    std::vector<std::uint64_t> vtable(32, 0);
    for (auto &entry : vtable)
        entry = kBase + 0x1234;

    check(vr::slot_is_plausible(vtable.data(), vr::slot::kGetDesc, kBase, kSize),
          "vtable: slot inside the module accepted");
    check(!vr::slot_is_plausible(vtable.data(), vr::slot::kGetDesc, kBase + 0x400000, kSize),
          "vtable: entry outside the module rejected");

    vtable[vr::slot::kGetDesc] = 0;
    check(!vr::slot_is_plausible(vtable.data(), vr::slot::kGetDesc, kBase, kSize),
          "vtable: null entry rejected");
    check(!vr::slot_is_plausible(nullptr, vr::slot::kGetDesc, kBase, kSize),
          "vtable: null table rejected");

    // The slot indices are the documented ones, and the byte offsets they imply.
    check(vr::slot::kOffset(8) == 0x40, "slots: GetDesc is +0x40");
    check(vr::slot::kOffset(10) == 0x50, "slots: GetDesc1 is +0x50");
    check(vr::slot::kOffset(14) == 0x70, "slots: QueryVideoMemoryInfo is +0x70");
    check(vr::slot::kOffset(15) == 0x78, "slots: SetVideoMemoryReservation is +0x78");
}

// --------------------------------------------------------------- code scan ---

std::vector<std::uint8_t> make_code(unsigned markers) {
    std::vector<std::uint8_t> code(0x200, 0xCC);
    for (unsigned m = 0; m < markers; ++m) {
        const std::size_t base = 0x20 + m * 0x90;
        std::memcpy(code.data() + base, vr::kScanMarker.data(), vr::kScanMarker.size());
        // Two JB instructions inside the window.
        code[base + 0x14] = 0x0F;
        code[base + 0x15] = 0x82;
        code[base + 0x16] = 0x11;
        code[base + 0x17] = 0x22;
        code[base + 0x18] = 0x33;
        code[base + 0x19] = 0x44;
        code[base + 0x40] = 0x0F;
        code[base + 0x41] = 0x82;
        code[base + 0x42] = 0x55;
        code[base + 0x43] = 0x66;
        code[base + 0x44] = 0x77;
        code[base + 0x45] = 0x88;
        // One JB outside the window (must survive).
        code[base + 0x80] = 0x0F;
        code[base + 0x81] = 0x82;
        code[base + 0x82] = 0x99;
        code[base + 0x83] = 0xAA;
        code[base + 0x84] = 0xBB;
        code[base + 0x85] = 0xCC;
    }
    return code;
}

void test_scan_and_nop() {
    auto code = make_code(2);
    const auto hits = vr::scan_marker(code.data(), code.size());
    check(hits.size() == 2, "scan: both markers found");
    if (hits.size() != 2)
        return;
    check(hits[0] == 0x20 && hits[1] == 0xB0, "scan: marker offsets");

    std::string detail;
    const vr::WindowScan first = vr::scan_window(code.data(), code.size(), hits[0], true, detail);
    check(first.present == 2, "window: two JB instructions inside");
    check(first.patched_now == 2, "window: both replaced");
    check(detail.empty(), "window: no error");

    bool six_nops = true;
    for (int i = 0; i < 6; ++i)
        six_nops = six_nops && code[0x20 + 0x14 + i] == 0x90;
    check(six_nops, "window: six NOPs over the first JB");
    check(code[0x20 + 0x1A] == 0xCC, "window: byte after the JB untouched");
    check(code[0x20 + 0x14] == 0x90 && code[0x20 + 0x19] == 0x90, "window: six NOPs");
    check(code[0x20 + 0x40] == 0x90 && code[0x20 + 0x45] == 0x90, "window: second JB patched");
    check(code[0x20 + 0x80] == 0x0F && code[0x20 + 0x81] == 0x82, "window: JB outside window kept");

    // The second marker is untouched until its own pass.
    const vr::WindowScan second =
        vr::scan_window(code.data(), code.size(), hits[1], true, detail);
    check(second.present == 2 && second.patched_now == 2, "window: second marker patched");

    // Re-running over an already patched window reports no work.
    const vr::WindowScan again = vr::scan_window(code.data(), code.size(), hits[0], true, detail);
    check(again.present == 0 && again.patched_now == 0, "window: idempotent");
    check(again.already_patched == 2, "window: recognises its own NOP runs");

    // A window that runs off the end of the buffer is clipped, not overrun.
    std::vector<std::uint8_t> tiny(0x30, 0x00);
    std::memcpy(tiny.data(), vr::kScanMarker.data(), vr::kScanMarker.size());
    const vr::WindowScan clipped = vr::scan_window(tiny.data(), tiny.size(), 0, true, detail);
    check(clipped.present == 0, "window: clipped at the buffer end");
}

void test_scan_marker_absent() {
    std::vector<std::uint8_t> code(0x100, 0x90);
    check(vr::scan_marker(code.data(), code.size()).empty(), "scan: no marker, no hits");
    check(vr::scan_marker(nullptr, 0).empty(), "scan: empty buffer");
}

} // namespace

int main() {
    test_plan_values();
    test_plan_clamps();
    test_apply_to_desc();
    test_apply_refuses_short_buffer();
    test_slot_plausibility();
    test_scan_and_nop();
    test_scan_marker_absent();

    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
