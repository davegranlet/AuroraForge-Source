// Aurora Forge — verification anchors for the soft-body simulation model.
//
// The byte patterns below are measurements of the *game executable*, not of the
// reference plug-in: each one is a code shape the feature depends on (the
// simulated-parameter update entry, the simulated-record accessor and writer,
// the mask gate, and the character/vtable constructors). Every pattern that we
// require was re-verified by us against the installed WWE 2K26 executable; see
// ../REPORT.md for the measurement and ../PROVENANCE.md for provenance.
#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::jiggle {

struct AnchorDef {
    const char *id;          // stable identifier for reports
    const char *role;        // what the code at the match does
    const char *pattern;     // wildcard byte pattern
    bool required;           // a missing required anchor means "unsupported build"
    bool unique;             // the match is expected to occur exactly once
};

const std::vector<AnchorDef> &anchor_definitions();

struct AnchorResult {
    const AnchorDef *definition = nullptr;
    std::size_t matches = 0;
    std::size_t first_offset = 0;
    std::string error;       // pattern could not be parsed
};

struct AnchorReport {
    std::vector<AnchorResult> results;
    std::size_t required_total = 0;
    std::size_t required_present = 0;

    bool supported() const { return required_present == required_total; }
};

// Scans an in-memory image (a mapped module or a file image) for every anchor.
AnchorReport verify_anchors(const std::uint8_t *data, std::size_t size);

std::string anchors_to_text(const AnchorReport &report);
std::string anchors_to_json(const AnchorReport &report, const std::string &image_name, std::size_t image_size);

} // namespace aurora::jiggle
