#include "overlay_summary.hpp"

#include <algorithm>
#include <cstddef>

namespace secure_dcl::overlay {
namespace {

constexpr std::size_t kMaxRejectionLines = 4;
constexpr std::size_t kMaxRejectionWidth = 110;

// The loader log is ASCII; a byte-for-byte widening keeps this free of locale
// conversion failures and is all the overlay needs for a rejection reason.
std::wstring widen(const std::string &text) {
    return std::wstring(text.begin(), text.end());
}

std::wstring clip(const std::string &text) {
    std::string line = text;
    for (char &character : line) {
        if (character == '\r' || character == '\n' || character == '\t') character = ' ';
    }
    if (line.size() > kMaxRejectionWidth) {
        line.resize(kMaxRejectionWidth - 3);
        line += "...";
    }
    return widen(line);
}

} // namespace

std::vector<std::wstring> summary_lines(const LoadSummary &summary) {
    std::vector<std::wstring> lines;

    if (summary.addons_loaded == 0 && summary.addons_rejected == 0) {
        lines.push_back(L"Addons: none enabled");
    } else {
        lines.push_back(L"Addons: " + std::to_wstring(summary.addons_loaded) + L" loaded, " +
                        std::to_wstring(summary.addons_rejected) + L" rejected");
    }

    const std::size_t shown = std::min(summary.rejection_lines.size(), kMaxRejectionLines);
    for (std::size_t index = 0; index < shown; ++index) {
        lines.push_back(L" - " + clip(summary.rejection_lines[index]));
    }
    if (summary.rejection_lines.size() > shown) {
        lines.push_back(L" - ... and " +
                        std::to_wstring(summary.rejection_lines.size() - shown) + L" more");
    }

    if (summary.caks_queued >= 0) {
        if (summary.caks_queued == 0 && summary.caks_rejected <= 0) {
            lines.push_back(L"CAKs: none queued");
        } else {
            const int rejected = summary.caks_rejected < 0 ? 0 : summary.caks_rejected;
            lines.push_back(L"CAKs: " + std::to_wstring(summary.caks_queued) + L" queued, " +
                            std::to_wstring(rejected) + L" rejected");
        }
    }

    lines.push_back(L"F8 opens the mod panel");
    return lines;
}

double notice_alpha(unsigned long elapsed_ms, unsigned long visible_ms, unsigned long fade_ms) {
    if (elapsed_ms >= visible_ms) return 0.0;
    if (fade_ms == 0 || elapsed_ms + fade_ms <= visible_ms) return 1.0;
    return static_cast<double>(visible_ms - elapsed_ms) / static_cast<double>(fade_ms);
}

} // namespace secure_dcl::overlay
