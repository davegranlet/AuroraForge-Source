#pragma once
// Aurora Forge — Show Tabs: offline verification and patch planning.
//
// Pure functions over a byte buffer, so the whole decision surface is testable
// without the game: which build is this, do the anchors match, which function
// pointer slots would be hooked, and what exact bytes does the tab-cycle patch
// write.

#include "build_table.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::showtabs {

struct ImageView {
    const std::uint8_t *data{nullptr};
    std::size_t size{0};
    std::uintptr_t image_base{0};
};

struct Section {
    std::uint32_t rva{0};
    std::uint32_t virtual_size{0};
    std::uint32_t characteristics{0};
    bool executable() const { return (characteristics & 0x20000000u) != 0 && (characteristics & 0x20u) != 0; }
    bool readable() const { return (characteristics & 0x40000000u) != 0; }
};

enum class Fault {
    none,
    too_small,
    not_pe,
    unsupported_build,
    prologue_mismatch,
    cycle_context_mismatch,
    out_of_range,
};

const char *fault_name(Fault fault) noexcept;

struct VerifyResult {
    Fault fault{Fault::none};
    bool ok{false};
    std::uint32_t time_date_stamp{0};
    std::uint32_t size_of_image{0};
    const BuildProfile *build{nullptr};
    std::string detail;
    std::vector<Section> sections;
};

struct SlotPatch {
    std::uint64_t image_offset{0}; // byte offset of the 8-byte slot in the image
    std::uint32_t rva{0};
    std::uint64_t original{0};
};

struct Plan {
    std::uint32_t cycle_rva{0};
    std::array<std::uint8_t, 4> cycle_original{}; // bytes at +0, +2, +0xC, +0xD window
    std::vector<SlotPatch> roster_filter_slots;
    std::vector<SlotPatch> tab_info_slots;
};

// Parses the PE headers of the buffer and fills the section table.
bool read_headers(const ImageView &image, std::uint32_t &time_date_stamp,
                  std::uint32_t &size_of_image, std::vector<Section> &sections,
                  Fault &fault, std::string &detail);

// Full gate: PE headers, supported stamp, both function prologues, and the
// 14-byte tab-cycle window.
VerifyResult verify_image(const ImageView &image);

// Finds every 8-byte aligned qword inside an executable section that equals
// `target_address`. This is how the reference installs its hooks: it does not
// need the vtable, it rewrites every pointer slot that names the target.
std::vector<SlotPatch> find_pointer_slots(const ImageView &image,
                                          const std::vector<Section> &sections,
                                          std::uint64_t target_address);

Plan make_plan(const ImageView &image, const VerifyResult &verify);

// Applies only the two-byte tab-cycle patch to a mutable image. Verifies the
// 14-byte window again first. Returns false and fills `detail` on refusal.
bool apply_cycle_patch(std::uint8_t *image, std::size_t size, std::uint32_t cycle_rva,
                       std::string &detail);

// Reverses it (used on unload). Safe when the bytes are already original.
bool revert_cycle_patch(std::uint8_t *image, std::size_t size, std::uint32_t cycle_rva,
                        std::string &detail);

} // namespace aurora::showtabs
