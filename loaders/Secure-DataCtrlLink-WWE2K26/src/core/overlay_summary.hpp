#pragma once
#include <string>
#include <vector>

namespace secure_dcl::overlay {

// Result of the loader's addon pass, plus optional CAK queue counts.
// Negative CAK counts mean "unknown" (the loader has no CAK phase result yet);
// the CAK line is then omitted instead of reporting a misleading zero.
struct LoadSummary {
    int addons_loaded{};
    int addons_rejected{};
    std::vector<std::string> rejection_lines;
    int caks_queued{-1};
    int caks_rejected{-1};
};

// Startup toast body, one line per entry. Pure: no Windows, no I/O.
std::vector<std::wstring> summary_lines(const LoadSummary &summary);

// Linear fade toward the end of the visible window. Returns 1.0 while fully
// opaque, 0.0 once elapsed_ms reaches visible_ms.
double notice_alpha(unsigned long elapsed_ms, unsigned long visible_ms, unsigned long fade_ms);

} // namespace secure_dcl::overlay
