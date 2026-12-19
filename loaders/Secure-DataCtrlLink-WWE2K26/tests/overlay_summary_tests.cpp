#include "overlay_summary.hpp"

#include <cmath>
#include <iostream>
#include <stdexcept>
#include <string>

namespace {
void require(bool condition, const char *message) {
    if (!condition)
        throw std::runtime_error(message);
}

bool near(double actual, double expected) {
    return std::fabs(actual - expected) < 0.0001;
}
} // namespace

int main() try {
    using secure_dcl::overlay::LoadSummary;
    using secure_dcl::overlay::notice_alpha;
    using secure_dcl::overlay::summary_lines;

    {
        LoadSummary summary;
        summary.addons_loaded = 2;
        summary.addons_rejected = 1;
        summary.rejection_lines = {"OldOverlay.ftrib: SHA-256 does not match the approved build"};
        const auto lines = summary_lines(summary);
        require(lines.size() == 3, "addon summary should be header, one reason, hint");
        require(lines[0] == L"Addons: 2 loaded, 1 rejected", "addon header is wrong");
        require(lines[1] == L" - OldOverlay.ftrib: SHA-256 does not match the approved build",
                "rejection line is wrong");
        require(lines[2] == L"F8 opens the mod panel", "hint line is wrong");
    }

    {
        LoadSummary summary;
        const auto lines = summary_lines(summary);
        require(lines.size() == 2, "empty summary should be header and hint");
        require(lines[0] == L"Addons: none enabled", "empty addon header is wrong");
    }

    {
        LoadSummary summary;
        summary.addons_loaded = 1;
        summary.caks_queued = 0;
        summary.caks_rejected = 0;
        const auto lines = summary_lines(summary);
        require(lines.size() == 3, "zero CAK summary should add one line");
        require(lines[1] == L"CAKs: none queued", "zero CAK line is wrong");
    }

    {
        LoadSummary summary;
        summary.addons_loaded = 3;
        summary.caks_queued = 4;
        summary.caks_rejected = 1;
        const auto lines = summary_lines(summary);
        require(lines.size() == 3, "CAK summary should add one line");
        require(lines[1] == L"CAKs: 4 queued, 1 rejected", "CAK line is wrong");
    }

    {
        LoadSummary summary;
        summary.addons_loaded = 1;
        summary.addons_rejected = 6;
        for (int index = 0; index < 6; ++index)
            summary.rejection_lines.push_back("plugin" + std::to_string(index) + ".ftrib: rejected");
        const auto lines = summary_lines(summary);
        // header + 4 shown reasons + "and 2 more" + hint
        require(lines.size() == 7, "rejection list should be capped at four entries");
        require(lines[5] == L" - ... and 2 more", "overflow line is wrong");
        require(lines[6] == L"F8 opens the mod panel", "hint must stay last");
    }

    {
        LoadSummary summary;
        summary.addons_loaded = 1;
        summary.addons_rejected = 1;
        summary.rejection_lines = {"bad.ftrib: line one\nline two\twith  a very long reason that keeps "
                                   "going past the display width so it must be clipped by the toast"};
        const auto lines = summary_lines(summary);
        require(lines[1].find(L'\n') == std::wstring::npos, "newlines must be collapsed");
        require(lines[1].find(L'\t') == std::wstring::npos, "tabs must be collapsed");
        require(lines[1].size() <= 3 + 110, "rejection line must be clipped");
        require(lines[1].compare(lines[1].size() - 3, 3, L"...") == 0, "clipped line must end in ...");
    }

    {
        require(near(notice_alpha(0, 12000, 1800), 1.0), "alpha must start opaque");
        require(near(notice_alpha(10000, 12000, 1800), 1.0),
                "alpha must stay opaque before the fade window");
        require(near(notice_alpha(11000, 12000, 1800), 1000.0 / 1800.0), "alpha must fade linearly");
        require(near(notice_alpha(12000, 12000, 1800), 0.0), "alpha must be zero at the end");
        require(near(notice_alpha(20000, 12000, 1800), 0.0), "alpha must stay zero after the end");
    }

    std::cout << "PASS: loader overlay status model and fade\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << "FAIL: " << error.what() << '\n';
    return 1;
}
