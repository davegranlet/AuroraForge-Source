#include "patch_engine.hpp"

#include <cstring>

namespace aurora::showtabs {
namespace {

std::uint16_t load_u16(const std::uint8_t *p) {
    return static_cast<std::uint16_t>(p[0] | (p[1] << 8));
}
std::uint32_t load_u32(const std::uint8_t *p) {
    return static_cast<std::uint32_t>(p[0]) | (static_cast<std::uint32_t>(p[1]) << 8) |
           (static_cast<std::uint32_t>(p[2]) << 16) | (static_cast<std::uint32_t>(p[3]) << 24);
}
std::uint64_t load_u64(const std::uint8_t *p) {
    return static_cast<std::uint64_t>(load_u32(p)) |
           (static_cast<std::uint64_t>(load_u32(p + 4)) << 32);
}

bool in_range(std::size_t size, std::uint64_t offset, std::size_t length) {
    return offset <= size && length <= size - static_cast<std::size_t>(offset);
}

} // namespace

const char *fault_name(Fault fault) noexcept {
    switch (fault) {
    case Fault::none: return "none";
    case Fault::too_small: return "image-too-small";
    case Fault::not_pe: return "not-a-pe-image";
    case Fault::unsupported_build: return "unsupported-game-build";
    case Fault::prologue_mismatch: return "prologue-mismatch";
    case Fault::cycle_context_mismatch: return "cycle-context-mismatch";
    case Fault::out_of_range: return "target-out-of-range";
    }
    return "unknown";
}

bool read_headers(const ImageView &image, std::uint32_t &time_date_stamp,
                  std::uint32_t &size_of_image, std::vector<Section> &sections, Fault &fault,
                  std::string &detail) {
    sections.clear();
    if (image.data == nullptr || image.size < 0x100) {
        fault = Fault::too_small;
        detail = "buffer is too small to hold a PE header";
        return false;
    }
    if (image.data[0] != 'M' || image.data[1] != 'Z') {
        fault = Fault::not_pe;
        detail = "buffer does not start with an MZ signature";
        return false;
    }
    const std::uint32_t e_lfanew = load_u32(image.data + 0x3C);
    if (e_lfanew < 0x40 || !in_range(image.size, e_lfanew, 0x58)) {
        fault = Fault::not_pe;
        detail = "PE header offset is outside the image";
        return false;
    }
    const std::uint8_t *nt = image.data + e_lfanew;
    if (nt[0] != 'P' || nt[1] != 'E' || nt[2] != 0 || nt[3] != 0) {
        fault = Fault::not_pe;
        detail = "buffer has no PE signature";
        return false;
    }
    if (load_u16(nt + 24) != 0x20B) {
        fault = Fault::not_pe;
        detail = "buffer is not PE32+";
        return false;
    }
    time_date_stamp = load_u32(nt + 8);
    size_of_image = load_u32(nt + 0x50);
    const std::uint16_t section_count = load_u16(nt + 6);
    const std::uint16_t optional_size = load_u16(nt + 20);
    const std::uint64_t table = static_cast<std::uint64_t>(e_lfanew) + 24 + optional_size;
    for (std::uint16_t i = 0; i < section_count; ++i) {
        const std::uint64_t at = table + static_cast<std::uint64_t>(i) * 40;
        if (!in_range(image.size, at, 40))
            break;
        Section section;
        section.virtual_size = load_u32(image.data + at + 8);
        section.rva = load_u32(image.data + at + 12);
        section.characteristics = load_u32(image.data + at + 36);
        sections.push_back(section);
    }
    return true;
}

VerifyResult verify_image(const ImageView &image) {
    VerifyResult result;
    if (!read_headers(image, result.time_date_stamp, result.size_of_image, result.sections,
                      result.fault, result.detail))
        return result;

    for (const auto &build : kBuilds) {
        if (build.time_date_stamp == result.time_date_stamp) {
            result.build = &build;
            break;
        }
    }
    if (result.build == nullptr) {
        result.fault = Fault::unsupported_build;
        result.detail = "PE TimeDateStamp is not a supported game update";
        return result;
    }
    if (image.size < result.size_of_image) {
        result.fault = Fault::too_small;
        result.detail = "buffer is smaller than the image's own SizeOfImage";
        return result;
    }

    // Both hooked functions must still be the ones the build table describes.
    const auto check_prologue = [&](std::uint32_t rva, const auto &expected,
                                    const char *label) -> bool {
        if (!in_range(image.size, rva, expected.size())) {
            result.fault = Fault::out_of_range;
            result.detail = std::string(label) + " lies outside the image";
            return false;
        }
        if (std::memcmp(image.data + rva, expected.data(), expected.size()) != 0) {
            result.fault = Fault::prologue_mismatch;
            result.detail = std::string(label) + " prologue does not match";
            return false;
        }
        return true;
    };
    if (!check_prologue(result.build->roster_filter_function_rva, kRosterFilterPrologue,
                        "roster-filter"))
        return result;
    if (!check_prologue(result.build->tab_info_function_rva, kTabInfoPrologue, "tab-info"))
        return result;

    if (!in_range(image.size, result.build->cycle_patch_rva, kCycleContext.size())) {
        result.fault = Fault::out_of_range;
        result.detail = "tab-cycle window lies outside the image";
        return result;
    }
    if (std::memcmp(image.data + result.build->cycle_patch_rva, kCycleContext.data(),
                    kCycleContext.size()) != 0) {
        result.fault = Fault::cycle_context_mismatch;
        result.detail = "tab-cycle window does not match the supported build";
        return result;
    }

    result.ok = true;
    return result;
}

std::vector<SlotPatch> find_pointer_slots(const ImageView &image,
                                          const std::vector<Section> &sections,
                                          std::uint64_t target_address) {
    std::vector<SlotPatch> slots;
    if (image.data == nullptr || target_address == 0)
        return slots;
    for (const auto &section : sections) {
        if (!section.executable() && !section.readable())
            continue;
        const std::uint64_t begin = (static_cast<std::uint64_t>(section.rva) + 7u) & ~7ull;
        const std::uint64_t end = static_cast<std::uint64_t>(section.rva) + section.virtual_size;
        for (std::uint64_t at = begin; at + 8 <= end; at += 8) {
            if (!in_range(image.size, at, 8))
                break;
            if (load_u64(image.data + at) != target_address)
                continue;
            SlotPatch patch;
            patch.image_offset = at;
            patch.rva = static_cast<std::uint32_t>(at);
            patch.original = target_address;
            slots.push_back(patch);
        }
    }
    return slots;
}

Plan make_plan(const ImageView &image, const VerifyResult &verify) {
    Plan plan;
    if (!verify.ok || verify.build == nullptr)
        return plan;

    plan.cycle_rva = verify.build->cycle_patch_rva;
    plan.cycle_original = {kCycleContext[0], kCycleContext[2], kCycleContext[12],
                           kCycleContext[13]};

    plan.roster_filter_slots = find_pointer_slots(
        image, verify.sections, static_cast<std::uint64_t>(image.image_base) +
                                    verify.build->roster_filter_function_rva);
    plan.tab_info_slots = find_pointer_slots(
        image, verify.sections, static_cast<std::uint64_t>(image.image_base) +
                                    verify.build->tab_info_function_rva);
    return plan;
}

bool apply_cycle_patch(std::uint8_t *image, std::size_t size, std::uint32_t cycle_rva,
                       std::string &detail) {
    if (!in_range(size, cycle_rva, kCycleContext.size())) {
        detail = "tab-cycle window lies outside the image";
        return false;
    }
    if (std::memcmp(image + cycle_rva, kCyclePatched.data(), kCyclePatched.size()) == 0)
        return true; // already applied
    if (std::memcmp(image + cycle_rva, kCycleContext.data(), kCycleContext.size()) != 0) {
        detail = "tab-cycle window does not match; nothing patched";
        return false;
    }
    image[cycle_rva + kCyclePatchOffsetA] = kCyclePatched[kCyclePatchOffsetA];
    image[cycle_rva + kCyclePatchOffsetB] = kCyclePatched[kCyclePatchOffsetB];
    return true;
}

bool revert_cycle_patch(std::uint8_t *image, std::size_t size, std::uint32_t cycle_rva,
                        std::string &detail) {
    if (!in_range(size, cycle_rva, kCycleContext.size())) {
        detail = "tab-cycle window lies outside the image";
        return false;
    }
    if (std::memcmp(image + cycle_rva, kCycleContext.data(), kCycleContext.size()) == 0)
        return true; // already original
    if (std::memcmp(image + cycle_rva, kCyclePatched.data(), kCyclePatched.size()) != 0) {
        detail = "tab-cycle window is neither original nor patched; left alone";
        return false;
    }
    image[cycle_rva + kCyclePatchOffsetA] = kCycleContext[kCyclePatchOffsetA];
    image[cycle_rva + kCyclePatchOffsetB] = kCycleContext[kCyclePatchOffsetB];
    return true;
}

} // namespace aurora::showtabs
