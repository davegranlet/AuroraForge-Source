// Aurora Forge — BloodOverhaul rules model (cleanroom implementation from SPEC §4, §5, §6, §8).
//
// Two independent halves:
//   1. the 25-field floor/simulation apply plan, including the plausibility gate that the
//      reference uses to refuse writes on a layout it does not recognise;
//   2. the gear-stain / bleed-chance gates, expressed as the documented input→output shape.
//
// No write is ever performed here: the plan is a value object. Writing to a live process is
// out of scope for this item (SPEC §11.4).
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "blood_config.hpp"

namespace aurora::blood {

struct FloorField {
  std::uint32_t offset; // offset inside the game's blood-settings manager
  const char* name;
  float vanilla;   // value the reference expects to find on a known build
  float tolerance; // |value - vanilla| <= tolerance counts as "looks like the game's"
};

const FloorField* floor_fields();
constexpr std::size_t kFloorFieldCount = 25;

// Captured values, one per floor field, in floor_fields() order.
struct FloorBaseline {
  float value[kFloorFieldCount]{};
  bool valid[kFloorFieldCount]{}; // false = could not be read (refused / short read)
};

// Plausibility gate: the reference requires at least 18 of 25 fields to match.
constexpr int kMinPlausibleFields = 18;

int count_plausible(const FloorBaseline& baseline);

struct FieldWrite {
  std::uint32_t offset;
  float value;
  bool changed; // false -> the reference would skip the store
};

struct FloorPlan {
  bool enabled{false};
  int plausible{0};
  std::string reason; // human-readable, never empty
  std::vector<FieldWrite> writes;
};

FloorPlan plan_floor(const Config& cfg, const FloorBaseline& baseline);

// [Floor] Set_<id> wins over every multiplier; absent means "not set".
bool floor_set_override(const Config& cfg, std::uint32_t field_id, float* out);
// [Floor] Mult_<id>, default 1.0.
float floor_multiplier(const Config& cfg, std::uint32_t field_id);

// [Face] BleedChance over one percentage-table entry (0..BleedChanceMax).
int apply_bleed_chance(int vanilla_percent, float chance, int max_percent);

// [GearBlood] gate/curve. Semantics are the documented ones (SPEC §12 U3):
//   below StartAt -> nothing; then FaintStart..1 as blood approaches FullAt;
//   optionally nothing until mat blood exists; optionally only the bloodiest wrestler(s).
struct GearRule {
  float strength{0.95F};
  float faint_start{0.6F};
  float full_at{0.85F};
  float start_at{0.25F};
  float only_bloodiest{0.5F};
  float only_softness{0.15F};
  float only_min{0.002F};
  bool wait_for_mat_blood{true};
  float mat_fade_in{3.0F};
  float stain_scale{1.0F};
  float growth_softness{0.04F};
  float min_amount{0.04F};
};
GearRule read_gear_rule(const Config& cfg);

struct StainResult {
  float strength{0.0F};      // 0 = no stain
  float fade_in_seconds{0.0F};
  bool gated{false};         // true when a gate (not the curve) produced 0
  const char* reason{""};
};
StainResult gear_stain(const GearRule& rule, float blood_amount, float bloodiest_amount,
                       bool mat_blood_present);

} // namespace aurora::blood
