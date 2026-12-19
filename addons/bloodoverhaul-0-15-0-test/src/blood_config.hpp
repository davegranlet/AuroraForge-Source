// Aurora Forge — BloodOverhaul config/rules model (cleanroom).
//
// Reads the same INI surface that the reference plugin documents and reads (SPEC §7),
// but as a validated model: every key has a declared type, a default, and a closed range,
// unknown keys are reported instead of ignored, and nothing is ever written back to the file.
//
// No code, string table or constant that identifies the reference implementation is
// reproduced here; section and key names are the published user-facing configuration
// surface of the mod (SPEC §7), which any compatible tool has to read.
#pragma once

#include <cstdint>
#include <map>
#include <string>
#include <string_view>
#include <vector>

namespace aurora::blood {

// Where a key's default comes from, so callers can explain a value to a user.
enum class KeyOrigin : std::uint8_t {
  Core,      // data module: GetPrivateProfileStringA/IntA sites (SPEC §7.1)
  DxSchema,  // DX module: 75-entry table-driven loader (SPEC §7.2)
  Extension, // read by the reference but not documented in the shipped INI
};

struct KeySpec {
  const char* section;
  const char* key;
  float def;   // built-in default when the key is absent or empty
  float lo;    // inclusive clamp
  float hi;    // inclusive clamp
  bool is_flag;   // treated as 0/1; any non-zero value clamps to 1
  bool is_string; // kept verbatim in Config::strings, never parsed as a number
  KeyOrigin origin;
  const char* note; // nullable; short description of what the key drives
};

// The full known surface: 26 core keys, 75 DX-schema keys, and the extension keys.
const KeySpec* schema_begin();
const KeySpec* schema_end();
const KeySpec* find_spec(std::string_view section, std::string_view key);

struct ConfigValue {
  float value{0.0F};
  bool present{false}; // key existed with a non-empty value
};

struct Config {
  // "section/key" (both as written in the file, case-insensitive compare) -> value
  std::map<std::string, ConfigValue, std::less<>> values;

  std::vector<std::string> unknown_keys; // present in the file, not in the schema
  std::vector<std::string> clamped_keys; // present, out of range, clamped
  std::vector<std::string> bad_values;   // present, not parseable as a number
  std::vector<std::string> missing_keys; // in the schema, absent from the file

  bool has(std::string_view section, std::string_view key) const;
  float get(std::string_view section, std::string_view key) const; // clamps + defaults
  int geti(std::string_view section, std::string_view key) const;
  bool getb(std::string_view section, std::string_view key) const;
  std::string get_string(std::string_view section, std::string_view key,
                         std::string_view def) const; // for the string-valued keys

  // String-valued keys ([Normals] Set, [Scan] Keywords) are kept verbatim.
  std::map<std::string, std::string, std::less<>> strings;
};

// Parse an INI body. Never throws; malformed lines are collected in the result.
// Semantics: ';' or '#' at the start of a line is a comment, '[section]' opens a section,
// 'key=value' sets a key (first occurrence wins, matching the Win32 profile API),
// empty value means "use the default".
struct ParseReport {
  bool ok{true};
  std::vector<std::string> errors; // e.g. "line 12: value outside a section"
};
Config parse_ini(std::string_view text, ParseReport* report = nullptr);

// Read a file; returns false and fills `error` on failure.
bool load_ini_file(const std::string& path, Config* out, std::string* error);

// ---------------------------------------------------------------------------
// Gear-stain atlas gate (SPEC §8). The atlases accepted by the reference are
// DDS with a DX10 header, R8G8B8A8_UNORM, TEXTURE2D, 4..0x2000 per axis, <15 mips,
// and a full mip chain that fits the file.
// ---------------------------------------------------------------------------
struct DdsCheck {
  bool ok{false};
  const char* reason{""}; // static string, always set
  std::uint32_t width{0};
  std::uint32_t height{0};
  std::uint32_t mip_count{0};
  std::uint32_t dxgi_format{0};
  std::uint32_t resource_dimension{0};
  std::uint64_t required_bytes{0};
};
DdsCheck validate_gearstain_dds(const std::uint8_t* data, std::size_t size);

} // namespace aurora::blood
