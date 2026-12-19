// Configuration parsing for the Defeat The Streak rule model.
// Split from streak_model.cpp only to keep both files readable.

#include "streak_model.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <charconv>
#include <string_view>

namespace aurora::streak {
namespace {

std::string_view trim(std::string_view value) {
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.front())))
        value.remove_prefix(1);
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.back())))
        value.remove_suffix(1);
    return value;
}

std::string lower(std::string_view value) {
    std::string out(value);
    std::transform(out.begin(), out.end(), out.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return out;
}

bool parse_uint(std::string_view text, std::uint32_t &out) {
    text = trim(text);
    if (text.empty())
        return false;
    std::uint64_t value = 0;
    const auto result = std::from_chars(text.data(), text.data() + text.size(), value);
    if (result.ec != std::errc{} || result.ptr != text.data() + text.size() || value > 0xFFFFFFFFull)
        return false;
    out = static_cast<std::uint32_t>(value);
    return true;
}

bool parse_bool(std::string_view text, bool &out) {
    std::uint32_t value = 0;
    if (!parse_uint(text, value) || value > 1)
        return false;
    out = value != 0;
    return true;
}

// A comma separated id list. Ids are roster ids: 1..0xFFFFFFFF, 0 means "none".
bool parse_ids(std::string_view text, std::vector<std::uint32_t> &out) {
    out.clear();
    std::size_t start = 0;
    while (start <= text.size()) {
        const auto comma = text.find(',', start);
        const auto item = text.substr(
            start, comma == std::string_view::npos ? std::string_view::npos : comma - start);
        if (!trim(item).empty()) {
            std::uint32_t value = 0;
            if (!parse_uint(item, value) || value == 0)
                return false;
            out.push_back(value);
        }
        if (comma == std::string_view::npos)
            break;
        start = comma + 1;
    }
    return !out.empty();
}

bool parse_support(std::string_view text, Support &out) {
    const std::string value = lower(trim(text));
    if (value == "undertaker" || value == "taker") {
        out = Support::Undertaker;
        return true;
    }
    if (value == "opponent" || value == "player") {
        out = Support::Opponent;
        return true;
    }
    return false;
}

bool parse_mirror(std::string_view text, Mirror &out) {
    const std::string value = lower(trim(text));
    if (value == "none") {
        out = Mirror::None;
        return true;
    }
    if (value == "both") {
        out = Mirror::Both;
        return true;
    }
    if (value == "p1") {
        out = Mirror::P1;
        return true;
    }
    return false;
}

} // namespace

std::string sanitise_title(const std::string &text) {
    std::string out;
    for (char c : text) {
        if (c >= 'a' && c <= 'z')
            c = static_cast<char>(c - 0x20);
        const bool allowed = (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == ':' || c == ' ';
        out.push_back(allowed ? c : ' ');
        if (out.size() >= 24)
            break;
    }
    return out;
}

Config parse_config(const std::string &text) {
    Config config;
    config.valid = true;

    // Built-in defaults, matching the shipped INI's documented behaviour.
    config.undertaker_ids = {103, 210, 796, 962, 346, 1339, 1412};
    config.wrestlemania_arenas = {165, 519, 682, 890, 891, 893, 940, 941, 942, 943, 969};
    config.match_type_ids = {1, 50};
    config.guard.enabled = true;
    config.signature.floor_enabled = true;
    config.paybacks.infinite = true;
    config.show_title = true;
    config.title_text = "DEFEAT THE STREAK";
    config.runin.enabled = true;
    config.runin.wrestler_id = 348;
    config.runin.support = Support::Undertaker;
    config.runin.seconds = 60;
    config.runin.type = 1;
    config.runin.second_enabled = true;
    config.runin.second_wrestler_id = 246;
    config.runin.second_support = Support::Undertaker;
    config.runin.second_delay_seconds = 180;
    config.runin.second_type = 4;
    config.runin.calm_wait_seconds = 120;

    auto fail = [&config](std::string note) {
        config.notes.push_back(std::move(note));
        config.valid = false;
    };

    std::string current_section;
    std::size_t cursor = 0;
    while (cursor <= text.size()) {
        const auto end = text.find_first_of("\r\n", cursor);
        auto line = trim(std::string_view(text).substr(
            cursor, end == std::string::npos ? std::string::npos : end - cursor));
        cursor = end == std::string::npos ? text.size() + 1 : end + 1;
        if (line.empty() || line.front() == ';' || line.front() == '#')
            continue;
        // Inline comment: the shipped INI puts ';' notes after the value.
        const auto semicolon = line.find(';');
        if (semicolon != std::string_view::npos)
            line = trim(line.substr(0, semicolon));
        if (!line.empty() && line.front() == '[') {
            // Classic INI section header. Keys after it are relative to it, the
            // way the shipped file is written; a key that already carries a
            // dotted section still works.
            const auto close = line.find(']');
            current_section = lower(trim(line.substr(1, close == std::string_view::npos
                                                            ? std::string_view::npos
                                                            : close - 1)));
            continue;
        }

        const auto equals = line.find('=');
        if (equals == std::string_view::npos) {
            fail("ignored line without '='");
            continue;
        }
        const std::string raw_key = lower(trim(line.substr(0, equals)));
        const std::string key = raw_key.find('.') == std::string::npos && !current_section.empty()
                                    ? current_section + "." + raw_key
                                    : raw_key;
        const auto value = trim(line.substr(equals + 1));

        auto take_uint = [&](std::uint32_t &target) {
            if (!parse_uint(value, target)) {
                fail("bad value for " + key);
                return false;
            }
            return true;
        };
        auto take_bool = [&](bool &target) {
            if (!parse_bool(value, target)) {
                fail("bad value for " + key);
                return false;
            }
            return true;
        };

        if (key == "general.enabled") {
            take_bool(config.enabled);
        } else if (key == "general.undertakerids") {
            if (!parse_ids(value, config.undertaker_ids))
                fail("bad value for " + key);
        } else if (key == "general.wrestlemaniaarenas") {
            if (!parse_ids(value, config.wrestlemania_arenas))
                fail("bad value for " + key);
        } else if (key == "general.matchtypeids" || key == "general.matchtypeid") {
            if (!parse_ids(value, config.match_type_ids))
                fail("bad value for " + key);
        } else if (key == "general.restrictto1v1") {
            take_bool(config.restrict_to_1v1);
        } else if (key == "general.mirror") {
            if (!parse_mirror(value, config.mirror))
                fail("bad value for " + key);
        } else if (key == "stages.stage1seconds") {
            take_uint(config.stages.seconds[0]);
        } else if (key == "stages.stage2seconds") {
            take_uint(config.stages.seconds[1]);
        } else if (key == "stages.stage3seconds") {
            take_uint(config.stages.seconds[2]);
        } else if (key == "stages.stage4seconds") {
            take_uint(config.stages.seconds[3]);
        } else if (key == "stages.stage5seconds") {
            take_uint(config.stages.seconds[4]);
        } else if (key == "stages.finisher1value") {
            take_uint(config.stages.finisher_values[0]);
        } else if (key == "stages.finisher2value") {
            take_uint(config.stages.finisher_values[1]);
        } else if (key == "stages.finisher3value") {
            take_uint(config.stages.finisher_values[2]);
        } else if (key == "guard.enabled") {
            take_bool(config.guard.enabled);
        } else if (key == "guard.untilseconds") {
            take_uint(config.guard.until_seconds);
        } else if (key == "guard.windowseconds") {
            take_uint(config.guard.window_seconds);
        } else if (key == "guard.maxresetsperwindow") {
            take_uint(config.guard.max_resets_per_window);
        } else if (key == "guard.thresholdpercent") {
            take_uint(config.guard.threshold_percent);
        } else if (key == "signature.floorenabled") {
            take_bool(config.signature.floor_enabled);
        } else if (key == "signature.floorpercent") {
            take_uint(config.signature.floor_percent);
        } else if (key == "signature.flooruntilseconds") {
            take_uint(config.signature.floor_until_seconds);
        } else if (key == "paybacks.infinite") {
            take_bool(config.paybacks.infinite);
        } else if (key == "paybacks.untilseconds") {
            take_uint(config.paybacks.until_seconds);
        } else if (key == "display.showtitle") {
            take_bool(config.show_title);
        } else if (key == "display.titletext") {
            config.title_text = sanitise_title(std::string(value));
            if (config.title_text.empty())
                config.title_text = "DEFEAT THE STREAK";
        } else if (key == "runin.enabled") {
            take_bool(config.runin.enabled);
        } else if (key == "runin.runinseconds" || key == "runin.runin1seconds") {
            take_uint(config.runin.seconds);
        } else if (key == "runin.runinid" || key == "runin.runin1id") {
            take_uint(config.runin.wrestler_id);
        } else if (key == "runin.runin2enabled") {
            take_bool(config.runin.second_enabled);
        } else if (key == "runin.runin2id") {
            take_uint(config.runin.second_wrestler_id);
        } else if (key == "runin.runin2delayseconds") {
            take_uint(config.runin.second_delay_seconds);
        } else if (key == "runin.calmwaitseconds") {
            take_uint(config.runin.calm_wait_seconds);
        } else if (key == "runin.runintype") {
            take_uint(config.runin.type);
        } else if (key == "runin.runin2type") {
            take_uint(config.runin.second_type);
        } else if (key == "runin.runinsupport" || key == "runin.runin1support") {
            if (!parse_support(value, config.runin.support))
                fail("bad value for " + key);
        } else if (key == "runin.runin2support") {
            if (!parse_support(value, config.runin.second_support))
                fail("bad value for " + key);
        } else {
            // Undocumented keys the reference accepts but this build does not
            // model (timer source, hooks, hotkeys, advanced diagnostics).
            config.notes.push_back("ignored key " + key);
        }
    }

    // --- validation, mirroring the reference's own checks -------------------
    const auto &s = config.stages.seconds;
    for (std::size_t i = 1; i < s.size(); ++i) {
        if (s[i] <= s[i - 1]) {
            char buffer[64];
            std::snprintf(buffer, sizeof(buffer), "Stage%zuSeconds must be later than Stage%zuSeconds",
                          i + 1, i);
            fail(buffer);
        }
    }
    if (config.guard.threshold_percent == 0 || config.guard.threshold_percent > 100)
        fail("Guard.ThresholdPercent must be 1-100");
    if (config.signature.floor_percent > 100)
        fail("Signature.FloorPercent must be 0-100");
    if (config.guard.window_seconds == 0)
        fail("Guard.WindowSeconds must be at least 1");
    if (config.runin.enabled && config.runin.wrestler_id == 0)
        fail("[RunIn] RunInId is required when RunIn.Enabled=1");
    if (config.runin.second_enabled && config.runin.second_wrestler_id == 0)
        fail("[RunIn] RunIn2Id is required when RunIn2Enabled=1");
    if (config.runin.second_enabled && config.runin.second_wrestler_id == config.runin.wrestler_id) {
        config.notes.push_back("RunIn2Id is the same wrestler as RunInId: run-in 2 switched off");
        config.runin.second_enabled = false;
    }
    if (config.undertaker_ids.size() == 1 && config.match_type_ids.empty() &&
        !config.wrestlemania_arenas.empty()) {
        config.notes.push_back("MatchTypeIds is empty: every match type is accepted");
    }
    return config;
}

} // namespace aurora::streak
