#pragma once
// Aurora Forge — ThumbtackLimit configuration.
//
// Format decision (see REPORT.md): we do NOT adopt the reference tool's
// `ThumbtackLimit.ini`. Our loader already owns a configuration convention:
// DataCtrlLink.ini, a flat, sectionless, strictly validated key=value file that
// is rejected wholesale on an unknown key or a bad value. We keep that shape:
//
//   * flat `Key=Value` lines, `;` and `#` comments, `\r\n` or `\n`
//   * dotted keys instead of `[Section]` headers, so the file stays flat
//   * unsigned integers and plain decimals only; no exponent, no hex, no
//     locale-dependent strtod, and NaN/Inf are unrepresentable
//   * any unknown key, duplicate key, malformed line or out-of-range value
//     rejects the whole file and the addon falls back to stock behaviour
//
// The reference used GetPrivateProfileIntA plus strtod. strtod is
// locale-dependent and accepts "nan"/"inf"; that is a real failure mode we
// deliberately do not reproduce.

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>

namespace aurora::tacklimit {

struct PourConfig {
    bool enabled{true};
    double spread_horizontal{60.0};
    double spread_vertical{4.0};
    double velocity_spread_horizontal{90.0};
    double velocity_spread_vertical{10.0};
    double bounce_min{0.1};
    double bounce_max{0.2};
    double settle_speed{15.0};
    double area_scale{2.0};
    bool even_area{true};
    double tacks_multiplier{1.0};
    std::uint32_t tacks_per_bag{0};
    double tacks_per_second{9000.0};
    double throw_force{160.0};  // negative means "leave the game's value alone"
    double spread_area{450.0};
    double aim_offset{0.0};
    double pour_seconds{3.8};
};

struct LimitConfig {
    // Deliberately stock by default (see apply_limit_clamps): the reference tool
    // defaults to 65536, but we stay at the game's own 8192 until the GPU
    // instance-buffer redirect exists, and require an explicit opt-in above it.
    std::uint32_t max_thumbtacks{0x2000u};
    bool keep_old_pours{true};
    // Escape hatch. The capacity/pour work is complete, but the GPU
    // instance-buffer redirect that makes capacities above the stock 8192 safe
    // is documented and not implemented (see REPORT.md). Raising the limit
    // without that redirect can overrun the game's own instance array, so it
    // requires an explicit opt-in.
    bool allow_above_stock_capacity{false};
    // Bisect switches for the capacity work: each half of the mechanism can be
    // enabled independently so a crash can be attributed to one of them.
    bool capacity_patch_sites{true};
    bool wrapper_detours{true};
};

struct Config {
    PourConfig pour;
    LimitConfig limit;
    bool file_present{false};
    bool used_defaults{true};
    std::string warning; // non-empty when the file was rejected or values were clamped
    // Effective capacity after the documented transform and the safety clamp.
    std::uint32_t effective_capacity{0x2000u};
};

// Parses a configuration text. Never throws. On a rejected file `used_defaults`
// is true, `warning` explains why, and stock behaviour is used.
Config parse_config(std::string_view text);

// Applies the documented clamps and computes `effective_capacity`.
// `out_warning` receives a human-readable note when a value was clamped.
LimitConfig apply_limit_clamps(LimitConfig input, bool allow_above_stock, std::string &out_warning);

// Locale-free decimal parse used by the strict parser. Exposed for tests.
std::optional<double> parse_decimal(std::string_view text);

} // namespace aurora::tacklimit
