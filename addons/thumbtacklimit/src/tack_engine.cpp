#include "tack_engine.hpp"

#include <cstdio>
#include <cstring>
#include <vector>

namespace aurora::tacklimit {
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
std::array<std::uint8_t, 4> float_bytes(double value) {
    const float narrowed = static_cast<float>(value);
    std::array<std::uint8_t, 4> out{};
    std::memcpy(out.data(), &narrowed, sizeof(narrowed));
    return out;
}
std::string hex32(std::uint32_t value) {
    char buffer[16];
    std::snprintf(buffer, sizeof(buffer), "0x%08X", value);
    return buffer;
}

} // namespace

const char *fault_name(Fault fault) noexcept {
    switch (fault) {
    case Fault::none: return "none";
    case Fault::too_small: return "image-too-small";
    case Fault::not_pe: return "not-a-pe-image";
    case Fault::build_mismatch: return "unsupported-game-build";
    case Fault::anchor_missing: return "anchor-not-found";
    case Fault::anchor_ambiguous: return "anchor-ambiguous";
    case Fault::pointer_mismatch: return "pointer-anchor-mismatch";
    case Fault::out_of_range: return "target-out-of-range";
    }
    return "unknown";
}

bool locate_anchor(const ImageView &image, const CodeAnchor &anchor, bool allow_scan,
                   AnchorCheck &out, Fault &fault, std::string &detail) {
    out.label = anchor.label;
    out.declared_rva = anchor.rva;
    out.located_rva = 0;
    out.found = false;
    out.relocated = false;

    const std::size_t length = anchor.length;
    if (length == 0 || length > anchor.bytes.size()) {
        fault = Fault::anchor_missing;
        detail = std::string("anchor '") + anchor.label + "' has an invalid length";
        return false;
    }
    if (image.data == nullptr || image.size < length) {
        fault = Fault::too_small;
        detail = "image buffer is smaller than one anchor";
        return false;
    }

    if (static_cast<std::size_t>(anchor.rva) + length <= image.size &&
        std::memcmp(image.data + anchor.rva, anchor.bytes.data(), length) == 0) {
        out.found = true;
        out.located_rva = anchor.rva;
        return true;
    }

    if (!allow_scan) {
        fault = Fault::anchor_missing;
        detail = std::string("anchor '") + anchor.label + "' does not match at its declared RVA";
        return false;
    }

    // Unique-occurrence scan. Anchors begin with a distinctive prologue byte, so
    // a memchr-driven scan is cheap even on a 78 MiB image.
    const std::uint8_t first = anchor.bytes[0];
    const std::uint8_t *const begin = image.data;
    const std::uint8_t *const limit = image.data + (image.size - length);
    std::size_t hits = 0;
    std::size_t hit_offset = 0;
    for (const std::uint8_t *p = begin; p <= limit;) {
        const void *found = std::memchr(p, first, static_cast<std::size_t>(limit - p) + 1);
        if (found == nullptr)
            break;
        const auto *candidate = static_cast<const std::uint8_t *>(found);
        if (std::memcmp(candidate, anchor.bytes.data(), length) == 0) {
            ++hits;
            hit_offset = static_cast<std::size_t>(candidate - begin);
            if (hits > 1)
                break;
        }
        p = candidate + 1;
    }

    if (hits == 1) {
        out.found = true;
        out.relocated = true;
        out.located_rva = static_cast<std::uint32_t>(hit_offset);
        return true;
    }
    if (hits == 0) {
        fault = Fault::anchor_missing;
        detail = std::string("anchor '") + anchor.label + "' does not occur in the image";
        return false;
    }
    fault = Fault::anchor_ambiguous;
    detail = std::string("anchor '") + anchor.label + "' occurs more than once; refusing to guess";
    return false;
}

bool check_locator(const ImageView &image, const LocatorAnchor &locator, bool allow_scan,
                   LocatorCheck &out, Fault &fault, std::string &detail) {
    out.label = locator.label;
    out.candidate_rva = locator.candidate_rva;
    out.located_rva = 0;
    out.target_rva = 0;
    out.found = false;
    out.relocated = false;
    out.verified = locator.verified;

    if (image.data == nullptr || image.size < kLocatorInstructionLength) {
        fault = Fault::too_small;
        detail = "image buffer is smaller than the locator instruction";
        return false;
    }

    // A hit counts only when both halves of the criterion hold: the shape bytes
    // are present AND the disp32 resolves to a slot inside the image.
    auto hit_at = [&image, &locator](std::size_t offset, std::uint32_t &slot) -> bool {
        if (offset + kLocatorInstructionLength > image.size)
            return false;
        if (std::memcmp(image.data + offset, locator.shape.data(), locator.shape.size()) != 0)
            return false;
        const auto disp =
            static_cast<std::int32_t>(load_u32(image.data + offset + kLocatorShapeLength));
        const std::int64_t resolved = static_cast<std::int64_t>(offset) +
                                      kLocatorInstructionLength + disp;
        // The slot must be a valid dword inside the image.
        if (resolved < 0 || resolved + 4 > static_cast<std::int64_t>(image.size))
            return false;
        slot = static_cast<std::uint32_t>(resolved);
        return true;
    };

    std::uint32_t slot = 0;
    if (hit_at(locator.candidate_rva, slot)) {
        out.found = true;
        out.located_rva = locator.candidate_rva;
        out.target_rva = slot;
        return true;
    }

    const bool shape_present =
        static_cast<std::size_t>(locator.candidate_rva) + kLocatorShapeLength <= image.size &&
        std::memcmp(image.data + locator.candidate_rva, locator.shape.data(),
                    locator.shape.size()) == 0;

    if (!allow_scan) {
        fault = Fault::anchor_missing;
        detail = std::string("locator '") + locator.label + "' " +
                 (shape_present ? "has the shape at its candidate RVA but the disp32 does not "
                                  "resolve to a slot inside the image"
                                : "does not have the expected shape at its candidate RVA");
        return false;
    }

    // Scan: only hits with a resolving disp32 are candidates, otherwise every
    // `mov rcx,[rip+disp32]` in the image would defeat the uniqueness test.
    const std::size_t last = image.size - kLocatorInstructionLength;
    std::size_t hits = 0;
    std::size_t hit_offset = 0;
    std::uint32_t hit_slot = 0;
    for (std::size_t offset = 0; offset <= last; ++offset) {
        std::uint32_t candidate_slot = 0;
        if (image.data[offset] != locator.shape[0])
            continue;
        if (!hit_at(offset, candidate_slot))
            continue;
        ++hits;
        hit_offset = offset;
        hit_slot = candidate_slot;
        if (hits > 1)
            break;
    }

    if (hits == 1) {
        out.found = true;
        out.relocated = true;
        out.located_rva = static_cast<std::uint32_t>(hit_offset);
        out.target_rva = hit_slot;
        return true;
    }
    if (hits == 0) {
        fault = Fault::anchor_missing;
        detail = std::string("locator '") + locator.label + "' does not occur in the image";
        return false;
    }
    fault = Fault::anchor_ambiguous;
    detail = std::string("locator '") + locator.label +
             "' matches more than once; refusing to guess";
    return false;
}

IdentityReport check_manager_identity(const std::uint8_t *manager, std::size_t size,
                                      bool require_layout_invariants,
                                      std::uint32_t expected_capacity) {
    IdentityReport report;

    // Layer 1: the manager pointer must exist and address the field we read.
    if (manager == nullptr || size < 4) {
        report.detail = "manager pointer is null (object not constructed yet)";
        return report;
    }
    report.manager_non_null = true;

    // Layer 2: field invariants. Only meaningful once the field semantics are
    // confirmed for this build, so it is opt-in (identity::kRequireLayoutInvariants).
    if (!require_layout_invariants) {
        report.ok = true;
        report.detail = "manager pointer non-null (layout invariants not required for this build)";
        return report;
    }

    report.layout_checked = true;
    bool ok = true;
    // Capacity-dependent invariants: the three mirrors hold the configured
    // capacity and 0x393C holds capacity * 0xD0, so a raised capacity verifies
    // against the same relationship the stock layout uses.
    const std::array<identity::Field, 4> invariants{{
        {0x00E4u, expected_capacity, "[mgr+0xE4] == capacity (record 0 mirror)"},
        {0x0F14u, expected_capacity, "[mgr+0xF14] == capacity (record 1 mirror)"},
        {0x1D44u, expected_capacity, "[mgr+0x1D44] == capacity (record 2 mirror)"},
        {0x393Cu, expected_capacity * manager::kInstanceStride,
         "[mgr+0x393C] == capacity*0xD0"},
    }};
    for (const auto &field : invariants) {
        FieldCheck check;
        check.label = field.label;
        check.offset = field.offset;
        check.expected = field.expected;
        const std::size_t end = static_cast<std::size_t>(field.offset) + 4;
        if (end <= size) {
            check.actual = load_u32(manager + field.offset);
            check.ok = check.actual == field.expected;
        }
        ok = ok && check.ok;
        report.fields.push_back(check);
    }
    report.ok = ok;
    report.detail = ok ? "manager identity confirmed (pointer + layout invariants)"
                       : "manager layout invariants do not hold";
    return report;
}

VerifyResult verify_image(const ImageView &image, bool allow_scan) {
    VerifyResult result;

    if (image.data == nullptr || image.size < 0x100) {
        result.fault = Fault::too_small;
        result.detail = "image buffer is too small to hold a PE header";
        return result;
    }
    if (image.data[0] != 'M' || image.data[1] != 'Z') {
        result.fault = Fault::not_pe;
        result.detail = "image does not start with an MZ signature";
        return result;
    }
    const std::uint32_t e_lfanew = load_u32(image.data + 0x3C);
    if (e_lfanew < 0x40 || static_cast<std::size_t>(e_lfanew) + 0x58 > image.size) {
        result.fault = Fault::not_pe;
        result.detail = "PE header offset is outside the image";
        return result;
    }
    const std::uint8_t *nt = image.data + e_lfanew;
    if (nt[0] != 'P' || nt[1] != 'E' || nt[2] != 0 || nt[3] != 0) {
        result.fault = Fault::not_pe;
        result.detail = "image has no PE signature";
        return result;
    }

    // IMAGE_FILE_HEADER.TimeDateStamp is at NT + 8.
    result.time_date_stamp = load_u32(nt + 8);
    // IMAGE_OPTIONAL_HEADER32/64.SizeOfImage is at NT + 24 + 56 == NT + 0x50
    // for both PE32 and PE32+, so no magic-specific branch is needed.
    result.size_of_image = load_u32(nt + 0x50);

    // Sanity: the optional-header magic must be PE32+ (0x20B) for this target.
    const std::uint16_t optional_magic = load_u16(nt + 24);
    if (optional_magic != 0x20B) {
        result.fault = Fault::not_pe;
        result.detail = "game image is not PE32+";
        return result;
    }

    // Build gate: any listed build is accepted; an unknown one is rejected with
    // the same fault as before.
    const BuildGate *gate = match_build(result.time_date_stamp, result.size_of_image);
    result.build_ok = gate != nullptr;
    if (!result.build_ok) {
        result.fault = Fault::build_mismatch;
        result.detail = "PE TimeDateStamp " + hex32(result.time_date_stamp) +
                        " / SizeOfImage " + hex32(result.size_of_image) +
                        " is not a supported build";
        return result;
    }
    result.build_label = gate->label;

    if (image.size < result.size_of_image) {
        result.fault = Fault::too_small;
        result.detail = "buffer is smaller than the image's own SizeOfImage";
        return result;
    }

    const BuildAnchors *set = anchors_for(result.time_date_stamp);
    if (set == nullptr) {
        // Unreachable while kSupportedBuilds and kAnchorSets agree; kept so a
        // half-filled table fails closed instead of skipping verification.
        result.fault = Fault::build_mismatch;
        result.detail = std::string("build '") + gate->label + "' has no anchor set";
        return result;
    }

    for (const auto &anchor : set->anchors) {
        AnchorCheck check;
        Fault fault = Fault::none;
        std::string detail;
        if (!locate_anchor(image, anchor, allow_scan, check, fault, detail)) {
            result.anchors.push_back(check);
            result.fault = fault;
            result.detail = detail;
            return result;
        }
        result.anchors.push_back(check);
    }

    // Locator: shape-checked, and non-fatal while it is unverified. A candidate
    // that fails the shape test is reported in `notes`; it is not a reason to
    // disable a build whose four code anchors did match.
    const LocatorAnchor *locator = locator_for(result.time_date_stamp);
    result.locator.label = locator != nullptr ? locator->label : nullptr;
    result.locator.candidate_rva = locator != nullptr ? locator->candidate_rva : 0;
    if (locator != nullptr) {
        LocatorCheck check;
        Fault fault = Fault::none;
        std::string detail;
        if (check_locator(image, *locator, allow_scan, check, fault, detail)) {
            result.locator = check;
            result.notes += std::string("locator '") + check.label + "' shape match at " +
                            hex32(check.located_rva) + " -> slot " + hex32(check.target_rva) +
                            (check.relocated ? " (relocated)" : "") +
                            (check.verified ? "" : " [UNVERIFIED candidate]");
        } else {
            result.locator = check;
            result.notes += std::string("locator '") + locator->label + "': " + detail +
                            (locator->verified ? "" : " [UNVERIFIED candidate]");
        }
    }

    // Identity layers. The vtable slot is only an anchor on builds where it is
    // verified; elsewhere identity rests on the runtime manager-pointer layer.
    const PointerAnchor *pointer = pointer_anchor_for(result.time_date_stamp);
    result.identity.vtable_slot = pointer != nullptr && pointer->verified;
    if (pointer == nullptr || !pointer->verified) {
        result.notes += "identity: no verified vtable slot for this build; identity is the "
                        "manager pointer layer";
    } else {
        AnchorCheck check;
        check.label = pointer->label;
        check.declared_rva = pointer->slot_rva;
        if (static_cast<std::size_t>(pointer->slot_rva) + 8 > image.size) {
            result.anchors.push_back(check);
            result.fault = Fault::out_of_range;
            result.detail = "pointer anchor lies outside the image";
            return result;
        }
        const std::uint64_t stored = load_u64(image.data + pointer->slot_rva);
        const std::uint64_t expected =
            static_cast<std::uint64_t>(image.image_base) + pointer->expected_target_rva;
        if (stored != expected) {
            result.anchors.push_back(check);
            result.fault = Fault::pointer_mismatch;
            result.detail = std::string("pointer anchor '") + pointer->label +
                            "' does not hold the expected target";
            return result;
        }
        check.found = true;
        check.located_rva = pointer->slot_rva;
        result.anchors.push_back(check);
    }

    result.ok = true;
    return result;
}

PatchPlan make_plan(const Config &config) {
    PatchPlan plan;
    plan.capacity = config.effective_capacity;

    if (!config.pour.enabled)
        return plan;

    auto value_for = [&config](Tuning tuning) -> double {
        switch (tuning) {
        case Tuning::SpreadHorizontal: return config.pour.spread_horizontal;
        case Tuning::SpreadVertical: return config.pour.spread_vertical;
        case Tuning::VelocitySpreadHorizontal: return config.pour.velocity_spread_horizontal;
        case Tuning::VelocitySpreadVertical: return config.pour.velocity_spread_vertical;
        case Tuning::BounceMin: return config.pour.bounce_min;
        case Tuning::BounceMax: return config.pour.bounce_max;
        case Tuning::SettleSpeed: return config.pour.settle_speed;
        }
        return 0.0;
    };

    plan.pours.reserve(manager::kPourRecordCount * kPourSlots.size());
    for (std::uint32_t record = 0; record < manager::kPourRecordCount; ++record) {
        const std::uint32_t record_base =
            manager::kFirstPourRecord + record * manager::kPourRecordStride;
        for (const auto &slot : kPourSlots) {
            const std::int64_t offset = static_cast<std::int64_t>(record_base) + slot.offset;
            if (offset < 0 || offset > 0x7FFFFFFF)
                continue; // layout is a compile-time constant; unreachable in practice
            PatchTarget target;
            target.offset = static_cast<std::uint32_t>(offset);
            target.bytes = float_bytes(value_for(slot.tuning));
            target.label = slot.label;
            plan.pours.push_back(target);
        }
    }
    return plan;
}

int apply_plan(std::uint8_t *object, std::size_t object_size, const PatchPlan &plan,
               std::string &detail) {
    int rewritten = 0;
    for (const auto &target : plan.pours) {
        if (static_cast<std::size_t>(target.offset) + 4 > object_size) {
            detail = std::string("field '") + (target.label ? target.label : "?") +
                     "' lies outside the manager object";
            return -1;
        }
        std::uint8_t *at = object + target.offset;
        if (std::memcmp(at, target.bytes.data(), 4) == 0)
            continue; // already applied
        std::memcpy(at, target.bytes.data(), 4);
        ++rewritten;
    }
    return rewritten;
}

// ---------------------------------------------------------------------------
// Capacity sites (build 0x6AD18546). Each entry is the RVA of a 32-bit immediate
// stamped by the game, its stock value, and the multiple of the element count it
// encodes (0x2000 capacity, 0x258000 = 8192*300, 0x1C20000 = 8192*3600,
// 0x1A0000 = 8192*0xD0).
// ---------------------------------------------------------------------------
namespace {

struct CapacitySite {
    std::uint32_t rva;
    std::uint32_t stock_value;
    std::uint32_t elements;  // multiplier applied to the requested capacity
};

constexpr CapacitySite kCapacitySites[] = {
    {0x18BE149u, 0x2000u, 1u},      // capacity mirror, record 0
    {0x18BE237u, 0x2000u, 1u},      // capacity mirror, record 1
    {0x18BE325u, 0x2000u, 1u},      // capacity mirror, record 2
    {0x18C1341u, 0x2000u, 1u},      // descriptor-builder stamp
    {0x18BE1DFu, 0x258000u, 300u},  // count buffer, record 0
    {0x18BE2CDu, 0x258000u, 300u},  // record 1
    {0x18BE3BBu, 0x258000u, 300u},  // record 2
    {0x18C0C0Du, 0x258000u, 300u},  // descriptor builder
    {0x18C0C36u, 0x258000u, 300u},  // descriptor builder
    {0x18C0920u, 0x1C20000u, 3600u}, // element buffer
    {0x18C0B84u, 0x1C20000u, 3600u}, // element buffer
    {0x18C34F1u, 0x1A0000u, 208u},   // instance buffer (0xD0 stride)
};

constexpr std::uint32_t kMaxSupportedCapacity = 0x10000u;

} // namespace

std::vector<CapacityPatch> capacity_patches(std::uint32_t capacity) {
    std::vector<CapacityPatch> patches;
    if (capacity <= kStockCapacity || capacity > kMaxSupportedCapacity)
        return patches;
    for (const CapacitySite &site : kCapacitySites) {
        const std::uint64_t scaled =
            static_cast<std::uint64_t>(capacity) * site.elements;
        if (scaled > 0xFFFFFFFFull)
            return {};
        patches.push_back({site.rva, site.stock_value,
                           static_cast<std::uint32_t>(scaled)});
    }
    return patches;
}

bool apply_capacity_patches(std::uint8_t *image_base, std::size_t image_size,
                            const std::vector<CapacityPatch> &patches,
                            const std::vector<std::uint8_t> &stock_bytes,
                            std::string &detail) {
    if (patches.empty()) {
        detail = "no capacity patches requested";
        return false;
    }
    // Pass 1: verify every site still holds its stock value. The stored RVA is
    // the instruction start; the immediate sits a few bytes in, so scan the
    // instruction window rather than assuming an offset.
    std::vector<std::size_t> immediate_offsets(patches.size(), 0);
    for (std::size_t i = 0; i < patches.size(); ++i) {
        const CapacityPatch &patch = patches[i];
        if (i < stock_bytes.size() && stock_bytes[i] == 0)
            continue;  // caller explicitly skipped this site
        if (static_cast<std::size_t>(patch.rva) + 12 > image_size) {
            detail = "capacity site outside the image";
            return false;
        }
        bool found = false;
        for (std::size_t offset = 0; offset + 4 <= 12; ++offset) {
            std::uint32_t current = 0;
            std::memcpy(&current, image_base + patch.rva + offset, sizeof(current));
            if (current == patch.stock_value) {
                immediate_offsets[i] = offset;
                found = true;
                break;
            }
        }
        if (!found) {
            char buffer[96];
            std::snprintf(buffer, sizeof(buffer),
                          "capacity site 0x%X does not hold its stock value 0x%X",
                          patch.rva, patch.stock_value);
            detail = buffer;
            return false;
        }
    }
    // Pass 2: write.
    for (std::size_t i = 0; i < patches.size(); ++i) {
        const CapacityPatch &patch = patches[i];
        std::memcpy(image_base + patch.rva + immediate_offsets[i], &patch.scaled_value,
                    sizeof(patch.scaled_value));
    }
    detail = "capacity patches applied";
    return true;
}

DescriptorMatch match_tack_descriptor(const std::uint8_t *descriptor,
                                      std::size_t size,
                                      std::uint32_t expected_size,
                                      std::uint32_t expected_stride) {
    DescriptorMatch match;
    if (descriptor == nullptr || size < 0x24)
        return match;
    // Find the size and stride as an adjacent pair anywhere in the block: the
    // reference's own rule is "size 0x1A0000, stride 0xD0", not a fixed offset.
    for (std::uint32_t offset = 0; offset + 8 <= size && offset + 8 <= 0x40; offset += 4) {
        std::uint32_t a = 0;
        std::uint32_t b = 0;
        std::memcpy(&a, descriptor + offset, sizeof(a));
        std::memcpy(&b, descriptor + offset + 4, sizeof(b));
        if (a == expected_size && b == expected_stride) {
            match.matched = true;
            match.size_offset = offset;
            match.stride_offset = offset + 4;
            match.size_value = a;
            match.stride_value = b;
            if (size > 0x1d) {
                match.type_19 = descriptor[0x19];
                match.type_1c = descriptor[0x1c];
            }
            return match;
        }
    }
    return match;
}

} // namespace aurora::tacklimit
