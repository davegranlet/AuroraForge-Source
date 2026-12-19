#include "plugin_interface.hpp"
#include "logging.hpp"

#include "build_table.hpp"
#include "patch_engine.hpp"
#include "tabs_model.hpp"

#include <windows.h>

#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <string>
#include <string_view>

// Aurora Forge — Show Tabs.
//
// Reimplementation of the in-game half of the Show Tabs capability: the roster
// select screen's tab list, read from a tab description file and, optionally,
// the LB/RB tab-cycle fix. Behaviour and offsets were written up in SPEC.md
// before this file existed; nothing here was taken from the reference source.
//
// Modes (see SPEC.md §9):
//   Mode=0  Verify  (default)  gate + parse + report. No game writes at all.
//   Mode=1  Cycle              also apply the two-byte LB/RB tab-cycle fix.
// The tab hooks themselves (roster filter, tab info, mystery-text labels) are
// not installed by this build; see REPORT.md §6.

namespace {

secure_dcl::PluginContext g_context;
aurora::showtabs::TabSet g_tabs;
aurora::showtabs::VerifyResult g_verify;
aurora::showtabs::Plan g_plan;
bool g_cycle_applied = false;
volatile LONG g_stop = 0;

constexpr wchar_t kTabsRelative[] = L"ShowTabs\\tabs.ini";
constexpr wchar_t kOptionsName[] = L"DataCtrlLink.ShowTabs.ini";

void log(const std::string &message) {
    if (g_context.log)
        g_context.log("ShowTabs: " + message);
}

std::string hex32(std::uint32_t value) {
    char buffer[16];
    std::snprintf(buffer, sizeof(buffer), "0x%08X", value);
    return buffer;
}

std::filesystem::path module_directory() {
    wchar_t buffer[MAX_PATH * 4] = {};
    const DWORD length = GetModuleFileNameW(nullptr, buffer, static_cast<DWORD>(std::size(buffer)));
    if (length == 0 || length >= std::size(buffer))
        return {};
    return std::filesystem::path(buffer).parent_path();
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

// Our own option file: flat, strict, sectionless — the loader's convention.
// Unknown keys are ignored by design here because the option surface is
// expected to grow; every value is range checked.
struct Options {
    int mode{0};
    bool has_warning{false};
    std::string warning;
};

Options load_options(const std::filesystem::path &game_dir) {
    Options options;
    std::string text;
    if (!read_text(game_dir / kOptionsName, 16 * 1024, text))
        return options;

    std::size_t cursor = 0;
    while (cursor <= text.size()) {
        const auto end = text.find_first_of("\r\n", cursor);
        auto line = std::string_view(text).substr(
            cursor, end == std::string::npos ? std::string::npos : end - cursor);
        cursor = end == std::string::npos ? text.size() + 1 : end + 1;
        while (!line.empty() && (line.front() == ' ' || line.front() == '\t'))
            line.remove_prefix(1);
        while (!line.empty() && (line.back() == ' ' || line.back() == '\t'))
            line.remove_suffix(1);
        if (line.empty() || line.front() == ';' || line.front() == '#')
            continue;
        const auto equals = line.find('=');
        if (equals == std::string_view::npos)
            continue;
        auto key = line.substr(0, equals);
        auto value = line.substr(equals + 1);
        while (!key.empty() && key.back() == ' ')
            key.remove_suffix(1);
        while (!value.empty() && value.front() == ' ')
            value.remove_prefix(1);
        if (key == "Mode") {
            if (value == "0")
                options.mode = 0;
            else if (value == "1")
                options.mode = 1;
            else {
                options.has_warning = true;
                options.warning = "Mode must be 0 (verify) or 1 (cycle); verify used";
                options.mode = 0;
            }
        }
    }
    return options;
}

void report_tabs(const aurora::showtabs::TabSet &tabs) {
    if (tabs.empty()) {
        log("no tabs described - the game's own tabs are shown");
        return;
    }
    log(std::to_string(tabs.tabs.size()) + " tab(s) described");
    for (std::size_t i = 0; i < tabs.tabs.size(); ++i) {
        const auto &tab = tabs.tabs[i];
        if (tab.is_user_tab())
            log("  tab " + std::to_string(i + 1) + ": \"" + tab.name + "\", " +
                std::to_string(tab.member_count) + " wrestlers, label \"" + tab.label + "\"");
        else
            log("  tab " + std::to_string(i + 1) + ": the game's " +
                aurora::showtabs::kStockTabNames[static_cast<std::size_t>(tab.stock_index)] +
                " tab");
    }
    for (const auto &note : tabs.notes)
        log("  note: " + note);
}

void reload_tabs(const std::filesystem::path &tabs_path) {
    std::string text;
    if (!read_text(tabs_path, 256 * 1024, text)) {
        g_tabs = {};
        log("no readable tab file at " + tabs_path.string());
        return;
    }
    g_tabs = aurora::showtabs::parse_tabs(text);
    report_tabs(g_tabs);
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;
    log("initialising");

    const auto dir = module_directory();
    const auto tabs_path = dir / kTabsRelative;
    const auto options = load_options(context.game_dir);
    if (options.has_warning)
        log("options: " + options.warning);

    if (!context.game_module) {
        log("no game module handle; disabled");
        return true;
    }
    const auto *base = reinterpret_cast<const std::uint8_t *>(context.game_module);
    const auto *dos = reinterpret_cast<const IMAGE_DOS_HEADER *>(base);
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) {
        log("game module has no MZ signature; disabled");
        return true;
    }
    const auto *nt = reinterpret_cast<const IMAGE_NT_HEADERS *>(base + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) {
        log("game module has no PE signature; disabled");
        return true;
    }

    aurora::showtabs::ImageView view;
    view.data = base;
    view.size = nt->OptionalHeader.SizeOfImage;
    view.image_base = reinterpret_cast<std::uintptr_t>(context.game_module);

    g_verify = aurora::showtabs::verify_image(view);
    log("game build stamp " + hex32(g_verify.time_date_stamp) + ", SizeOfImage " +
        hex32(g_verify.size_of_image));
    if (!g_verify.ok) {
        log(std::string("disabled: ") + aurora::showtabs::fault_name(g_verify.fault) + " (" +
            g_verify.detail + ") - the game is left as it is");
        return true;
    }

    reload_tabs(tabs_path);

    g_plan = aurora::showtabs::make_plan(view, g_verify);
    log("tab-cycle window found at rva " + hex32(g_plan.cycle_rva));
    log("function slots naming the roster filter: " +
        std::to_string(g_plan.roster_filter_slots.size()) + ", the tab info: " +
        std::to_string(g_plan.tab_info_slots.size()) +
        " (reported only; tab hooks are not installed by this build)");

    if (options.mode >= 1) {
        std::string detail;
        if (aurora::showtabs::apply_cycle_patch(const_cast<std::uint8_t *>(base),
                                                g_verify.size_of_image, g_plan.cycle_rva, detail)) {
            g_cycle_applied = true;
            log("tab cycle patched at rva " + hex32(g_plan.cycle_rva) +
                " - all nine tab places reachable in both directions");
        } else {
            log("tab cycle not patched: " + detail);
        }
    } else {
        log("mode 0: verify only, nothing written");
    }

    log("tab hooks (roster filter, tab info, mystery labels) are not implemented in this "
        "build; see REPORT.md");
    return true;
}

// Restores the two patched bytes. The loader does not currently call this, but
// it exists so an unload path can be added without changing the patch module.
extern "C" __declspec(dllexport) void ShowTabsStop(void) {
    InterlockedExchange(&g_stop, 1);
    if (!g_cycle_applied || !g_context.game_module || !g_verify.build)
        return;
    std::string detail;
    if (aurora::showtabs::revert_cycle_patch(reinterpret_cast<std::uint8_t *>(g_context.game_module),
                                             g_verify.size_of_image, g_verify.build->cycle_patch_rva,
                                             detail))
        log("tab cycle restored");
    else
        log("tab cycle could not be restored: " + detail);
}
