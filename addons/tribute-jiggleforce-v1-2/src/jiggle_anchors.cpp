#include "jiggle_anchors.hpp"

#include "jiggle_pattern.hpp"

#include <cstdio>
#include <sstream>

namespace aurora::jiggle {
namespace {

// Ordered from "the model must exist" to "the hook points must exist".
const std::vector<AnchorDef> kAnchors{
    {"sim.update.entry", "per-model simulated-parameter update prologue",
     "4C 8B F2 4D 8B E1 8B 91 ?? ?? 00 00 49 8B F0 48 8B F9 C4 41 30 57 C9 85 D2 0F 88 ?? ?? ?? ?? "
     "48 8B 89 ?? ?? 00 00 E8",
     true, true},
    {"sim.update.body", "record-count guard inside the update routine",
     "8B 91 F8 00 00 00 49 8B F0 48 8B F9 C4 41 30 57 C9 85 D2 0F 88",
     true, true},
    {"sim.record.getter", "indexed accessor: checks count, strides 0x1C over the record array",
     "83 B9 64 01 00 00 00 4C 8B C1 8B C2 75 03 33 C0 C3 48 8B C8 33 D2 49 8B 80 68 01 00 00 "
     "44 0F BE 0C 08 45 85 C9 78 0E 41 8B C1 48 6B D0 1C 49 03 90 50 01 00 00 48 8B C2 C3",
     true, true},
    {"sim.record.writer", "writes a 32-bit field of record[index] with a 0x1C stride",
     "41 8B C1 48 6B C8 1C 42 89 14 01",
     true, true},
    {"sim.record.write.gate", "masked bit test immediately before the record write",
     "0F B6 D3 83 E2 01 41 8B C1 48 6B C8 1C 42 89 14 01",
     true, true},
    {"sim.record.clear", "clears the leading field of record[index] (used to force a bone off)",
     "8B C2 48 6B C8 1C 48 8B 83 50 01 00 00 44 89 3C 01",
     true, false},
    {"sim.active.gate", "per-model simulated-parameters-present gate",
     "41 80 BE E5 03 00 00 00 0F 85",
     true, true},
    {"sim.probe.gut", "reads the gut record and probes simulated-parameter 0x24",
     "8B 98 88 00 00 00 44 0F B6 C3 41 80 E0 01 BA 24 00 00 00 49 8B CE E8",
     true, true},
    {"sim.offsets.gate", "model flag check preceding the per-bone probe block",
     "48 8B 59 48 45 33 FF 44 39 BB 64 01 00 00 0F 84 B7 00 00 00",
     true, true},
    {"sim.path4.gate", "fourth probe path selector",
     "80 7C 24 30 01 0F 85 86 00 00 00 41 83 BE 64 01 00 00 00 74 7C",
     true, true},
    {"vtable.copy.a", "vtable-constructor block that installs five pointers",
     "E8 ?? ?? ?? ?? 45 33 E4 44 89 A7 ?? ?? ?? ?? 48 8D 05 ?? ?? ?? ?? 48 89 07 48 8D 05 ?? ?? ?? ?? "
     "48 89 87 ?? ?? 00 00 48 8D 05 ?? ?? ?? ?? 48 89 87 ?? ?? 00 00 48 8D 05 ?? ?? ?? ?? "
     "48 89 87 ?? ?? 00 00 48 8D 05 ?? ?? ?? ?? 48 89 87 ?? ?? 00 00",
     true, true},
    {"vtable.copy.b", "vtable-constructor block that installs five pointers (variant)",
     "E8 ?? ?? ?? ?? 90 48 8D 05 ?? ?? ?? ?? 48 89 06 48 8D 05 ?? ?? ?? ?? 48 89 86 ?? ?? 00 00 "
     "48 8D 05 ?? ?? ?? ?? 48 89 86 ?? ?? 00 00 48 8D 05 ?? ?? ?? ?? 48 89 86 ?? ?? 00 00 "
     "48 8D 05 ?? ?? ?? ?? 48 89 86 ?? ?? 00 00 48 8D 9E",
     true, true},
    {"char.ctor.a", "character-base constructor prologue used to identify the class family",
     "41 B9 52 41 48 43 41 B0 ?? BA ?? ?? ?? ?? E8 ?? ?? ?? ?? 90 48 8D 05 ?? ?? ?? ?? 48 89 03 "
     "48 8D 05 ?? ?? ?? ?? 48 89 83 ?? ?? 00 00 48 8D 05 ?? ?? ?? ?? 48 89 83 ?? ?? 00 00 "
     "48 8D 05 ?? ?? ?? ?? 48 89 83 ?? ?? 00 00 48 8D 05 ?? ?? ?? ?? 48 89 83 ?? ?? 00 00",
     true, true},
    {"char.ctor.b", "derived-character constructor prologue",
     "45 84 C0 0F 84 ?? ?? ?? ?? 53 48 83 EC 20 48 89 7C 24 40 48 8B DA 48 8B B9 ?? ?? 00 00",
     true, true},
};

} // namespace

const std::vector<AnchorDef> &anchor_definitions() { return kAnchors; }

AnchorReport verify_anchors(const std::uint8_t *data, std::size_t size) {
    AnchorReport report;
    report.results.reserve(kAnchors.size());
    for (const AnchorDef &definition : kAnchors) {
        AnchorResult result;
        result.definition = &definition;
        Pattern pattern;
        std::string error;
        if (!parse_pattern(definition.pattern, pattern, error)) {
            result.error = error;
        } else {
            const std::vector<std::size_t> matches =
                find_pattern(data, size, pattern, definition.unique ? 2 : 0);
            result.matches = matches.size();
            if (!matches.empty()) result.first_offset = matches.front();
        }
        if (definition.required) {
            ++report.required_total;
            if (result.error.empty() && result.matches != 0) ++report.required_present;
        }
        report.results.push_back(std::move(result));
    }
    return report;
}

std::string anchors_to_text(const AnchorReport &report) {
    std::ostringstream out;
    for (const AnchorResult &result : report.results) {
        const AnchorDef &definition = *result.definition;
        out << (result.error.empty() && result.matches != 0 ? "ok    " : "MISS  ");
        if (!result.error.empty()) {
            out << definition.id << "  pattern error: " << result.error << "\n";
            continue;
        }
        out << definition.id << "  matches=" << result.matches;
        if (result.matches != 0) {
            char offset[32];
            std::snprintf(offset, sizeof(offset), "0x%zx", result.first_offset);
            out << "  first=" << offset;
        }
        if (definition.unique && result.matches > 1) out << "  (expected a unique match)";
        out << "  - " << definition.role << "\n";
    }
    out << (report.supported() ? "SUPPORTED" : "UNSUPPORTED") << ": " << report.required_present << "/"
        << report.required_total << " required anchors present\n";
    return out.str();
}

std::string anchors_to_json(const AnchorReport &report, const std::string &image_name, std::size_t image_size) {
    std::ostringstream out;
    out << "{\n  \"schema\": \"aurora-forge/jiggle-anchors/v1\",\n";
    out << "  \"image\": \"" << image_name << "\",\n";
    out << "  \"imageSize\": " << image_size << ",\n";
    out << "  \"supported\": " << (report.supported() ? "true" : "false") << ",\n";
    out << "  \"requiredPresent\": " << report.required_present << ",\n";
    out << "  \"requiredTotal\": " << report.required_total << ",\n";
    out << "  \"anchors\": [";
    for (std::size_t index = 0; index < report.results.size(); ++index) {
        const AnchorResult &result = report.results[index];
        const AnchorDef &definition = *result.definition;
        out << (index == 0 ? "\n" : ",\n");
        out << "    {\"id\": \"" << definition.id << "\", \"required\": " << (definition.required ? "true" : "false")
            << ", \"unique\": " << (definition.unique ? "true" : "false") << ", \"matches\": " << result.matches
            << ", \"firstOffset\": " << result.first_offset << ", \"error\": \"" << result.error << "\"}";
    }
    out << (report.results.empty() ? "]\n" : "\n  ]\n");
    out << "}\n";
    return out.str();
}

} // namespace aurora::jiggle
