#include "tack_config.hpp"
#include "tack_layout.hpp"

#include <cctype>
#include <charconv>
#include <unordered_set>

namespace aurora::tacklimit {
namespace {

constexpr std::size_t kMaxConfigBytes = 16 * 1024;

std::string_view trim(std::string_view value) {
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.front())))
        value.remove_prefix(1);
    while (!value.empty() && std::isspace(static_cast<unsigned char>(value.back())))
        value.remove_suffix(1);
    return value;
}

bool parse_uint(std::string_view text, std::uint64_t &out) {
    text = trim(text);
    if (text.empty())
        return false;
    const auto result = std::from_chars(text.data(), text.data() + text.size(), out);
    return result.ec == std::errc{} && result.ptr == text.data() + text.size();
}

bool parse_bool(std::string_view text, bool &out) {
    std::uint64_t value = 0;
    if (!parse_uint(text, value) || value > 1)
        return false;
    out = value != 0;
    return true;
}

Config rejected(std::string why) {
    Config config;
    config.file_present = true;
    config.used_defaults = true;
    config.warning = std::move(why);
    config.effective_capacity = kStockCapacity;
    return config;
}

} // namespace

std::optional<double> parse_decimal(std::string_view text) {
    text = trim(text);
    if (text.empty())
        return std::nullopt;
    std::size_t i = 0;
    bool negative = false;
    if (text[0] == '-') {
        negative = true;
        ++i;
    }
    if (i >= text.size())
        return std::nullopt;

    double value = 0.0;
    std::size_t integer_digits = 0;
    while (i < text.size() && std::isdigit(static_cast<unsigned char>(text[i]))) {
        value = value * 10.0 + static_cast<double>(text[i] - '0');
        ++i;
        if (++integer_digits > 15)
            return std::nullopt;
    }
    if (integer_digits == 0)
        return std::nullopt;

    if (i < text.size()) {
        if (text[i] != '.')
            return std::nullopt;
        ++i;
        std::size_t fractional = 0;
        double scale = 0.1;
        while (i < text.size() && std::isdigit(static_cast<unsigned char>(text[i]))) {
            value += static_cast<double>(text[i] - '0') * scale;
            scale *= 0.1;
            ++i;
            if (++fractional > 9)
                return std::nullopt;
        }
        if (fractional == 0)
            return std::nullopt;
    }
    if (i != text.size())
        return std::nullopt;
    // Explicit finite bound; also rejects values that would lose all precision.
    if (!(value <= 1.0e9))
        return std::nullopt;
    return negative ? -value : value;
}

LimitConfig apply_limit_clamps(LimitConfig input, bool allow_above_stock, std::string &warning) {
    LimitConfig out = input;

    if (out.max_thumbtacks > kMaxCapacity)
        out.max_thumbtacks = kMaxCapacity;

    const std::uint32_t requested = clamp_capacity(out.max_thumbtacks);
    if (requested > kStockCapacity && !allow_above_stock) {
        warning += "MaxThumbtacks above the stock 8192 refused: the GPU instance-buffer "
                   "redirect is not implemented in this build. Set "
                   "Limit.AllowAboveStockCapacity=1 only after that lands. ";
        out.max_thumbtacks = kStockCapacity;
    }
    return out;
}

Config parse_config(std::string_view text) {
    Config config;
    if (text.find_first_not_of(" \t\r\n") == std::string_view::npos) {
        // No keys at all: report "no configuration file" and use stock values.
        config.used_defaults = true;
        config.effective_capacity = kStockCapacity;
        return config;
    }
    config.file_present = true;
    config.used_defaults = false;

    if (text.size() > kMaxConfigBytes)
        return rejected("configuration exceeds 16 KiB");

    std::unordered_set<std::string> seen;
    bool capacity_requested_above_stock = false;

    std::size_t cursor = 0;
    while (cursor <= text.size()) {
        const auto end = text.find_first_of("\r\n", cursor);
        auto line = trim(text.substr(cursor, end == std::string_view::npos ? text.size() - cursor
                                                                          : end - cursor));
        cursor = end == std::string_view::npos ? text.size() + 1 : end + 1;
        if (line.empty() || line.front() == ';' || line.front() == '#')
            continue;

        const auto equals = line.find('=');
        if (equals == std::string_view::npos)
            return rejected("configuration line is missing '='");
        const std::string key(trim(line.substr(0, equals)));
        const auto value_text = trim(line.substr(equals + 1));
        if (key.empty())
            return rejected("configuration line has an empty key");
        if (!seen.insert(key).second)
            return rejected("duplicate configuration key '" + key + "'");

        auto decimal = [&](double &target) {
            const auto parsed = parse_decimal(value_text);
            if (!parsed)
                return false;
            target = *parsed;
            return true;
        };
        auto boolean = [&](bool &target) { return parse_bool(value_text, target); };
        auto unsigned_value = [&](std::uint64_t &target) { return parse_uint(value_text, target); };

        if (key == "Limit.MaxThumbtacks") {
            std::uint64_t raw = 0;
            if (!unsigned_value(raw) || raw > 0xFFFFFFFFull)
                return rejected("Limit.MaxThumbtacks is not a uint32");
            config.limit.max_thumbtacks = static_cast<std::uint32_t>(raw);
            capacity_requested_above_stock = config.limit.max_thumbtacks > kStockCapacity;
        } else if (key == "Limit.KeepOldPours") {
            if (!boolean(config.limit.keep_old_pours))
                return rejected("Limit.KeepOldPours is not 0 or 1");
        } else if (key == "Limit.AllowAboveStockCapacity") {
            if (!boolean(config.limit.allow_above_stock_capacity))
                return rejected("Limit.AllowAboveStockCapacity is not 0 or 1");
        } else if (key == "Limit.CapacityPatchSites") {
            if (!boolean(config.limit.capacity_patch_sites))
                return rejected("Limit.CapacityPatchSites is not 0 or 1");
        } else if (key == "Limit.WrapperDetours") {
            if (!boolean(config.limit.wrapper_detours))
                return rejected("Limit.WrapperDetours is not 0 or 1");
        } else if (key == "Pour.Enabled") {
            if (!boolean(config.pour.enabled))
                return rejected("Pour.Enabled is not 0 or 1");
        } else if (key == "Pour.EvenArea") {
            if (!boolean(config.pour.even_area))
                return rejected("Pour.EvenArea is not 0 or 1");
        } else if (key == "Pour.SpreadHorizontal") {
            if (!decimal(config.pour.spread_horizontal))
                return rejected("Pour.SpreadHorizontal is not a decimal");
        } else if (key == "Pour.SpreadVertical") {
            if (!decimal(config.pour.spread_vertical))
                return rejected("Pour.SpreadVertical is not a decimal");
        } else if (key == "Pour.VelocitySpreadHorizontal") {
            if (!decimal(config.pour.velocity_spread_horizontal))
                return rejected("Pour.VelocitySpreadHorizontal is not a decimal");
        } else if (key == "Pour.VelocitySpreadVertical") {
            if (!decimal(config.pour.velocity_spread_vertical))
                return rejected("Pour.VelocitySpreadVertical is not a decimal");
        } else if (key == "Pour.BounceMin") {
            if (!decimal(config.pour.bounce_min))
                return rejected("Pour.BounceMin is not a decimal");
        } else if (key == "Pour.BounceMax") {
            if (!decimal(config.pour.bounce_max))
                return rejected("Pour.BounceMax is not a decimal");
        } else if (key == "Pour.SettleSpeed") {
            if (!decimal(config.pour.settle_speed))
                return rejected("Pour.SettleSpeed is not a decimal");
        } else if (key == "Pour.AreaScale") {
            if (!decimal(config.pour.area_scale))
                return rejected("Pour.AreaScale is not a decimal");
        } else if (key == "Pour.TacksMultiplier") {
            if (!decimal(config.pour.tacks_multiplier))
                return rejected("Pour.TacksMultiplier is not a decimal");
        } else if (key == "Pour.TacksPerBag") {
            std::uint64_t raw = 0;
            if (!unsigned_value(raw) || raw > kMaxCapacity)
                return rejected("Pour.TacksPerBag is outside 0-1048576");
            config.pour.tacks_per_bag = static_cast<std::uint32_t>(raw);
        } else if (key == "Pour.TacksPerSecond") {
            if (!decimal(config.pour.tacks_per_second))
                return rejected("Pour.TacksPerSecond is not a decimal");
        } else if (key == "Pour.ThrowForce") {
            if (!decimal(config.pour.throw_force))
                return rejected("Pour.ThrowForce is not a decimal");
        } else if (key == "Pour.SpreadArea") {
            if (!decimal(config.pour.spread_area))
                return rejected("Pour.SpreadArea is not a decimal");
        } else if (key == "Pour.AimOffset") {
            if (!decimal(config.pour.aim_offset))
                return rejected("Pour.AimOffset is not a decimal");
        } else if (key == "Pour.PourSeconds") {
            if (!decimal(config.pour.pour_seconds))
                return rejected("Pour.PourSeconds is not a decimal");
        } else {
            return rejected("unknown configuration key '" + key + "'");
        }
    }

    // Documented post-parse clamps (SPEC.md section 5).
    if (config.pour.area_scale < 0.1)
        config.pour.area_scale = 0.1;
    if (config.pour.tacks_multiplier < 0.1)
        config.pour.tacks_multiplier = 0.1;
    if (config.pour.pour_seconds <= 0.0)
        config.pour.pour_seconds = 0.0;
    else if (config.pour.pour_seconds > 30.0)
        config.pour.pour_seconds = 30.0;
    if (config.pour.tacks_per_second < 0.0)
        config.pour.tacks_per_second = -1.0; // "leave the game's value alone"
    else if (config.pour.tacks_per_second < 1.0)
        config.pour.tacks_per_second = 1.0;
    else if (config.pour.tacks_per_second > 1000000.0)
        config.pour.tacks_per_second = 1000000.0;

    const bool allow = config.limit.allow_above_stock_capacity;
    std::string warning;
    config.limit = apply_limit_clamps(config.limit, allow, warning);
    if (!warning.empty())
        config.warning = warning;
    config.effective_capacity = clamp_capacity(config.limit.max_thumbtacks);
    (void)capacity_requested_above_stock;
    return config;
}

} // namespace aurora::tacklimit
