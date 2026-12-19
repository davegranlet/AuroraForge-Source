#include "jiggle_config.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <sstream>

namespace aurora::jiggle {
namespace {

constexpr float kScaleMax = 5.0f;   // observed clamp for every scale key
constexpr float kBlendMax = 1.0f;   // observed clamp for MinBlend

std::string lower(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return value;
}

std::string trim(const std::string &value) {
    std::size_t begin = 0;
    std::size_t end = value.size();
    const auto is_space = [](unsigned char c) { return c != 0 && std::isspace(c) != 0; };
    while (begin < end && is_space(static_cast<unsigned char>(value[begin]))) ++begin;
    while (end > begin && is_space(static_cast<unsigned char>(value[end - 1]))) --end;
    return value.substr(begin, end - begin);
}

// The reference reader truncates a value at the first ';' or '#' and trims the
// result, so inline comments are legal. We reproduce that rule.
std::string strip_comment(const std::string &value) {
    std::size_t cut = value.size();
    for (std::size_t i = 0; i < value.size(); ++i) {
        if (value[i] == ';' || value[i] == '#') {
            cut = i;
            break;
        }
    }
    return trim(value.substr(0, cut));
}

bool parse_signed(const std::string &text, long long &out) {
    if (text.empty()) return false;
    char *end = nullptr;
    errno = 0;
    const long long value = std::strtoll(text.c_str(), &end, 0);
    if (errno != 0 || end == text.c_str() || *end != '\0') return false;
    out = value;
    return true;
}

bool parse_real(const std::string &text, float &out) {
    if (text.empty()) return false;
    char *end = nullptr;
    errno = 0;
    const double value = std::strtod(text.c_str(), &end);
    if (errno != 0 || end == text.c_str() || *end != '\0') return false;
    if (std::isnan(value)) return false;
    out = static_cast<float>(value);
    return true;
}

float clamp_real(float value, float low, float high) {
    if (std::isnan(value)) return low;
    return std::min(high, std::max(low, value));
}

struct Value {
    std::string text;
    std::size_t line = 0;
};

using Document = std::map<std::string, std::map<std::string, Value>>;

Document parse_document(const std::string &text, std::vector<Diagnostic> &diagnostics) {
    Document document;
    std::string section;
    std::istringstream stream(text);
    std::string raw;
    std::size_t line_number = 0;
    while (std::getline(stream, raw)) {
        ++line_number;
        if (!raw.empty() && raw.back() == '\r') raw.pop_back();
        const std::string line = trim(raw);
        if (line.empty()) continue;
        if (line[0] == ';' || line[0] == '#') continue;
        if (line[0] == '[') {
            const std::size_t close = line.find(']');
            if (close == std::string::npos) {
                diagnostics.push_back({Severity::Warning, "", "", "line " + std::to_string(line_number) + ": malformed section header"});
                continue;
            }
            section = lower(trim(line.substr(1, close - 1)));
            document[section];
            continue;
        }
        const std::size_t equals = line.find('=');
        if (equals == std::string::npos) {
            diagnostics.push_back({Severity::Warning, section, "", "line " + std::to_string(line_number) + ": line is not key=value"});
            continue;
        }
        if (section.empty()) {
            diagnostics.push_back({Severity::Warning, "", "", "line " + std::to_string(line_number) + ": key outside any section"});
            continue;
        }
        const std::string key = lower(trim(line.substr(0, equals)));
        if (key.empty()) {
            diagnostics.push_back({Severity::Warning, section, "", "line " + std::to_string(line_number) + ": empty key"});
            continue;
        }
        auto &bucket = document[section];
        if (bucket.count(key) != 0) {
            diagnostics.push_back({Severity::Warning, section, key, "duplicate key; the first occurrence wins"});
            continue;
        }
        bucket.emplace(key, Value{strip_comment(line.substr(equals + 1)), line_number});
    }
    return document;
}

const Value *lookup(const Document &document, const char *section, const char *key) {
    const auto section_it = document.find(section);
    if (section_it == document.end()) return nullptr;
    const auto value_it = section_it->second.find(lower(key));
    if (value_it == section_it->second.end()) return nullptr;
    return &value_it->second;
}

bool read_bool(const Document &document, const char *section, const char *key, bool fallback,
               std::vector<Diagnostic> &diagnostics) {
    const Value *value = lookup(document, section, key);
    if (value == nullptr) return fallback;
    long long number = 0;
    if (!parse_signed(value->text, number)) {
        diagnostics.push_back({Severity::Warning, section, key, "expected 0 or 1; keeping the default"});
        return fallback;
    }
    return number != 0;
}

// Reads one scale key. `fallback` is 1.0 for [JiggleForce] and the shared
// value for [Male]/[Female], which is how the reference model inherits.
float read_scale(const Document &document, const std::string &section, const std::string &key,
                 float fallback, bool explicit_default, std::vector<Diagnostic> &diagnostics) {
    const Value *value = lookup(document, section.c_str(), key.c_str());
    if (value == nullptr) {
        if (explicit_default && section != "jiggleforce") {
            diagnostics.push_back({Severity::Info, section, key, "missing; inheriting the shared value"});
        }
        return fallback;
    }
    if (value->text.empty()) return fallback;
    float number = 0.0f;
    if (!parse_real(value->text, number)) {
        diagnostics.push_back({Severity::Warning, section, key, "not a number; keeping the inherited value"});
        return fallback;
    }
    const float clamped = clamp_real(number, 0.0f, kScaleMax);
    if (clamped != number) {
        char buffer[128];
        std::snprintf(buffer, sizeof(buffer), "%.4g is outside 0..%.1f; clamped to %.4g",
                      static_cast<double>(number), static_cast<double>(kScaleMax), static_cast<double>(clamped));
        diagnostics.push_back({Severity::Info, section, key, buffer});
    }
    return clamped;
}

Profile read_profile(const Document &document, const std::string &section, const Profile &inherited,
                     bool is_shared, std::vector<Diagnostic> &diagnostics) {
    Profile profile;
    const bool present = document.count(section) != 0;
    const bool notes = present && !is_shared;
    const float master_fallback = is_shared ? 1.0f : inherited.master;
    profile.master = read_scale(document, section, "Scale", master_fallback, notes, diagnostics);

    for (std::size_t area = 0; area < kAreaKeys.size(); ++area) {
        const float fallback = is_shared ? 1.0f : inherited.area[area];
        profile.area[area] = read_scale(document, section, kAreaKeys[area], fallback, notes, diagnostics);
    }

    for (std::size_t bone = 0; bone < kBones.size(); ++bone) {
        const float fallback = is_shared ? 1.0f : inherited.bone[bone];
        profile.bone[bone] = read_scale(document, section, kBones[bone].per_bone_key, fallback, notes, diagnostics);
    }

    const float blend_fallback = is_shared ? 0.0f : inherited.min_blend;
    const Value *blend = lookup(document, section.c_str(), "MinBlend");
    profile.min_blend = blend_fallback;
    if (blend != nullptr && !blend->text.empty()) {
        float number = 0.0f;
        if (!parse_real(blend->text, number)) {
            diagnostics.push_back({Severity::Warning, section, "MinBlend", "not a number; keeping the inherited value"});
        } else {
            const float clamped = clamp_real(number, 0.0f, kBlendMax);
            if (clamped != number) {
                diagnostics.push_back({Severity::Info, section, "MinBlend", "outside 0..1; clamped"});
            }
            profile.min_blend = clamped;
        }
    }

    profile.resolve();
    return profile;
}

void report_unknown_keys(const Document &document, const std::string &section,
                         const std::vector<std::string> &known, std::vector<Diagnostic> &diagnostics) {
    const auto it = document.find(section);
    if (it == document.end()) return;
    for (const auto &entry : it->second) {
        if (std::find(known.begin(), known.end(), entry.first) == known.end()) {
            diagnostics.push_back({Severity::Warning, section, entry.first, "unknown key; ignored"});
        }
    }
}

} // namespace

void Profile::resolve() {
    for (std::size_t index = 0; index < kBones.size(); ++index) {
        const std::size_t area_index = static_cast<std::size_t>(kBones[index].area);
        effective[index] = clamp_real(master * area[area_index] * bone[index], 0.0f, kScaleMax);
    }
}

const Profile &Config::profile_for(Gender gender) const {
    if (!gender_detect) return shared;
    if (gender == Gender::Male) return male;
    if (gender == Gender::Female) return female;
    return shared;
}

bool CompileResult::ok() const { return count(Severity::Error) == 0; }

std::size_t CompileResult::count(Severity severity) const {
    std::size_t total = 0;
    for (const Diagnostic &diagnostic : diagnostics) {
        if (diagnostic.severity == severity) ++total;
    }
    return total;
}

bool parse_hotkey(const std::string &text, std::uint32_t &vk) {
    const std::string value = lower(trim(text));
    if (value.empty()) return false;
    if (value == "none" || value == "off" || value == "disabled") {
        vk = 0;
        return true;
    }
    if (value.size() >= 2 && value[0] == 'f') {
        char *end = nullptr;
        const long number = std::strtol(value.c_str() + 1, &end, 10);
        if (end != value.c_str() + 1 && *end == '\0' && number >= 1 && number <= 24) {
            vk = static_cast<std::uint32_t>(0x70 + (number - 1));
            return true;
        }
    }
    static const std::map<std::string, std::uint32_t> named{
        {"insert", 0x2D}, {"home", 0x24}, {"end", 0x23}, {"pageup", 0x21},
        {"pagedown", 0x22}, {"pause", 0x13}, {"scrolllock", 0x91},
    };
    const auto named_it = named.find(value);
    if (named_it != named.end()) {
        vk = named_it->second;
        return true;
    }
    long long number = 0;
    if (parse_signed(value, number) && number >= 0 && number <= 0xFF) {
        vk = static_cast<std::uint32_t>(number);
        return true;
    }
    return false;
}

const char *hotkey_name(std::uint32_t vk) {
    static thread_local char buffer[16];
    if (vk == 0) return "none";
    if (vk >= 0x70 && vk <= 0x87) {
        std::snprintf(buffer, sizeof(buffer), "F%u", static_cast<unsigned>(vk - 0x6F));
        return buffer;
    }
    switch (vk) {
    case 0x2D: return "Insert";
    case 0x24: return "Home";
    case 0x23: return "End";
    case 0x21: return "PageUp";
    case 0x22: return "PageDown";
    case 0x13: return "Pause";
    case 0x91: return "ScrollLock";
    default: break;
    }
    std::snprintf(buffer, sizeof(buffer), "0x%02X", static_cast<unsigned>(vk));
    return buffer;
}

CompileResult compile_ini(const std::string &text) {
    CompileResult result;
    result.diagnostics = {};
    std::vector<Diagnostic> &diagnostics = result.diagnostics;

    const Document document = parse_document(text, diagnostics);
    const std::string shared_section = "jiggleforce";

    if (document.count(shared_section) == 0) {
        diagnostics.push_back({Severity::Error, shared_section, "", "section is missing; every value falls back to its default"});
    }

    Config &config = result.config;
    config.enabled = read_bool(document, "jiggleforce", "Enabled", true, diagnostics);

    const Value *mask = lookup(document, "jiggleforce", "Mask");
    if (mask != nullptr && !mask->text.empty()) {
        long long number = 0;
        if (parse_signed(mask->text, number)) {
            // Only the nine bone bits are meaningful; the reference masks them off.
            config.mask = static_cast<std::uint32_t>(number) & 0x1FFu;
            if (static_cast<unsigned long long>(number) != static_cast<unsigned long long>(config.mask)) {
                diagnostics.push_back({Severity::Info, "jiggleforce", "Mask", "bits outside 0x1FF are ignored"});
            }
        } else {
            diagnostics.push_back({Severity::Warning, "jiggleforce", "Mask", "not an integer; keeping 0x1FF"});
        }
    }

    const Value *hotkey = lookup(document, "jiggleforce", "Hotkey");
    if (hotkey != nullptr && !hotkey->text.empty()) {
        std::uint32_t vk = 0;
        if (parse_hotkey(hotkey->text, vk)) {
            config.hotkey_vk = vk;
        } else {
            diagnostics.push_back({Severity::Warning, "jiggleforce", "Hotkey", "unrecognised key name; keeping F7"});
        }
    }

    config.require_known_build = read_bool(document, "jiggleforce", "RequireKnownBuild", false, diagnostics);
    config.legacy_rvas = read_bool(document, "jiggleforce", "LegacyRvas", false, diagnostics);
    config.gender_detect = read_bool(document, "jiggleforce", "GenderDetect", true, diagnostics);

    config.shared = read_profile(document, shared_section, Profile{}, true, diagnostics);
    config.male = read_profile(document, "male", config.shared, false, diagnostics);
    config.female = read_profile(document, "female", config.shared, false, diagnostics);

    // Keys the reference build documents as obsolete, plus unknown-key reporting.
    for (const char *obsolete : {"ForceInSim", "CoverGutOff", "CoverPath4", "NopSkip3E5"}) {
        if (lookup(document, "jiggleforce", obsolete) != nullptr || lookup(document, "male", obsolete) != nullptr ||
            lookup(document, "female", obsolete) != nullptr) {
            diagnostics.push_back({Severity::Info, "", obsolete, "obsolete key; ignored"});
        }
    }

    std::vector<std::string> known{"enabled", "mask", "hotkey", "requireknownbuild", "legacyrvas", "genderdetect", "scale",
                                   "minblend", "forceinsim", "covergutoff", "coverpath4", "nopskip3e5"};
    for (const char *area : kAreaKeys) known.push_back(lower(area));
    for (const BoneInfo &bone : kBones) known.push_back(lower(bone.per_bone_key));
    for (const char *section : {"jiggleforce", "male", "female"}) report_unknown_keys(document, section, known, diagnostics);

    for (const auto &section : document) {
        if (section.first != "jiggleforce" && section.first != "male" && section.first != "female") {
            diagnostics.push_back({Severity::Warning, section.first, "", "unknown section; ignored"});
        }
    }

    if (config.mask == 0) {
        diagnostics.push_back({Severity::Info, "jiggleforce", "Mask", "no bone is enabled; the feature is a no-op"});
    }
    return result;
}

std::string to_text(const CompileResult &result) {
    std::ostringstream out;
    const Config &config = result.config;
    out << "enabled=" << (config.enabled ? "yes" : "no") << "  mask=0x" << std::hex << config.mask << std::dec
        << "  hotkey=" << hotkey_name(config.hotkey_vk) << "  genderDetect=" << (config.gender_detect ? "yes" : "no")
        << "\n";
    const auto describe = [&out](const char *name, const Profile &profile) {
        out << "  [" << name << "] scale=" << profile.master << " minBlend=" << profile.min_blend << "\n";
        for (std::size_t bone = 0; bone < kBones.size(); ++bone) {
            out << "    " << kBones[bone].label << " (" << kBones[bone].per_bone_key << ") effective="
                << profile.effective[bone] << "\n";
        }
    };
    describe("JiggleForce", config.shared);
    describe("Male", config.male);
    describe("Female", config.female);
    if (result.diagnostics.empty()) {
        out << "diagnostics: none\n";
    } else {
        out << "diagnostics:\n";
        for (const Diagnostic &diagnostic : result.diagnostics) {
            const char *level = diagnostic.severity == Severity::Error ? "error"
                                : diagnostic.severity == Severity::Warning ? "warning" : "info";
            out << "  " << level;
            if (!diagnostic.section.empty()) out << " [" << diagnostic.section << "]";
            if (!diagnostic.key.empty()) out << " " << diagnostic.key << ":";
            out << " " << diagnostic.message << "\n";
        }
    }
    return out.str();
}

namespace {
void json_escape(std::ostringstream &out, const std::string &value) {
    for (const char character : value) {
        switch (character) {
        case '"': out << "\\\""; break;
        case '\\': out << "\\\\"; break;
        case '\n': out << "\\n"; break;
        case '\r': out << "\\r"; break;
        case '\t': out << "\\t"; break;
        default:
            if (static_cast<unsigned char>(character) < 0x20) {
                char buffer[8];
                std::snprintf(buffer, sizeof(buffer), "\\u%04x", static_cast<unsigned char>(character));
                out << buffer;
            } else {
                out << character;
            }
        }
    }
}

void json_profile(std::ostringstream &out, const char *name, const Profile &profile) {
    out << "    \"" << name << "\": {\"scale\": " << profile.master << ", \"minBlend\": " << profile.min_blend
        << ", \"effective\": {";
    for (std::size_t bone = 0; bone < kBones.size(); ++bone) {
        if (bone != 0) out << ", ";
        out << "\"" << kBones[bone].label << "\": " << profile.effective[bone];
    }
    out << "}}";
}
} // namespace

std::string to_json(const CompileResult &result) {
    std::ostringstream out;
    const Config &config = result.config;
    out << "{\n  \"schema\": \"aurora-forge/jiggle-config/v1\",\n";
    out << "  \"enabled\": " << (config.enabled ? "true" : "false") << ",\n";
    out << "  \"mask\": " << config.mask << ",\n";
    out << "  \"maskBones\": [";
    bool first = true;
    for (const BoneInfo &bone : kBones) {
        if ((config.mask & (1u << bone.bit)) == 0) continue;
        if (!first) out << ", ";
        first = false;
        out << "\"" << bone.label << "\"";
    }
    out << "],\n";
    out << "  \"hotkey\": \"" << hotkey_name(config.hotkey_vk) << "\",\n";
    out << "  \"hotkeyVk\": " << config.hotkey_vk << ",\n";
    out << "  \"requireKnownBuild\": " << (config.require_known_build ? "true" : "false") << ",\n";
    out << "  \"legacyRvas\": " << (config.legacy_rvas ? "true" : "false") << ",\n";
    out << "  \"genderDetect\": " << (config.gender_detect ? "true" : "false") << ",\n";
    out << "  \"profiles\": {\n";
    json_profile(out, "shared", config.shared);
    out << ",\n";
    json_profile(out, "male", config.male);
    out << ",\n";
    json_profile(out, "female", config.female);
    out << "\n  },\n";
    out << "  \"diagnostics\": [";
    for (std::size_t index = 0; index < result.diagnostics.size(); ++index) {
        const Diagnostic &diagnostic = result.diagnostics[index];
        out << (index == 0 ? "\n" : ",\n");
        const char *level = diagnostic.severity == Severity::Error ? "error"
                            : diagnostic.severity == Severity::Warning ? "warning" : "info";
        out << "    {\"severity\": \"" << level << "\", \"section\": \"";
        json_escape(out, diagnostic.section);
        out << "\", \"key\": \"";
        json_escape(out, diagnostic.key);
        out << "\", \"message\": \"";
        json_escape(out, diagnostic.message);
        out << "\"}";
    }
    out << (result.diagnostics.empty() ? "]\n" : "\n  ]\n");
    out << "}\n";
    return out.str();
}

} // namespace aurora::jiggle
