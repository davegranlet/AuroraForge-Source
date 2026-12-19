// Aurora Forge — BloodOverhaul config/rules model (cleanroom implementation from SPEC).
#include "blood_config.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <cstdlib>
#include <fstream>
#include <sstream>

namespace aurora::blood {
namespace {

using O = KeyOrigin;

// Values are clamped to a closed range we chose for safety; the reference has no range
// checks at all (SPEC §7). Ranges are wide enough that every documented setting fits.
#define K(sec, key, def, lo, hi) {sec, key, def, lo, hi, false, false, O::Core, nullptr}
#define X(sec, key, def, lo, hi) {sec, key, def, lo, hi, false, false, O::DxSchema, nullptr}
#define E(sec, key, def, lo, hi) {sec, key, def, lo, hi, false, false, O::Extension, nullptr}
#define F(sec, key, def) {sec, key, def, 0.0F, 1.0F, true, false, O::DxSchema, nullptr}
#define S(sec, key, def) {sec, key, 0.0F, 0.0F, 0.0F, false, true, O::Core, def}

const KeySpec kSchema[] = {
    // ---- core / data module (SPEC §7.1) -------------------------------------
    K("General", "ApplyIntervalMs", 500.0F, 50.0F, 10000.0F),
    K("Floor", "NoFade", 1.0F, 0.0F, 1.0F),
    K("Floor", "PoolSize", 1.35F, 0.0F, 16.0F),
    K("Floor", "FlowSpeed", 1.5F, 0.0F, 16.0F),
    K("Floor", "SpreadTime", 1.3F, 0.0F, 32.0F),
    K("Floor", "EdgeRed", 0.5F, 0.0F, 8.0F),
    K("Floor", "MaxSplatterRadius", 48.0F, 1.0F, 128.0F),
    K("Face", "BleedChance", 2.0F, 0.0F, 20.0F),
    K("Face", "BleedChanceMax", 100.0F, 1.0F, 100.0F),
    K("Face", "BloodBrightness", 0.75F, 0.0F, 4.0F),
    K("Face", "DecalMult_2C", 1.0F, 0.0F, 8.0F),
    K("Face", "DecalMult_30", 1.0F, 0.0F, 8.0F),
    K("Face", "DecalMult_34", 1.0F, 0.0F, 8.0F),
    K("Normals", "Enabled", 1.0F, 0.0F, 1.0F),
    K("Normals", "FirstScanDelayMs", 0.0F, 0.0F, 600000.0F),
    K("Normals", "FastScanForMs", 240000.0F, 0.0F, 3600000.0F),
    K("Normals", "RescanIntervalMs", 20000.0F, 1000.0F, 3600000.0F),
    S("Normals", "Set", "normal"),
    K("Gear", "Enabled", 0.0F, 0.0F, 1.0F),
    K("GearBlood", "Enabled", 1.0F, 0.0F, 1.0F),
    K("DX", "Enabled", 1.0F, 0.0F, 1.0F),
    K("DX", "HeapExtra", 512.0F, 0.0F, 65536.0F),
    K("Debug", "DevTools", 0.0F, 0.0F, 1.0F),
    S("Debug", "PatternCheck", ""),
    K("Keys", "ReloadIni", 120.0F, 1.0F, 255.0F),
    K("Keys", "Snapshot", 119.0F, 1.0F, 255.0F),
    K("Keys", "ShaderScan", 122.0F, 1.0F, 255.0F),
    S("Scan", "Keywords", ""),
    K("Shaders", "HeadBody", 1.0F, 0.0F, 1.0F),

    // ---- DX schema, 75 keys, table order of SPEC §7.2 -----------------------
    X("GearBlood", "Strength", 0.95F, 0.0F, 64.0F),
    F("GearBlood", "DebugView", 0.0F),
    X("GearBlood", "BodyGain", 3.5F, 0.0F, 64.0F),
    X("GearBlood", "HeadGain", 3.5F, 0.0F, 64.0F),
    X("GearBlood", "TintR", 0.45F, 0.0F, 4.0F),
    X("GearBlood", "TintG", 0.012F, 0.0F, 4.0F),
    X("GearBlood", "TintB", 0.016F, 0.0F, 4.0F),
    X("GearBlood", "MinAmount", 0.04F, 0.0F, 1.0F),
    X("GearBlood", "DarkR", 0.25F, 0.0F, 4.0F),
    X("GearBlood", "DarkG", 0.007F, 0.0F, 4.0F),
    X("GearBlood", "DarkB", 0.011F, 0.0F, 4.0F),
    X("GearBlood", "StainScale", 1.0F, 0.05F, 8.0F),
    X("GearBlood", "GrowthSoftness", 0.04F, 0.0F, 1.0F),
    X("GearBlood", "TransSoak", 0.5F, 0.0F, 1.0F),
    X("GearBlood", "FaintStart", 0.3F, 0.0F, 1.0F),
    X("GearBlood", "FullAt", 0.85F, 0.0F, 1.0F),
    X("GearBlood", "StartAt", 0.4F, 0.0F, 1.0F),
    F("GearBlood", "WaitForMatBlood", 1.0F),
    X("GearBlood", "MatFadeIn", 3.0F, 0.0F, 60.0F),
    X("GearBlood", "OnlyBloodiest", 0.5F, 0.0F, 1.0F),
    X("GearBlood", "OnlyBloodiestSoftness", 0.15F, 0.0F, 1.0F),
    X("GearBlood", "OnlyBloodiestMin", 0.002F, 0.0F, 1.0F),

    X("FloorColor", "R", 0.28F, 0.0F, 4.0F),
    X("FloorColor", "G", 0.008F, 0.0F, 4.0F),
    X("FloorColor", "B", 0.012F, 0.0F, 4.0F),
    X("FloorColor", "Mix", 0.9F, 0.0F, 1.0F),
    X("FloorColor", "AlphaBoost", 2.0F, 0.0F, 64.0F),
    F("FloorColor", "Enabled", 1.0F),

    X("BodyRelief", "Strength", 3.0F, 0.0F, 64.0F),
    X("BodyRelief", "Mip", 1.0F, 0.0F, 8.0F),
    X("BodyRelief", "Flatten", 0.0F, 0.0F, 1.0F),
    F("BodyRelief", "Enabled", 1.0F),

    X("HeadRelief", "Strength", 25.0F, 0.0F, 64.0F),
    X("HeadRelief", "Mip", 0.0F, 0.0F, 8.0F),
    X("HeadRelief", "Flatten", 0.5F, 0.0F, 1.0F),
    F("HeadRelief", "Enabled", 1.0F),

    X("Sweat", "BodyDropSize", 2.6F, 0.0F, 32.0F),
    X("Sweat", "BodyBuildup", 2.7F, 0.0F, 32.0F),
    X("Sweat", "BodyDropRoughness", 0.12F, 0.0F, 1.0F),
    X("Sweat", "BodySheen", 1.6F, 0.0F, 8.0F),
    X("Sweat", "FaceDropSize", 4.5F, 0.0F, 32.0F),
    X("Sweat", "FaceBuildup", 2.7F, 0.0F, 32.0F),
    X("Sweat", "FaceDropRoughness", 0.12F, 0.0F, 1.0F),
    X("Sweat", "FaceSheen", 1.6F, 0.0F, 8.0F),
    F("Sweat", "DropFull", 1.0F),
    X("Sweat", "Floor", 0.0F, 0.0F, 1.0F),
    X("Sweat", "SheenGloss", 0.6F, 0.0F, 1.0F),
    X("Sweat", "SheenRoughness", 0.22F, 0.0F, 1.0F),
    F("Sweat", "DropGlossEverywhere", 1.0F),
    X("Sweat", "MaxCoverage", 0.75F, 0.0F, 0.99F),
    X("Sweat", "FarGlossFadeStart", 2.5F, 0.0F, 8.0F),
    X("Sweat", "FarGlossFadeRange", 2.0F, 0.0F, 8.0F),
    F("Sweat", "FarGlossFade", 1.0F),
    F("Sweat", "Enabled", 1.0F),

    X("SkinBlood", "Brightness", 0.8F, 0.0F, 4.0F),

    X("HairBlood", "Resist", 0.35F, 0.0F, 1.0F),
    X("HairBlood", "RoughStart", 0.6F, 0.0F, 1.0F),
    X("HairBlood", "RoughRange", 0.3F, 0.0F, 1.0F),
    F("HairBlood", "Enabled", 1.0F),

    X("HandBlood", "Gain", 3.5F, 0.0F, 64.0F),
    X("HandBlood", "Coverage", 0.45F, 0.0F, 0.85F),
    X("HandBlood", "NoiseScale", 24.0F, 1.0F, 512.0F),
    F("HandBlood", "Enabled", 1.0F),
    X("HandBlood", "R", 0.3F, 0.0F, 4.0F),
    X("HandBlood", "G", 0.012F, 0.0F, 4.0F),
    X("HandBlood", "B", 0.012F, 0.0F, 4.0F),
    X("HandBlood", "Edge", 0.1F, 0.0F, 1.0F),

    X("FaceBloodSpread", "Spread", 1.5F, 0.0F, 32.0F),
    X("FaceBloodSpread", "Mip", 3.0F, 0.0F, 8.0F),
    X("FaceBloodSpread", "AlphaGain", 1.25F, 0.0F, 8.0F),
    F("FaceBloodSpread", "Enabled", 1.0F),

    X("BloodSpread", "Spread", 1.5F, 0.0F, 32.0F),
    X("BloodSpread", "Mip", 3.0F, 0.0F, 8.0F),
    X("BloodSpread", "AlphaGain", 1.25F, 0.0F, 8.0F),
    F("BloodSpread", "Enabled", 1.0F),
};

#undef K
#undef X
#undef E
#undef F
#undef S

constexpr std::size_t kSchemaCount = sizeof(kSchema) / sizeof(kSchema[0]);

std::string join(std::string_view section, std::string_view key) {
  std::string out;
  out.reserve(section.size() + key.size() + 1);
  out.append(section).push_back('/');
  out.append(key);
  return out;
}

std::string lower(std::string_view in) {
  std::string out(in);
  for (char& c : out) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return out;
}

std::string_view trim(std::string_view in) {
  std::size_t b = 0, e = in.size();
  while (b < e && std::isspace(static_cast<unsigned char>(in[b]))) ++b;
  while (e > b && std::isspace(static_cast<unsigned char>(in[e - 1]))) --e;
  return in.substr(b, e - b);
}

// The 25 field ids the reference loader probes with Set_%X / Mult_%X (SPEC §4). Any other id
// is not a key that loader reads, so it is reported as unknown rather than stored.
bool dynamic_floor_id(std::string_view key, std::uint32_t* id) {
  static const std::uint32_t kIds[] = {
      0x15C, 0x160, 0x164, 0x1A4, 0x1A8, 0x1AC, 0x1B0, 0x1B4, 0x1BC, 0x1C0, 0x1C4, 0x1C8,
      0x1CC, 0x1D0, 0x1D4, 0x1D8, 0x1DC, 0x1E0, 0x1E8, 0x1EC, 0x1F0, 0x1F4, 0x1F8, 0x1FC,
      0x200,
  };
  const std::string lowered = lower(key);
  std::size_t at = 0;
  if (lowered.rfind("set_", 0) == 0) {
    at = 4;
  } else if (lowered.rfind("mult_", 0) == 0) {
    at = 5;
  } else {
    return false;
  }
  const std::string digits = lowered.substr(at);
  if (digits.empty()) return false;
  char* end = nullptr;
  const unsigned long v = std::strtoul(digits.c_str(), &end, 16);
  if (end == nullptr || *end != '\0') return false;
  for (std::uint32_t known : kIds) {
    if (known == static_cast<std::uint32_t>(v)) {
      if (id) *id = known;
      return true;
    }
  }
  return false;
}

bool equals_ci(std::string_view a, std::string_view b) {
  if (a.size() != b.size()) return false;
  for (std::size_t i = 0; i < a.size(); ++i) {
    if (std::tolower(static_cast<unsigned char>(a[i])) !=
        std::tolower(static_cast<unsigned char>(b[i])))
      return false;
  }
  return true;
}

bool parse_number(std::string_view text, float* out) {  std::string tmp(text);
  char* end = nullptr;
  const double v = std::strtod(tmp.c_str(), &end);
  if (end == tmp.c_str()) return false;
  while (end && *end != '\0' && std::isspace(static_cast<unsigned char>(*end))) ++end;
  if (end && *end != '\0') return false; // trailing garbage: reject, atof would accept
  if (!std::isfinite(v)) return false;
  *out = static_cast<float>(v);
  return true;
}

} // namespace

const KeySpec* schema_begin() { return kSchema; }
const KeySpec* schema_end() { return kSchema + kSchemaCount; }

const KeySpec* find_spec(std::string_view section, std::string_view key) {
  for (const KeySpec& spec : kSchema) {
    if (lower(spec.section) == lower(section) && lower(spec.key) == lower(key)) return &spec;
  }
  return nullptr;
}

bool Config::has(std::string_view section, std::string_view key) const {
  const auto it = values.find(join(section, key));
  return it != values.end() && it->second.present;
}

float Config::get(std::string_view section, std::string_view key) const {
  const KeySpec* spec = find_spec(section, key);
  const float def = spec ? spec->def : 0.0F;
  const auto it = values.find(join(section, key));
  if (it == values.end() || !it->second.present) return def;
  float v = it->second.value;
  if (spec) {
    if (spec->is_flag) v = (v != 0.0F) ? 1.0F : 0.0F;
    v = std::min(std::max(v, spec->lo), spec->hi);
  }
  return v;
}

int Config::geti(std::string_view section, std::string_view key) const {
  return static_cast<int>(std::lround(get(section, key)));
}

bool Config::getb(std::string_view section, std::string_view key) const {
  return get(section, key) != 0.0F;
}

std::string Config::get_string(std::string_view section, std::string_view key,
                               std::string_view def) const {
  const auto it = strings.find(join(section, key));
  return it == strings.end() ? std::string(def) : it->second;
}

Config parse_ini(std::string_view text, ParseReport* report) {
  Config cfg;
  ParseReport local;
  if (!report) report = &local;

  std::string section;
  std::size_t line_no = 0;
  std::size_t pos = 0;
  while (pos <= text.size()) {
    const std::size_t nl = text.find('\n', pos);
    std::string_view line = text.substr(pos, nl == std::string_view::npos ? std::string_view::npos : nl - pos);
    pos = (nl == std::string_view::npos) ? text.size() + 1 : nl + 1;
    ++line_no;
    if (!line.empty() && line.back() == '\r') line.remove_suffix(1);
    const std::string_view t = trim(line);
    if (t.empty() || t.front() == ';' || t.front() == '#') continue;
    if (t.front() == '[') {
      const std::size_t close = t.find(']');
      if (close == std::string_view::npos) {
        report->errors.push_back("line " + std::to_string(line_no) + ": unterminated section header");
        report->ok = false;
        continue;
      }
      section = std::string(trim(t.substr(1, close - 1)));
      continue;
    }
    const std::size_t eq = t.find('=');
    if (eq == std::string_view::npos) {
      report->errors.push_back("line " + std::to_string(line_no) + ": expected key=value");
      report->ok = false;
      continue;
    }
    if (section.empty()) {
      report->errors.push_back("line " + std::to_string(line_no) + ": value outside a section");
      report->ok = false;
      continue;
    }
    const std::string key(trim(t.substr(0, eq)));
    const std::string_view raw = trim(t.substr(eq + 1));
    const std::string id = join(section, key);
    if (cfg.values.count(id) || cfg.strings.count(id)) continue; // first occurrence wins

    const KeySpec* spec = find_spec(section, key);
    const bool dynamic_floor =
        spec == nullptr && equals_ci(section, "Floor") && dynamic_floor_id(key, nullptr);
    if (spec == nullptr && !dynamic_floor) {
      cfg.unknown_keys.push_back(id);
      continue;
    }
    if (spec != nullptr && spec->is_string) {
      cfg.strings.emplace(id, std::string(raw)); // empty stays empty, first wins
      continue;
    }
    if (raw.empty()) {
      // Empty means "use the default"; record it so a later duplicate key does not win.
      cfg.values.emplace(id, ConfigValue{0.0F, false});
      continue;
    }
    float v = 0.0F;
    if (!parse_number(raw, &v)) {
      cfg.bad_values.push_back(id);
      continue;
    }
    float clamped = 0.0F;
    float bounded = 0.0F;
    if (spec != nullptr) {
      clamped = spec->is_flag ? (v != 0.0F ? 1.0F : 0.0F) : v;
      bounded = std::min(std::max(clamped, spec->lo), spec->hi);
    } else {
      // Dynamic Set_/Mult_ keys are free floats (the reference passes them to atof), but we
      // still refuse non-finite values, which the model cannot express.
      clamped = bounded = v;
    }
    if (bounded != clamped) cfg.clamped_keys.push_back(id);
    cfg.values.emplace(id, ConfigValue{bounded, true});
  }

  for (const KeySpec& spec : kSchema) {
    const std::string id = join(spec.section, spec.key);
    if (!cfg.values.count(id) && !cfg.strings.count(id)) cfg.missing_keys.push_back(id);
  }
  return cfg;
}

bool load_ini_file(const std::string& path, Config* out, std::string* error) {
  std::ifstream in(path, std::ios::binary);
  if (!in) {
    if (error) *error = "cannot open " + path;
    return false;
  }
  std::ostringstream buffer;
  buffer << in.rdbuf();
  *out = parse_ini(buffer.str());
  return true;
}

// ---------------------------------------------------------------------------

namespace {
constexpr std::uint32_t kDdsMagic = 0x20534444U;  // "DDS "
constexpr std::uint32_t kFourCcDx10 = 0x30315844U; // "DX10"
constexpr std::uint32_t kDxgiR8G8B8A8Unorm = 28U;
constexpr std::uint32_t kTexture2D = 3U;
constexpr std::uint64_t kDx10HeaderBytes = 148U; // 4 magic + 124 header + 20 DX10
constexpr std::uint64_t kMaxBytes = 0x6000000ULL;

std::uint32_t rd32(const std::uint8_t* d, std::size_t off) {
  return static_cast<std::uint32_t>(d[off]) | (static_cast<std::uint32_t>(d[off + 1]) << 8) |
         (static_cast<std::uint32_t>(d[off + 2]) << 16) | (static_cast<std::uint32_t>(d[off + 3]) << 24);
}

DdsCheck fail(DdsCheck c, const char* why) {
  c.ok = false;
  c.reason = why;
  return c;
}
} // namespace

DdsCheck validate_gearstain_dds(const std::uint8_t* data, std::size_t size) {
  DdsCheck c;
  if (data == nullptr) return fail(c, "no buffer");
  if (size <= 0x95) return fail(c, "file smaller than a DDS header");
  if (size >= kMaxBytes) return fail(c, "file larger than the loader's 96 MiB cap");
  if (rd32(data, 0) != kDdsMagic) return fail(c, "missing 'DDS ' magic");
  c.height = rd32(data, 0x0C);
  c.width = rd32(data, 0x10);
  c.mip_count = rd32(data, 0x1C);
  if (c.mip_count < 1) return fail(c, "no mip levels");
  if (c.mip_count >= 15) return fail(c, "more than 14 mip levels");
  if (rd32(data, 0x54) != kFourCcDx10) return fail(c, "no DX10 header (fourCC != DX10)");
  if (size < kDx10HeaderBytes) return fail(c, "truncated DX10 header");
  c.dxgi_format = rd32(data, 0x80);
  c.resource_dimension = rd32(data, 0x84);
  if (c.dxgi_format != kDxgiR8G8B8A8Unorm) return fail(c, "DXGI format is not R8G8B8A8_UNORM (28)");
  if (c.resource_dimension != kTexture2D) return fail(c, "resource dimension is not TEXTURE2D (3)");
  if (c.width <= 3 || c.height <= 3) return fail(c, "texture smaller than 4x4");
  if (c.width > 0x2000 || c.height > 0x2000) return fail(c, "texture larger than 8192 per axis");

  // Full R8G8B8A8 mip chain, as the loader sizes it (width>>i and height>>i, min 1).
  std::uint64_t needed = kDx10HeaderBytes;
  for (std::uint32_t i = 0; i < c.mip_count; ++i) {
    const std::uint64_t w = std::max<std::uint32_t>(1U, c.width >> i);
    const std::uint64_t h = std::max<std::uint32_t>(1U, c.height >> i);
    needed += w * h * 4U;
  }
  c.required_bytes = needed;
  if (needed > size) return fail(c, "mip chain does not fit in the file");
  c.ok = true;
  c.reason = "ok";
  return c;
}

} // namespace aurora::blood
