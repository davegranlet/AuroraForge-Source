// Aurora Forge — JiggleForce-compatible tuning model.
//
// This header describes our own, independently written implementation of the
// configuration semantics documented in ../SPEC.md. It contains no code, text
// or data copied from the reference plug-in.
#pragma once

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::jiggle {

// The nine simulated soft-body bones the feature can drive.
enum class Area : std::uint8_t { Gut = 0, Lat = 1, Pec = 2, Quad = 3 };

struct BoneInfo {
    const char *per_bone_key;   // fine-tuning key, e.g. "GutCScale"
    const char *label;          // documentation label, e.g. "Gut_C"
    std::uint32_t bit;          // bit in the enabled mask
    Area area;
    std::uint32_t sim_param;    // game-side simulated-parameter id
    float default_gain;         // gain written when a record was never simulated
};

inline constexpr std::array<BoneInfo, 9> kBones{{
    {"GutCScale", "Gut_C", 0, Area::Gut, 36, 9.0f},
    {"GutLScale", "Gut_L", 1, Area::Gut, 37, 7.0f},
    {"GutRScale", "Gut_R", 2, Area::Gut, 38, 7.0f},
    {"LatLScale", "Lat_L", 3, Area::Lat, 49, 5.5f},
    {"LatRScale", "Lat_R", 4, Area::Lat, 50, 5.5f},
    {"PecLScale", "Pec_L", 5, Area::Pec, 60, 5.5f},
    {"PecRScale", "Pec_R", 6, Area::Pec, 61, 5.5f},
    {"QuadLScale", "Quad_L", 7, Area::Quad, 62, 10.0f},
    {"QuadRScale", "Quad_R", 8, Area::Quad, 63, 10.0f},
}};

inline constexpr std::array<const char *, 4> kAreaKeys{{"GutScale", "LatScale", "PecScale", "QuadScale"}};

// One tuning profile: [JiggleForce], [Male] or [Female].
struct Profile {
    float master = 1.0f;                    // "Scale"
    std::array<float, 4> area{{1.0f, 1.0f, 1.0f, 1.0f}};
    std::array<float, 9> bone{{1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f}};
    float min_blend = 0.0f;                 // "MinBlend"
    std::array<float, 9> effective{{1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f, 1.0f}};

    // Recomputes `effective` from master, area and per-bone values.
    void resolve();
};

enum class Gender : std::uint8_t { Unknown = 0, Male = 1, Female = 2 };

struct Config {
    bool enabled = true;                    // "Enabled"
    std::uint32_t mask = 0x1FF;             // "Mask", limited to the nine bone bits
    std::uint32_t hotkey_vk = 0x76;         // "Hotkey" resolved to a virtual-key code
    bool require_known_build = false;       // "RequireKnownBuild"
    bool legacy_rvas = false;               // "LegacyRvas"
    bool gender_detect = true;              // "GenderDetect"
    Profile shared;                         // [JiggleForce]
    Profile male;                           // [Male]
    Profile female;                         // [Female]

    // Selects the profile the game would use for a detected gender.
    const Profile &profile_for(Gender gender) const;
};

enum class Severity : std::uint8_t { Info, Warning, Error };

struct Diagnostic {
    Severity severity = Severity::Info;
    std::string section;
    std::string key;
    std::string message;
};

struct CompileResult {
    Config config;
    std::vector<Diagnostic> diagnostics;

    bool ok() const;
    std::size_t count(Severity severity) const;
};

// Parses an INI document. Never throws; problems are reported as diagnostics.
CompileResult compile_ini(const std::string &text);

// Deterministic report formats.
std::string to_text(const CompileResult &result);
std::string to_json(const CompileResult &result);

// Virtual-key helpers, shared by the config compiler and its tests.
bool parse_hotkey(const std::string &text, std::uint32_t &vk);
const char *hotkey_name(std::uint32_t vk);

} // namespace aurora::jiggle
