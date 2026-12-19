// Aurora Forge — BloodOverhaul rules model (cleanroom implementation from SPEC).
#include "blood_plan.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace aurora::blood {
namespace {

const FloorField kFloor[] = {
    {0x15C, "BlurParamX", 12.0F, 0.12F},
    {0x160, "BlurParamY", 2.0F, 0.02F},
    {0x164, "BlurParamZ", 2.5F, 0.025F},
    {0x1A4, "FadeInTimeA", 0.5F, 0.005F},
    {0x1A8, "FadeInTimeB", 6.0F, 0.06F},
    {0x1AC, "FadeInStartAlpha", 0.25F, 0.0025F},
    {0x1B0, "FadeInMidAlpha", 1.0F, 0.01F},
    {0x1B4, "FadeInFinalAlpha", 0.4F, 0.004F},
    {0x1BC, "SimTimeRandom", 5.0F, 0.05F},
    {0x1C0, "SimGravityTimeLimit", 2.0F, 0.02F},
    {0x1C4, "SimVelocityTimeLimit", 3.0F, 0.03F},
    {0x1C8, "GravityX", 0.0F, 1e-6F},
    {0x1CC, "GravityY", 15.0F, 0.15F},
    {0x1D0, "SimSpeed", 2.0F, 0.02F},
    {0x1D4, "BloodPlacementRadius", 6.0F, 0.06F},
    {0x1D8, "BloodPlacementAmount", 0.002F, 2.1e-5F},
    {0x1DC, "SimVelocityScale", 10.0F, 0.1F},
    {0x1E0, "GravityCenterVelocity", 5.0F, 0.05F},
    {0x1E8, "CenterDarkeningFactor", 0.9F, 0.009F},
    {0x1EC, "SplatterRadius", 25.0F, 0.25F},
    {0x1F0, "SplatterSpeed", 3.0F, 0.03F},
    {0x1F4, "EdgeClampFactorA", 2.0F, 0.02F},
    {0x1F8, "EdgeClampFactorB", 0.8F, 0.008F},
    {0x1FC, "EdgeClampFactorC", 0.95F, 0.0095F},
    {0x200, "EdgeRMultiplier", 0.35F, 0.0035F},
};

static_assert(sizeof(kFloor) / sizeof(kFloor[0]) == kFloorFieldCount, "floor field table size");

bool equals_ci(std::string_view a, std::string_view b) {
  if (a.size() != b.size()) return false;
  for (std::size_t i = 0; i < a.size(); ++i) {
    if (std::tolower(static_cast<unsigned char>(a[i])) !=
        std::tolower(static_cast<unsigned char>(b[i])))
      return false;
  }
  return true;
}

// The INI keys are spelled "Set_1AC" / "Mult_1AC"; the file's spelling is preserved in
// Config::values, so look the key up case-insensitively instead of rebuilding it.
const ConfigValue* find_dynamic(const Config& cfg, std::string_view section,
                                std::string_view wanted_key) {
  for (const auto& [id, value] : cfg.values) {
    const std::size_t slash = id.find('/');
    if (slash == std::string::npos) continue;
    if (!equals_ci(std::string_view(id).substr(0, slash), section)) continue;
    if (!equals_ci(std::string_view(id).substr(slash + 1), wanted_key)) continue;
    return &value;
  }
  return nullptr;
}

std::string field_key(const char* prefix, std::uint32_t id) {
  char buffer[24];
  std::snprintf(buffer, sizeof(buffer), "%s_%X", prefix, static_cast<unsigned>(id));
  return buffer;
}

float clamp01(float v) { return std::min(std::max(v, 0.0F), 1.0F); }

} // namespace

const FloorField* floor_fields() { return kFloor; }

int count_plausible(const FloorBaseline& baseline) {
  int n = 0;
  for (std::size_t i = 0; i < kFloorFieldCount; ++i) {
    if (!baseline.valid[i]) continue;
    const float v = baseline.value[i];
    if (!std::isfinite(v)) continue;
    if (std::fabs(v - kFloor[i].vanilla) <= kFloor[i].tolerance) ++n;
  }
  return n;
}

bool floor_set_override(const Config& cfg, std::uint32_t field_id, float* out) {
  const ConfigValue* v = find_dynamic(cfg, "Floor", field_key("Set", field_id));
  if (v == nullptr || !v->present) return false;
  if (out) *out = v->value;
  return true;
}

float floor_multiplier(const Config& cfg, std::uint32_t field_id) {
  const ConfigValue* v = find_dynamic(cfg, "Floor", field_key("Mult", field_id));
  if (v == nullptr || !v->present) return 1.0F;
  return std::isfinite(v->value) ? v->value : 1.0F;
}

FloorPlan plan_floor(const Config& cfg, const FloorBaseline& baseline) {
  FloorPlan plan;
  plan.plausible = count_plausible(baseline);
  if (plan.plausible < kMinPlausibleFields) {
    // Fail closed: the object does not look like the one this build was written against.
    plan.enabled = false;
    plan.reason = "layout not recognised (" + std::to_string(plan.plausible) + " of " +
                  std::to_string(kFloorFieldCount) + " fields plausible, need " +
                  std::to_string(kMinPlausibleFields) + "); no writes";
    return plan;
  }

  const float pool = cfg.get("Floor", "PoolSize");
  const float flow = cfg.get("Floor", "FlowSpeed");
  const float spread = cfg.get("Floor", "SpreadTime");
  const float edge_red = cfg.get("Floor", "EdgeRed");
  const float max_radius = cfg.get("Floor", "MaxSplatterRadius");

  for (std::size_t i = 0; i < kFloorFieldCount; ++i) {
    if (!baseline.valid[i]) continue;
    const float original = baseline.value[i];
    const float mult = floor_multiplier(cfg, kFloor[i].offset);
    float feature = original;

    switch (kFloor[i].offset) {
      case 0x1C0: // SimGravityTimeLimit
      case 0x1C4: // SimVelocityTimeLimit
        feature = original * spread;
        break;
      case 0x1D0: // SimSpeed
        feature = original * flow;
        break;
      case 0x1D4: // BloodPlacementRadius
      case 0x1D8: // BloodPlacementAmount
        feature = original * pool;
        break;
      case 0x1EC: // SplatterRadius
        feature = original * pool;
        break;
      case 0x200: // EdgeRMultiplier
        feature = original * edge_red;
        break;
      default:
        break;
    }

    float planned = feature * mult;
    if (kFloor[i].offset == 0x1EC) planned = std::min(planned, max_radius);

    float override_value = 0.0F;
    if (floor_set_override(cfg, kFloor[i].offset, &override_value)) planned = override_value;

    if (!std::isfinite(planned)) continue;
    plan.writes.push_back(FieldWrite{kFloor[i].offset, planned, planned != original});
  }

  plan.enabled = true;
  plan.reason = "ok (" + std::to_string(plan.plausible) + " of " +
                std::to_string(kFloorFieldCount) + " fields plausible)";
  return plan;
}

int apply_bleed_chance(int vanilla_percent, float chance, int max_percent) {
  if (max_percent < 0) max_percent = 0;
  if (vanilla_percent <= 0) return 0;
  const float scaled = static_cast<float>(vanilla_percent) * chance + 0.5F;
  int result = static_cast<int>(scaled); // trunc toward zero, as the reference does
  if (result > max_percent) result = max_percent;
  if (result < 1) result = 0;
  return result;
}

GearRule read_gear_rule(const Config& cfg) {
  GearRule r;
  r.strength = cfg.get("GearBlood", "Strength");
  r.faint_start = cfg.get("GearBlood", "FaintStart");
  r.full_at = cfg.get("GearBlood", "FullAt");
  r.start_at = cfg.get("GearBlood", "StartAt");
  r.only_bloodiest = cfg.get("GearBlood", "OnlyBloodiest");
  r.only_softness = cfg.get("GearBlood", "OnlyBloodiestSoftness");
  r.only_min = cfg.get("GearBlood", "OnlyBloodiestMin");
  r.wait_for_mat_blood = cfg.getb("GearBlood", "WaitForMatBlood");
  r.mat_fade_in = cfg.get("GearBlood", "MatFadeIn");
  r.stain_scale = cfg.get("GearBlood", "StainScale");
  r.growth_softness = cfg.get("GearBlood", "GrowthSoftness");
  r.min_amount = cfg.get("GearBlood", "MinAmount");
  return r;
}

StainResult gear_stain(const GearRule& rule, float blood_amount, float bloodiest_amount,
                       bool mat_blood_present) {
  StainResult out;
  if (blood_amount < rule.start_at) {
    out.gated = true;
    out.reason = "below StartAt";
    return out;
  }
  if (rule.wait_for_mat_blood && !mat_blood_present) {
    out.gated = true;
    out.reason = "waiting for mat blood";
    return out;
  }
  if (blood_amount < rule.min_amount) {
    out.gated = true;
    out.reason = "below MinAmount";
    return out;
  }

  float gate = 1.0F;
  if (bloodiest_amount > rule.only_min && rule.only_softness > 0.0F) {
    const float share = blood_amount / bloodiest_amount;
    const float lo = rule.only_bloodiest - rule.only_softness;
    const float hi = rule.only_bloodiest + rule.only_softness;
    if (share <= lo) {
      out.gated = true;
      out.reason = "not among the bloodiest";
      return out;
    }
    if (share < hi) {
      const float t = clamp01((share - lo) / (hi - lo));
      gate = t * t * (3.0F - 2.0F * t); // smooth ramp around OnlyBloodiest
    }
  }

  const float span = std::max(rule.full_at - rule.start_at, 1e-4F);
  const float t = clamp01((blood_amount - rule.start_at) / span);
  const float curve = rule.faint_start + (1.0F - rule.faint_start) * t;
  out.strength = std::max(0.0F, curve * rule.strength * gate);
  out.fade_in_seconds = rule.mat_fade_in;
  out.reason = out.strength > 0.0F ? "ok" : "curve produced zero";
  return out;
}

} // namespace aurora::blood
