#include "framework_contract.hpp"

#include <cstdio>
#include <cstring>
#include <sstream>

namespace aurora::cakehook {
namespace {

std::uint32_t read_u32(const std::uint8_t *bytes) {
    return static_cast<std::uint32_t>(bytes[0]) | (static_cast<std::uint32_t>(bytes[1]) << 8) |
           (static_cast<std::uint32_t>(bytes[2]) << 16) | (static_cast<std::uint32_t>(bytes[3]) << 24);
}

std::uint64_t read_u64(const std::uint8_t *bytes) {
    std::uint64_t value = 0;
    for (int index = 7; index >= 0; --index) value = (value << 8) | bytes[index];
    return value;
}

bool has_bytes(std::size_t size, std::size_t offset, std::size_t count) {
    return offset <= size && count <= size - offset;
}

} // namespace

const char *describe(LinkVerdict verdict) {
    switch (verdict) {
    case LinkVerdict::Ok: return "valid";
    case LinkVerdict::TooShort: return "link object is shorter than the header";
    case LinkVerdict::BadTag: return "link tag does not match";
    case LinkVerdict::BadVersion: return "unsupported link version";
    case LinkVerdict::NullBundle: return "link carries a null API bundle";
    }
    return "unknown";
}

const char *describe(BundleVerdict verdict) {
    switch (verdict) {
    case BundleVerdict::Ok: return "valid";
    case BundleVerdict::TooShort: return "bundle is shorter than the required fields";
    case BundleVerdict::UnsupportedVersion: return "bundle version is below 4";
    case BundleVerdict::MissingPointer: return "bundle is missing a required pointer";
    }
    return "unknown";
}

LinkView validate_link(const std::uint8_t *bytes, std::size_t size) {
    LinkView view;
    if (bytes == nullptr || !has_bytes(size, kLinkTagOffset, kLinkMinBytes)) {
        view.verdict = LinkVerdict::TooShort;
        return view;
    }
    const bool tag_matches = std::memcmp(bytes + kLinkTagOffset, kLinkTag, sizeof(kLinkTag)) == 0;
    if (tag_matches) {
        view.verdict = LinkVerdict::BadVersion;
        const std::uint32_t version = read_u32(bytes + kLinkVersionOffset);
        if (version != kLinkVersion) return view;
        if (!has_bytes(size, kLinkBundleOffset, 8)) {
            view.verdict = LinkVerdict::TooShort;
            return view;
        }
        const std::uint64_t bundle = read_u64(bytes + kLinkBundleOffset);
        if (bundle == 0) {
            view.verdict = LinkVerdict::NullBundle;
            return view;
        }
        view.verdict = LinkVerdict::Ok;
        view.bundle = bundle;
        return view;
    }

    // Untagged producer: the reference consumer accepts a plausibility-checked
    // pointer from a fixed legacy offset instead of failing outright.
    view.verdict = LinkVerdict::BadTag;
    if (!has_bytes(size, kLinkLegacyBundleOffset, 8)) return view;
    const std::uint64_t legacy = read_u64(bytes + kLinkLegacyBundleOffset);
    if (legacy == 0) return view;
    view.verdict = LinkVerdict::Ok;
    view.legacy_layout = true;
    view.bundle = legacy;
    return view;
}

BundleView validate_bundle(const std::uint8_t *bytes, std::size_t size) {
    BundleView view;
    if (bytes == nullptr || !has_bytes(size, 0, kBundlePointerB + 8)) {
        view.verdict = BundleVerdict::TooShort;
        return view;
    }
    view.version = read_u32(bytes);
    view.first_pointer = read_u64(bytes + kBundlePointerA);
    view.second_pointer = read_u64(bytes + kBundlePointerB);
    if (view.version < kBundleMinVersion) {
        view.verdict = BundleVerdict::UnsupportedVersion;
        return view;
    }
    if (view.first_pointer == 0 || view.second_pointer == 0) {
        view.verdict = BundleVerdict::MissingPointer;
        return view;
    }
    view.verdict = BundleVerdict::Ok;
    return view;
}

Resolution resolve_api(const ExportSource &module, std::uint64_t module_base,
                       const std::uint8_t *link_snapshot, std::size_t link_size) {
    Resolution resolution;
    resolution.module_base = module_base;

    if (module.has(kExportBundleGetter)) {
        const std::uint64_t bundle = module.resolve(kExportBundleGetter);
        if (bundle != 0) {
            resolution.via = Resolution::Via::BundleExport;
            resolution.export_used = kExportBundleGetter;
            resolution.note = "preferred versioned bundle export answered";
            return resolution;
        }
        resolution.note = "bundle export exists but returned null; falling back to the link";
    }

    if (!module.has(kExportLinkGetter)) {
        resolution.note = "rendezvous module exports neither the bundle getter nor the link getter";
        return resolution;
    }
    resolution.export_used = kExportLinkGetter;
    const std::uint64_t link = module.resolve(kExportLinkGetter);
    if (link == 0) {
        resolution.note = "link getter returned null";
        return resolution;
    }
    const LinkView view = validate_link(link_snapshot, link_size);
    if (view.verdict != LinkVerdict::Ok) {
        resolution.note = std::string("link rejected: ") + describe(view.verdict);
        return resolution;
    }
    resolution.via = view.legacy_layout ? Resolution::Via::LegacyLink : Resolution::Via::LinkExport;
    resolution.note = view.legacy_layout ? "accepted through the untagged legacy offset"
                                         : "accepted through the tagged version-1 layout";
    return resolution;
}

const char *describe(PublishVerdict verdict) {
    switch (verdict) {
    case PublishVerdict::Ok: return "valid";
    case PublishVerdict::TooShort: return "publish structure is shorter than the required fields";
    case PublishVerdict::UnsupportedVersion: return "publish structure version is not 0x40";
    case PublishVerdict::MissingInterface: return "publish structure is missing an interface pointer";
    }
    return "unknown";
}

PublishView validate_publish(const std::uint8_t *bytes, std::size_t size) {
    PublishView view;
    if (bytes == nullptr || !has_bytes(size, 0, kPublishMinBytes)) {
        view.verdict = PublishVerdict::TooShort;
        return view;
    }
    view.version = read_u32(bytes);
    view.owner = read_u32(bytes + kPublishOwnerOffset);
    view.api = read_u64(bytes + kPublishApiOffset);
    view.graphics = read_u64(bytes + kPublishGraphicsOffset);
    if (view.version != kPublishVersion) {
        view.verdict = PublishVerdict::UnsupportedVersion;
        return view;
    }
    if (view.api == 0 || view.graphics == 0) {
        view.verdict = PublishVerdict::MissingInterface;
        return view;
    }
    view.verdict = PublishVerdict::Ok;
    return view;
}

PublishOutcome interpret_publish_result(int result) {
    return result == 0 ? PublishOutcome::Published : PublishOutcome::AlreadyOwned;
}

PublishRoute publication_route(const ExportSource &module) {
    const bool publisher = module.has(kExportBundlePublisher);
    const bool setters = module.has(kExportModMenuSetter) && module.has(kExportGraphicsSetter);
    if (publisher && setters) return PublishRoute::Hybrid;
    if (publisher) return PublishRoute::BundlePublisher;
    if (setters) return PublishRoute::LegacySetters;
    return PublishRoute::None;
}

std::string contract_report() {    std::ostringstream out;
    out << "CakeHook third-party framework contract (observed)\n";
    out << "  rendezvous module : " << kRendezvousModule << "\n";
    out << "  exports           : " << kExportBundleGetter << ", " << kExportLinkGetter << ", "
        << kExportLinkSetter << "\n";
    out << "  link tag          : 8 bytes {";
    for (std::size_t index = 0; index < sizeof(kLinkTag); ++index) {
        char buffer[8];
        std::snprintf(buffer, sizeof(buffer), "%s0x%02X", index == 0 ? "" : " ", kLinkTag[index]);
        out << buffer;
    }
    out << "}, version " << kLinkVersion << "\n";
    out << "  bundle offset     : 0x" << std::hex << kLinkBundleOffset << " (tagged), 0x"
        << kLinkLegacyBundleOffset << " (legacy)" << std::dec << "\n";
    out << "  bundle gate       : version >= " << kBundleMinVersion << ", non-null pointers at 0x"
        << std::hex << kBundlePointerA << " and 0x" << kBundlePointerB << std::dec << "\n";
    out << "  resolution order  : bundle export -> tagged link -> legacy link\n";
    out << "  producer routes   : " << kExportBundlePublisher << " (preferred, also the single-instance\n"
           "                      lock) else " << kExportModMenuSetter << " + " << kExportGraphicsSetter << "\n";
    out << "  publish structure : u32 version 0x" << std::hex << kPublishVersion << std::dec
        << ", u32 owner, interface pointers at 0x" << std::hex << kPublishApiOffset << " and 0x"
        << kPublishGraphicsOffset << std::dec << "\n";
    out << "  Aurora position   : Aurora never publishes this link; it models it so that a\n"
           "                      third-party .dlp consumer can be recognised and refused or\n"
           "                      isolated, and so Aurora plug-ins use PluginInit instead.\n";
    return out.str();
}

} // namespace aurora::cakehook
