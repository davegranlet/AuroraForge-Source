// Aurora Forge — the CakeHook third-party plug-in framework contract.
//
// Everything here is a description of an observed *external* ABI, expressed in
// our own terms so Aurora can recognise, validate and refuse it safely. No code
// from the reference binaries is reproduced.
//
// Shape (measured 2026-11-09, see ../SPEC.md Part A):
//   * the rendezvous module is a proxy DLL named "dinput8.dll" loaded into the
//     game process;
//   * it exports a tiny setter/getter pair around ONE process-wide pointer:
//         void  setGlobalCKGuiLink(void* context);
//         void* getGlobalCKGuiLink(void);
//   * the pointee may be a versioned link header: 8-byte tag, u32 version,
//     u32 reserved, then the API bundle pointer at +0x10.  Older producers put
//     the bundle at +0x3B0 with no valid tag, which consumers accept as a
//     legacy fallback.
//   * a newer, preferred export returns the bundle directly:
//         void* getGlobalModMenuApiV3(void);
//   * the bundle itself is only accepted when its leading u32 is >= 4 and the
//     two pointers at +0x40 and +0x48 are non-null.
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>

namespace aurora::cakehook {

// --- observed constants -----------------------------------------------------

inline constexpr char kRendezvousModule[] = "dinput8.dll";
inline constexpr char kExportLinkGetter[] = "getGlobalCKGuiLink";
inline constexpr char kExportLinkSetter[] = "setGlobalCKGuiLink";
inline constexpr char kExportBundleGetter[] = "getGlobalModMenuApiV3";

// Tag bytes as they appear in memory (reading the qword little-endian gives
// 0x434B4C4E4B563031). Written out byte-wise so there is no endian ambiguity.
inline constexpr std::uint8_t kLinkTag[8] = {0x31, 0x30, 0x56, 0x4B, 0x4E, 0x4C, 0x4B, 0x43};
inline constexpr std::uint32_t kLinkVersion = 1;

inline constexpr std::size_t kLinkTagOffset = 0x00;
inline constexpr std::size_t kLinkVersionOffset = 0x08;
inline constexpr std::size_t kLinkBundleOffset = 0x10;   // tag-validated layout
inline constexpr std::size_t kLinkLegacyBundleOffset = 0x3B0; // untagged layout
inline constexpr std::size_t kLinkMinBytes = 0x18;

inline constexpr std::uint32_t kBundleMinVersion = 4;
inline constexpr std::size_t kBundlePointerA = 0x40;
inline constexpr std::size_t kBundlePointerB = 0x48;

// Producer side (what a plug-in such as the menu publishes). The host keeps a
// process-wide registry and refuses a second owner, so publication is also the
// single-instance lock for the whole framework.
inline constexpr char kExportBundlePublisher[] = "publishGlobalCakeHookHostApiBundleV1";
inline constexpr char kExportModMenuSetter[] = "setGlobalModMenuApiV3";
inline constexpr char kExportGraphicsSetter[] = "setGlobalCakeHookGraphicsApiV4";

inline constexpr std::uint32_t kPublishVersion = 0x40;
inline constexpr std::size_t kPublishOwnerOffset = 0x04;
inline constexpr std::size_t kPublishApiOffset = 0x08;
inline constexpr std::size_t kPublishGraphicsOffset = 0x10;
inline constexpr std::size_t kPublishMinBytes = 0x18;

// --- validation -------------------------------------------------------------

enum class LinkVerdict : std::uint8_t {
    Ok = 0,
    TooShort,
    BadTag,
    BadVersion,
    NullBundle,
};

const char *describe(LinkVerdict verdict);

struct LinkView {
    LinkVerdict verdict = LinkVerdict::TooShort;
    bool legacy_layout = false;      // tag invalid, fell back to the +0x3B0 slot
    std::uint64_t bundle = 0;        // non-zero only when verdict == Ok
};

// Validates a copy of the bytes returned by getGlobalCKGuiLink(). Never
// dereferences; the caller supplies a bounded snapshot.
LinkView validate_link(const std::uint8_t *bytes, std::size_t size);

enum class BundleVerdict : std::uint8_t {
    Ok = 0,
    TooShort,
    UnsupportedVersion,
    MissingPointer,
};

const char *describe(BundleVerdict verdict);

struct BundleView {
    BundleVerdict verdict = BundleVerdict::TooShort;
    std::uint32_t version = 0;
    std::uint64_t first_pointer = 0;
    std::uint64_t second_pointer = 0;
};

// Validates a bounded snapshot of the API bundle.
BundleView validate_bundle(const std::uint8_t *bytes, std::size_t size);

// --- resolution -------------------------------------------------------------

// Abstract view of one module's export table. Aurora never calls a third-party
// export for real in this tool; the interface exists so the resolution order is
// testable and so a future runtime plug-in can plug in its own accessor.
class ExportSource {
public:
    virtual ~ExportSource() = default;
    virtual bool has(const char *name) const = 0;
    // Returns the pointer the export produced when invoked, or 0. The caller
    // is responsible for the bounded snapshot it then hands to the validators.
    virtual std::uint64_t resolve(const char *name) const = 0;
};

struct Resolution {
    enum class Via : std::uint8_t { None, BundleExport, LinkExport, LegacyLink };
    Via via = Via::None;
    std::string export_used;
    std::uint64_t module_base = 0;
    std::string note;
    bool ok() const { return via != Via::None; }
};

// Applies the observed precedence: bundle export first, then the tagged link,
// then the untagged legacy slot. `link_snapshot` is the bounded copy of the
// link object (may be empty when only the bundle export is used).
Resolution resolve_api(const ExportSource &module, std::uint64_t module_base,
                       const std::uint8_t *link_snapshot, std::size_t link_size);

// --- publication (producer side) -------------------------------------------

enum class PublishVerdict : std::uint8_t {
    Ok = 0,
    TooShort,
    UnsupportedVersion,
    MissingInterface,
};

const char *describe(PublishVerdict verdict);

struct PublishView {
    PublishVerdict verdict = PublishVerdict::TooShort;
    std::uint32_t version = 0;
    std::uint32_t owner = 0;
    std::uint64_t api = 0;
    std::uint64_t graphics = 0;
};

// Validates a bounded snapshot of the structure passed to the publisher.
PublishView validate_publish(const std::uint8_t *bytes, std::size_t size);

// The publisher's return code is the framework's single-instance lock: zero
// means "you own the process", anything else means another producer is present.
enum class PublishOutcome : std::uint8_t { Published = 0, AlreadyOwned = 1 };

PublishOutcome interpret_publish_result(int result);

// Which publication route a host module offers, in the order a producer tries
// them. `None` means the module cannot host a producer at all.
enum class PublishRoute : std::uint8_t { None, BundlePublisher, LegacySetters, Hybrid };

PublishRoute publication_route(const ExportSource &module);

// Human-readable contract description, used by the CLI and by SPEC tooling.
std::string contract_report();

} // namespace aurora::cakehook
