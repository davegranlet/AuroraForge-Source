#pragma once
#include "overlay_summary.hpp"

#include <filesystem>
#include <string>

namespace secure_dcl::overlay {

using LogFunction = void (*)(const std::string &message);

// Read-only snapshot of the overlay's live state. Used by the loader harness
// (tests/overlay_harness) to prove that a real D3D12 swap chain is hooked and
// actually drawn into. No handle or pointer is exposed.
struct Diagnostics {
    bool started = false;
    bool ready = false;
    bool disabled = false;
    unsigned long long presents = 0;  // Present/Present1 calls seen by the hook
    unsigned long long draws = 0;     // back buffers the overlay drew into
    unsigned int text_runs = 0;       // DrawText calls issued on the last draw
    unsigned int targets = 0;         // prepared back-buffer targets
    unsigned int width = 0;
    unsigned int height = 0;
    int format = 0;
    std::string factory_module;  // module the DXGI factory slots belong to
    std::string present_module;  // module Present was resolved from
    bool present1_hooked = false;
    bool panel_open = false;
    int panel_rows = 0;
};

Diagnostics diagnostics();

// Hooks IDXGISwapChain::Present / Present1 and draws the loader overlay
// (startup toast, memorial notice, F8 mod panel) into the game's D3D12 back
// buffer.
//
// Call once per process, after the addon pass so the toast can report it.
// Every stage logs exactly one `Notice:` line, success included, and never
// throws into the game.
void start(const std::filesystem::path &game_dir, LogFunction log, const LoadSummary &summary);

// Test support: move the startup toast/memorial window into the past, so the
// harness can prove that the F8 panel does not depend on the toast.
void expire_startup_notice();

} // namespace secure_dcl::overlay
