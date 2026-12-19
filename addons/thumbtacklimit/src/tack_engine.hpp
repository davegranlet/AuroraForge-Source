#pragma once
// Aurora Forge — ThumbtackLimit offline verification and patch planning.
//
// The whole point of this module is that it is a pure function of a byte buffer.
// The plugin entry point (plugin.cpp) is a thin adapter over it, so every
// decision about "is this the right game build", "where is the anchor" and
// "which bytes get rewritten" can be tested without the game.

#include "tack_config.hpp"
#include "tack_layout.hpp"

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::tacklimit {

struct ImageView {
    const std::uint8_t *data{nullptr};
    std::size_t size{0};
    std::uintptr_t image_base{0}; // runtime base that the RVAs are relative to
};

enum class Fault {
    none,
    too_small,
    not_pe,
    build_mismatch,
    anchor_missing,
    anchor_ambiguous,
    pointer_mismatch,
    out_of_range,
};

const char *fault_name(Fault fault) noexcept;

struct AnchorCheck {
    const char *label{nullptr};
    std::uint32_t declared_rva{0};
    std::uint32_t located_rva{0};
    bool found{false};
    bool relocated{false}; // found by scan, not at the declared RVA
};

// Result of the shape check for the instance-array locator. A candidate is
// accepted on its bytes alone; `verified` says whether the *number* is trusted
// evidence (reference build) or still a candidate (installed build).
struct LocatorCheck {
    const char *label{nullptr};
    std::uint32_t candidate_rva{0};
    std::uint32_t located_rva{0};
    std::uint32_t target_rva{0}; // slot the disp32 resolves to
    bool found{false};
    bool relocated{false};
    bool verified{false}; // false => evidence pending, reported as unverified
};

// Which identity layers apply to the matched build. Layer 1 (pointer non-null)
// is always on; layer 2 is opt-in until the field semantics are confirmed;
// layer 3 only exists for a build with a verified vtable slot.
struct IdentityLayers {
    bool manager_non_null{true};
    bool layout_invariants{identity::kRequireLayoutInvariants};
    bool vtable_slot{false};
};

struct VerifyResult {
    Fault fault{Fault::none};
    bool ok{false};
    bool build_ok{false};
    const char *build_label{nullptr};
    std::uint32_t time_date_stamp{0};
    std::uint32_t size_of_image{0};
    std::vector<AnchorCheck> anchors;
    LocatorCheck locator;
    IdentityLayers identity;
    std::string detail;
    std::string notes; // non-fatal observations (unverified layers, ...)
};

struct PatchTarget {
    std::uint32_t offset{0};            // byte offset inside the manager object
    std::array<std::uint8_t, 4> bytes{}; // little-endian IEEE-754 float
    const char *label{nullptr};
};

struct PatchPlan {
    std::uint32_t capacity{kStockCapacity};
    std::vector<PatchTarget> pours;

    std::size_t bytes_written() const { return pours.size() * 4; }
};

// Locates one code anchor. Checks the declared RVA first. If that fails and
// `allow_scan` is set, searches the image for a unique occurrence. Returns
// false and sets `fault` on missing / ambiguous.
bool locate_anchor(const ImageView &image, const CodeAnchor &anchor, bool allow_scan,
                   AnchorCheck &out, Fault &fault, std::string &detail);

// Shape check for the instance-array locator. Accepts the candidate when the
// 6-byte shape is there AND its disp32 resolves to an in-image slot. With
// `allow_scan`, a moved locator is accepted only if exactly one hit has a
// resolving disp32; two or more is `anchor_ambiguous` and zero is
// `anchor_missing`.
bool check_locator(const ImageView &image, const LocatorAnchor &locator, bool allow_scan,
                   LocatorCheck &out, Fault &fault, std::string &detail);

// Layered identity check of a live manager object (not of the image). The
// caller guarantees the bytes are readable. Returns false with `detail` set
// when a required layer fails. Layout invariants are only examined when
// `require_layout_invariants` is true (default: identity::kRequireLayoutInvariants).
struct FieldCheck {
    const char *label{nullptr};
    std::uint32_t offset{0};
    std::uint32_t expected{0};
    std::uint32_t actual{0};
    bool ok{false};
};

struct IdentityReport {
    bool ok{false};
    bool manager_non_null{false};
    bool layout_checked{false};
    std::vector<FieldCheck> fields;
    std::string detail;
};

IdentityReport check_manager_identity(const std::uint8_t *manager, std::size_t size,
                                      bool require_layout_invariants =
                                          identity::kRequireLayoutInvariants,
                                      std::uint32_t expected_capacity = kStockCapacity);

// Full build gate: PE header fields, the matched build's code anchors, the
// locator shape and the identity layers that are enabled for that build. An
// unknown build is rejected exactly as before.
VerifyResult verify_image(const ImageView &image, bool allow_scan);

// Computes the concrete writes for a configuration. Nothing is written here.
PatchPlan make_plan(const Config &config);

// Applies the plan to a manager-object buffer. Values already equal to the
// requested value are skipped, so repeated calls are idempotent (this mirrors
// the reference's read-compare-write behaviour). Returns the number of 4-byte
// fields rewritten, or -1 with `detail` set when a target is out of range.
int apply_plan(std::uint8_t *object, std::size_t object_size, const PatchPlan &plan,
               std::string &detail);

// ---------------------------------------------------------------------------
// World capacity above the stock 8192.
//
// The game stamps the tack capacity - and the three buffer sizes that scale
// with it - as immediates in code. The reference instead rebuilds four
// descriptors with `element count * stride`; the observable result is the same:
// buffers sized for the requested capacity. We patch the immediates, which is
// testable offline, and keep the manager mirrors in step at runtime.
// ---------------------------------------------------------------------------
struct CapacityPatch {
    std::uint32_t rva;          // location of the 32-bit immediate
    std::uint32_t stock_value;  // value present on an unmodified install
    std::uint32_t scaled_value; // value to write for the requested capacity
};

// Returns the patch list for a requested capacity, or an empty list when the
// capacity is stock or outside the supported range. Pure function.
std::vector<CapacityPatch> capacity_patches(std::uint32_t capacity);

// Applies the patches to a mapped image. Fails closed: if any site does not hold
// its stock value, nothing is written and `detail` explains why.
bool apply_capacity_patches(std::uint8_t *image_base, std::size_t image_size,
                            const std::vector<CapacityPatch> &patches,
                            const std::vector<std::uint8_t> &stock_bytes,
                            std::string &detail);

// ---------------------------------------------------------------------------
// Wrapper descriptor matcher (the reference's own identification rule).
//
// The reference recognises a tack buffer by its descriptor: size 0x1A0000 for
// the instance buffer (8192 * 0xD0) and stride 0xD0, with type bytes at +0x19
// and +0x1C. The matcher scans a descriptor block for that size/stride pair so
// the same rule identifies the buffer regardless of struct padding.
// ---------------------------------------------------------------------------
struct DescriptorMatch {
    bool matched{false};
    std::uint32_t size_offset{0};
    std::uint32_t stride_offset{0};
    std::uint32_t size_value{0};
    std::uint32_t stride_value{0};
    std::uint8_t type_19{0};
    std::uint8_t type_1c{0};
};

// `expected_size` is the stock size (0x1A0000) or the already-raised size.
DescriptorMatch match_tack_descriptor(const std::uint8_t *descriptor,
                                      std::size_t size,
                                      std::uint32_t expected_size = 0x1A0000u,
                                      std::uint32_t expected_stride = 0xD0u);

} // namespace aurora::tacklimit
