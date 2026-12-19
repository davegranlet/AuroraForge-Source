#include "plugin_interface.hpp"
#include "logging.hpp"

#include "streak_model.hpp"

#include <windows.h>

#include <cstdio>
#include <fstream>
#include <iterator>
#include <string>

// Aurora Forge — Defeat The Streak (rule model).
//
// The reference plugin is a live scenario driver: it reads the match from game
// structures and writes health/signature/finisher fields, and it spawns scripted
// run-ins by calling the game's run-in manager. The *decision* half of that is
// fully understood and is implemented here and in streak_model.cpp. The *write*
// half needs offsets and a call convention that cannot be established without a
// live capture, so this build validates, explains and stands down instead of
// guessing (REPORT.md §6).
//
// Modes:
//   Mode=0 (default)  validate the INI, print the whole rule plan, then idle.
//   Mode=1            reserved for the live driver; currently logs that it is
//                     unavailable and stays at Mode 0 behaviour.

namespace {

secure_dcl::PluginContext g_context;
aurora::streak::Config g_config;
aurora::streak::Runner *g_runner = nullptr;

void log(const std::string &message) {
    if (g_context.log)
        g_context.log("Streak: " + message);
}

std::string hex32(std::uint32_t value) {
    char buffer[16];
    std::snprintf(buffer, sizeof(buffer), "0x%08X", value);
    return buffer;
}

bool read_text(const std::filesystem::path &path, std::size_t limit, std::string &out) {
    std::error_code ec;
    const auto status = std::filesystem::symlink_status(path, ec);
    if (ec || !std::filesystem::exists(status) || !std::filesystem::is_regular_file(status) ||
        std::filesystem::is_symlink(status))
        return false;
    const auto size = std::filesystem::file_size(path, ec);
    if (ec || size == 0 || size > limit)
        return false;
    std::ifstream input(path, std::ios::binary);
    if (!input)
        return false;
    out.assign(std::istreambuf_iterator<char>(input), {});
    return true;
}

int read_mode(const std::filesystem::path &game_dir) {
    std::string text;
    if (!read_text(game_dir / L"DataCtrlLink.Streak.ini", 8192, text))
        return 0;
    int mode = 0;
    std::size_t cursor = 0;
    while (cursor <= text.size()) {
        const auto end = text.find_first_of("\r\n", cursor);
        auto line = text.substr(cursor, end == std::string::npos ? std::string::npos : end - cursor);
        cursor = end == std::string::npos ? text.size() + 1 : end + 1;
        if (line.rfind("Mode=", 0) == 0)
            mode = line.substr(5) == "1" ? 1 : 0;
    }
    return mode;
}

void explain_plan() {
    const auto &config = g_config;
    log("undertaker ids: " + std::to_string(config.undertaker_ids.size()) +
        ", arenas: " + std::to_string(config.wrestlemania_arenas.size()) +
        ", match types: " + std::to_string(config.match_type_ids.size()));
    std::string stages;
    for (std::size_t i = 0; i < config.stages.seconds.size(); ++i) {
        if (!stages.empty())
            stages += " -> ";
        stages += std::to_string(config.stages.seconds[i]) + "s";
    }
    log("stage timeline: " + stages);
    log("guard: " + std::string(config.guard.enabled ? "on" : "off") +
        " (below " + std::to_string(config.guard.threshold_percent) + "%, " +
        std::to_string(config.guard.max_resets_per_window) + " per " +
        std::to_string(config.guard.window_seconds) + "s, until " +
        std::to_string(config.guard.until_seconds) + "s)");
    log("signature floor: " + std::string(config.signature.floor_enabled ? "on" : "off") +
        " (" + std::to_string(config.signature.floor_percent) + "% until " +
        std::to_string(config.signature.floor_until_seconds) + "s)");
    log("paybacks: " + std::string(config.paybacks.infinite ? "infinite" : "stock") +
        " until " + std::to_string(config.paybacks.until_seconds) + "s");
    if (config.runin.enabled) {
        log("run-in 1: wrestler " + std::to_string(config.runin.wrestler_id) + " at " +
            std::to_string(config.runin.seconds) + "s");
        if (config.runin.second_enabled)
            log("run-in 2: wrestler " + std::to_string(config.runin.second_wrestler_id) +
                " " + std::to_string(config.runin.second_delay_seconds) + "s after run-in 1");
    } else {
        log("run-ins: disabled");
    }
    if (config.show_title)
        log("title: \"" + config.title_text + "\"");
    for (const auto &note : config.notes)
        log("note: " + note);
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;
    log("initialising");

    const auto *base = reinterpret_cast<const std::uint8_t *>(context.game_module);
    if (context.game_module == nullptr) {
        log("no game module; disabled");
        return true;
    }
    const auto *dos = reinterpret_cast<const IMAGE_DOS_HEADER *>(base);
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) {
        log("host is not a PE image; disabled");
        return true;
    }
    const auto *nt = reinterpret_cast<const IMAGE_NT_HEADERS *>(base + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) {
        log("host has no PE signature; disabled");
        return true;
    }
    log("game build stamp " + hex32(nt->FileHeader.TimeDateStamp) + ", SizeOfImage " +
        hex32(nt->OptionalHeader.SizeOfImage));

    // The rule file lives next to the plugin, as it does for the reference.
    const auto path = std::filesystem::path(context.game_dir) / L"TRIBUTE_DefeatTheStreak.ini";
    std::string text;
    if (!read_text(path, 64 * 1024, text)) {
        log("no readable " + path.filename().string() + "; disabled");
        return true;
    }
    g_config = aurora::streak::parse_config(text);
    if (!g_config.valid) {
        log("configuration rejected: " + std::to_string(g_config.notes.size()) +
            " problem(s); the plugin stays idle");
        for (const auto &note : g_config.notes)
            log("  " + note);
        return true;
    }
    if (!g_config.enabled) {
        log("General.Enabled=0; idle");
        return true;
    }
    explain_plan();

    const int mode = read_mode(context.game_dir);
    if (mode == 1)
        log("Mode=1 requested, but the live driver is not implemented in this build; "
            "validated configuration only (see REPORT.md)");
    log("standing down: the match-side writes need a live capture and are not applied");
    return true;
}

extern "C" __declspec(dllexport) void StreakStop(void) {
    delete g_runner;
    g_runner = nullptr;
}
