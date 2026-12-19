// Offline tests for the BloodOverhaul config/rules/anchor slice. No game, no D3D12, no I/O
// beyond reading the optional INI path handed to the runner.
//
//   clang++ -std=c++20 -O2 -Wall -Wextra -Werror -I src src/blood_config.cpp \
//           src/blood_plan.cpp src/blood_anchor.cpp tests/test_core.cpp -o test_core.exe
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "blood_anchor.hpp"
#include "blood_config.hpp"
#include "blood_plan.hpp"

namespace {

int g_checks = 0;
int g_failures = 0;

void check(bool ok, const char* what, int line) {
  ++g_checks;
  if (!ok) {
    ++g_failures;
    std::printf("FAIL line %d: %s\n", line, what);
  }
}

#define CHECK(expr) check((expr), #expr, __LINE__)
#define CHECK_NEAR(a, b) check(std::fabs((a) - (b)) < 1e-4F, #a " ~= " #b, __LINE__)

using namespace aurora::blood;

Config sample_config() {
  static const char* text =
      "; synthetic test configuration (ours, models the documented key surface)\r\n"
      "[General]\r\n"
      "ApplyIntervalMs = 750\r\n"
      "\r\n"
      "[Floor]\r\n"
      "NoFade=0\r\n"
      "PoolSize=2\r\n"
      "MaxSplatterRadius=40\r\n"
      "Set_1AC=0.75\r\n"
      "Mult_1EC=0.5\r\n"
      "Set_9FF=1\r\n"           // not a known field id: must be reported, never applied
      "FlowSpeed=not_a_number\r\n"
      "\r\n"
      "[Face]\r\n"
      "BleedChance=999\r\n"     // out of range: clamped to 20
      "\r\n"
      "[Keys]\r\n"
      "ReloadIni=103\r\n"
      "ReloadIni=104\r\n"       // duplicate: first wins, like GetPrivateProfileStringA
      "\r\n"
      "[Normals]\r\n"
      "Set=strong\r\n"
      "\r\n"
      "[Unknown]\r\n"
      "Whatever=1\r\n"
      "\r\n"
      "[GearBlood]\r\n"
      "StartAt=0.25\r\n"
      "FullAt=0.85\r\n"
      "FaintStart=0.6\r\n"
      "WaitForMatBlood=1\r\n"
      "MatFadeIn=3\r\n"
      "OnlyBloodiest=0.5\r\n"
      "OnlyBloodiestSoftness=0.15\r\n"
      "OnlyBloodiestMin=0.002\r\n"
      "MinAmount=0.04\r\n";
  return parse_ini(text);
}

void test_config_basics() {
  const Config cfg = sample_config();
  CHECK_NEAR(cfg.get("General", "ApplyIntervalMs"), 750.0F);
  CHECK(cfg.getb("Floor", "NoFade") == false);
  CHECK_NEAR(cfg.get("Floor", "PoolSize"), 2.0F);
  CHECK_NEAR(cfg.get("Face", "BleedChance"), 20.0F); // clamped
  CHECK(cfg.geti("Keys", "ReloadIni") == 103);        // first occurrence wins
  CHECK(cfg.get_string("Normals", "Set", "normal") == "strong");

  // A key that is absent falls back to the modifier's built-in default, not to vanilla.
  CHECK_NEAR(cfg.get("Floor", "FlowSpeed"), 1.5F);
  CHECK_NEAR(cfg.get("Floor", "EdgeRed"), 0.5F);
  CHECK_NEAR(cfg.get("BloodSpread", "Mip"), 3.0F);
  CHECK(cfg.getb("BloodSpread", "Enabled"));

  CHECK(cfg.has("Floor", "Set_1AC"));
  CHECK(!cfg.has("Floor", "Set_1AD"));
  CHECK(!cfg.has("Floor", "Set_9FF")); // dynamic key, never a schema entry

  bool saw_unknown = false;
  for (const auto& k : cfg.unknown_keys) {
    if (k == "Floor/Set_9FF" || k == "Unknown/Whatever") saw_unknown = true;
  }
  CHECK(saw_unknown);
  CHECK(!cfg.clamped_keys.empty());
  CHECK(!cfg.bad_values.empty());
  CHECK(cfg.bad_values.front() == "Floor/FlowSpeed");
}

void test_config_schema_edges() {
  // Empty value means "default", as with GetPrivateProfileStringA.
  const Config cfg = parse_ini("[Floor]\nPoolSize=\nPoolSize=9\n");
  CHECK_NEAR(cfg.get("Floor", "PoolSize"), 1.35F);

  // Unknown keys are reported, not silently ignored.
  const Config cfg2 = parse_ini("[Nope]\nKey=1\n");
  CHECK(cfg2.unknown_keys.size() == 1);

  // A malformed line is a reportable error, not a silent skip.
  ParseReport report;
  parse_ini("[Floor]\nthis line has no equals\n", &report);
  CHECK(!report.ok);
  CHECK(report.errors.size() == 1);

  // Values with trailing garbage are rejected (the reference's atof would accept them).
  const Config cfg3 = parse_ini("[Floor]\nPoolSize=1.5x\n");
  CHECK(!cfg3.has("Floor", "PoolSize"));
  CHECK(cfg3.bad_values.size() == 1);

  // Flags clamp any non-zero to 1.
  const Config cfg4 = parse_ini("[Floor]\nNoFade=7\n");
  CHECK_NEAR(cfg4.get("Floor", "NoFade"), 1.0F);
}

void put32(std::vector<std::uint8_t>& b, std::size_t at, std::uint32_t v) {
  b[at + 0] = static_cast<std::uint8_t>(v & 0xFF);
  b[at + 1] = static_cast<std::uint8_t>((v >> 8) & 0xFF);
  b[at + 2] = static_cast<std::uint8_t>((v >> 16) & 0xFF);
  b[at + 3] = static_cast<std::uint8_t>((v >> 24) & 0xFF);
}

std::vector<std::uint8_t> make_dds(std::uint32_t w, std::uint32_t h, std::uint32_t mips,
                                   std::uint32_t four_cc, std::uint32_t format,
                                   std::uint32_t dimension, std::size_t pad) {
  std::vector<std::uint8_t> b(148, 0);
  put32(b, 0, 0x20534444U);  // "DDS "
  put32(b, 4, 124);          // header size
  put32(b, 0x0C, h);         // height
  put32(b, 0x10, w);         // width
  put32(b, 0x1C, mips);      // mip count
  put32(b, 0x54, four_cc);   // ddspf.dwFourCC
  put32(b, 0x80, format);    // DX10 dxgiFormat
  put32(b, 0x84, dimension); // DX10 resourceDimension
  std::size_t chain = 0;
  for (std::uint32_t i = 0; i < mips; ++i) {
    const std::size_t mw = w >> i ? w >> i : 1;
    const std::size_t mh = h >> i ? h >> i : 1;
    chain += mw * mh * 4;
  }
  b.resize(148 + chain + pad, 0);
  return b;
}

void test_dds_gate() {
  {
    const auto d = make_dds(64, 64, 7, 0x30315844U, 28, 3, 0);
    const DdsCheck c = validate_gearstain_dds(d.data(), d.size());
    CHECK(c.ok);
    CHECK(c.width == 64 && c.height == 64);
    CHECK(c.mip_count == 7);
    CHECK(c.required_bytes == d.size());
  }
  {
    const auto d = make_dds(64, 64, 1, 0x30315844U, 28, 3, 0);
    auto bad = d;
    put32(bad, 0, 0x20534445U); // "DDX"
    CHECK(!validate_gearstain_dds(bad.data(), bad.size()).ok);
  }
  {
    const auto d = make_dds(64, 64, 1, 0x31545844U, 28, 3, 0); // DXT1 fourCC, no DX10
    const DdsCheck c = validate_gearstain_dds(d.data(), d.size());
    CHECK(!c.ok);
    CHECK(std::strstr(c.reason, "DX10") != nullptr);
  }
  {
    const auto d = make_dds(64, 64, 1, 0x30315844U, 87, 3, 0); // B8G8R8A8
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  {
    const auto d = make_dds(64, 64, 1, 0x30315844U, 28, 4, 0); // TEXTURE3D
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  {
    auto d = make_dds(64, 64, 1, 0x30315844U, 28, 3, 0);
    put32(d, 0x1C, 15); // too many mips
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  {
    auto d = make_dds(2, 2, 1, 0x30315844U, 28, 3, 0);
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  {
    auto d = make_dds(4096, 4096, 1, 0x30315844U, 28, 3, 0); // 67 MB, under the size cap
    CHECK(validate_gearstain_dds(d.data(), d.size()).ok);
    put32(d, 0x10, 8193); // one past the largest accepted axis
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  {
    auto d = make_dds(4096, 4096, 1, 0x30315844U, 28, 3, 0x2000000ULL); // over the 96 MiB cap
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  {
    auto d = make_dds(64, 64, 1, 0x30315844U, 28, 3, 0);
    d.resize(100); // truncated
    CHECK(!validate_gearstain_dds(d.data(), d.size()).ok);
  }
  { CHECK(!validate_gearstain_dds(nullptr, 0).ok); }
}

FloorBaseline vanilla_baseline() {
  FloorBaseline b;
  const FloorField* f = floor_fields();
  for (std::size_t i = 0; i < kFloorFieldCount; ++i) {
    b.value[i] = f[i].vanilla;
    b.valid[i] = true;
  }
  return b;
}

void test_floor_plan() {
  const Config cfg = sample_config();
  const FloorBaseline base = vanilla_baseline();
  CHECK(count_plausible(base) == 25);

  const FloorPlan plan = plan_floor(cfg, base);
  CHECK(plan.enabled);
  CHECK(plan.plausible == 25);
  CHECK(plan.writes.size() == kFloorFieldCount);

  // Default multipliers: 1 -> unchanged, and the plan still reports them as no-ops.
  bool found_gravity_x = false, found_spread = false, found_speed = false, found_radius = false,
       found_edge = false, found_set = false, found_mult = false;
  for (const FieldWrite& w : plan.writes) {
    if (w.offset == 0x1C8) { // GravityX: no feature multiplier, Mult default 1
      found_gravity_x = true;
      CHECK(!w.changed);
      CHECK_NEAR(w.value, 0.0F);
    }
    if (w.offset == 0x1C0) { // SimGravityTimeLimit * SpreadTime(1.3)
      found_spread = true;
      CHECK_NEAR(w.value, 2.0F * 1.3F);
    }
    if (w.offset == 0x1D0) { // SimSpeed * FlowSpeed(1.5)
      found_speed = true;
      CHECK_NEAR(w.value, 2.0F * 1.5F);
    }
    if (w.offset == 0x1EC) { // SplatterRadius: Mult_1EC=0.5, then * PoolSize(2), cap 40
      found_mult = true;
      CHECK_NEAR(w.value, 25.0F * 2.0F * 0.5F); // nets to the original, so no store
      CHECK(!w.changed);
    }
    if (w.offset == 0x200) { // EdgeRMultiplier * EdgeRed(0.5)
      found_edge = true;
      CHECK_NEAR(w.value, 0.35F * 0.5F);
    }
    if (w.offset == 0x1AC) { // FadeInStartAlpha: Set_1AC=0.75 wins over everything
      found_set = true;
      CHECK_NEAR(w.value, 0.75F);
      CHECK(w.changed);
    }
    if (w.offset == 0x1D4) { // BloodPlacementRadius * PoolSize
      found_radius = true;
      CHECK_NEAR(w.value, 6.0F * 2.0F);
    }
  }
  CHECK(found_gravity_x && found_spread && found_speed && found_radius && found_edge &&
        found_set && found_mult);

  // SplatterRadius cap.
  const Config capped = parse_ini("[Floor]\nPoolSize=8\nMaxSplatterRadius=40\n");
  const FloorPlan cap_plan = plan_floor(capped, base);
  for (const FieldWrite& w : cap_plan.writes) {
    if (w.offset == 0x1EC) {
      CHECK_NEAR(w.value, 40.0F);
      CHECK(w.changed);
    }
  }

  // Fail closed on a layout that does not look like the game's.
  FloorBaseline zeros;
  for (std::size_t i = 0; i < kFloorFieldCount; ++i) zeros.valid[i] = true;
  const FloorPlan refused = plan_floor(cfg, zeros);
  CHECK(!refused.enabled);
  CHECK(refused.writes.empty());
  CHECK(refused.plausible == 1); // GravityX vanilla is 0

  // 17 of 25 is still refused; 18 is accepted.
  FloorBaseline partial = zeros;
  for (int i = 0; i < 17; ++i) partial.value[i] = floor_fields()[i].vanilla;
  CHECK(!plan_floor(cfg, partial).enabled);
  partial.value[17] = floor_fields()[17].vanilla;
  CHECK(plan_floor(cfg, partial).enabled);

  // Invalid (unread) fields are skipped, never written as zero.
  FloorBaseline missing = vanilla_baseline();
  missing.valid[19] = false;
  const FloorPlan skip = plan_floor(cfg, missing);
  CHECK(skip.enabled);
  CHECK(skip.plausible == 24);
  for (const FieldWrite& w : skip.writes) CHECK(w.offset != 0x1EC);
}

void test_bleed_chance() {
  CHECK(apply_bleed_chance(10, 2.0F, 100) == 20);
  CHECK(apply_bleed_chance(60, 2.0F, 100) == 100); // capped
  CHECK(apply_bleed_chance(10, 0.05F, 100) == 1);  // 0.5 rounds to 1
  CHECK(apply_bleed_chance(10, 0.01F, 100) == 0);  // below 1 -> 0
  CHECK(apply_bleed_chance(0, 5.0F, 100) == 0);
  CHECK(apply_bleed_chance(50, 1.0F, 100) == 50);
  CHECK(apply_bleed_chance(5, 1.0F, 3) == 3);
}

void test_gear_rules() {
  const Config cfg = sample_config();
  const GearRule rule = read_gear_rule(cfg);
  CHECK_NEAR(rule.start_at, 0.25F);
  CHECK_NEAR(rule.full_at, 0.85F);
  CHECK(rule.wait_for_mat_blood);

  // Below StartAt: nothing, and the reason names the gate.
  StainResult r = gear_stain(rule, 0.1F, 1.0F, true);
  CHECK(r.gated && r.strength == 0.0F);
  CHECK(std::strcmp(r.reason, "below StartAt") == 0);

  // StartAt met but no mat blood yet and WaitForMatBlood=1: still gated.
  r = gear_stain(rule, 0.5F, 1.0F, false);
  CHECK(r.gated);
  CHECK(std::strcmp(r.reason, "waiting for mat blood") == 0);

  // Faint at the StartAt threshold: FaintStart * Strength (bloodiest == himself).
  r = gear_stain(rule, 0.25F, 0.25F, true);
  CHECK(!r.gated);
  CHECK_NEAR(r.strength, 0.6F * 0.95F);
  CHECK_NEAR(r.fade_in_seconds, 3.0F);

  // Full at FullAt and above: 1 * Strength.
  r = gear_stain(rule, 0.85F, 0.85F, true);
  CHECK_NEAR(r.strength, 0.95F);
  r = gear_stain(rule, 5.0F, 5.0F, true);
  CHECK_NEAR(r.strength, 0.95F);

  // OnlyBloodiest: a wrestler at 30% of the bloodiest (softness 0.15) is gated out.
  r = gear_stain(rule, 0.3F, 1.0F, true);
  CHECK(r.gated);
  CHECK(std::strcmp(r.reason, "not among the bloodiest") == 0);

  // Inside the soft band the gate ramps instead of hard cutting.
  r = gear_stain(rule, 0.45F, 1.0F, true);
  CHECK(!r.gated);
  CHECK(r.strength > 0.0F && r.strength < 0.95F);

  // Nobody is bleeding: the bloodiest check is skipped, not applied as 0/0.
  const GearRule no_gate = rule;
  r = gear_stain(no_gate, 0.5F, 0.0F, true);
  CHECK(!r.gated);
  CHECK(r.strength > 0.0F);
}

// --- anchor matcher -------------------------------------------------------

void put(std::vector<std::uint8_t>& b, std::size_t at, std::initializer_list<int> bytes) {
  for (int v : bytes) b[at++] = static_cast<std::uint8_t>(v);
}

void put_disp(std::vector<std::uint8_t>& b, std::size_t at, std::size_t insn,
              std::uint64_t target, std::uint64_t base) {
  const std::int64_t disp = static_cast<std::int64_t>(target) -
                            static_cast<std::int64_t>(base + insn + 7);
  put32(b, at, static_cast<std::uint32_t>(static_cast<std::int32_t>(disp)));
}

void test_anchor_compile() {
  AnchorPattern p;
  std::string err;
  CHECK(compile_pattern("48 8B 0D ?? ?? ?? ??", 0, 3, &p, &err));
  CHECK(p.bytes.size() == 7);
  CHECK(p.mask[3] == 0 && p.mask[2] == 0xFF);
  CHECK(!compile_pattern("48 8B 0D", 0, 3, &p, &err));      // too short for disp32
  CHECK(!compile_pattern("48 8B 0D 00 00 00 00", 0, 3, &p, &err)); // disp not wildcard
  CHECK(!compile_pattern("48 8G 0D ?? ?? ?? ??", 0, 3, &p, &err));
  CHECK(!compile_pattern("", 0, 3, &p, &err));
  CHECK(std::strcmp(anchor_group_name(0), "EnvBlood manager") == 0);
  CHECK(std::strcmp(anchor_group_name(4), "game data") == 0);
  CHECK(std::strcmp(anchor_group_name(9), "unknown") == 0);
}

void test_anchor_scan() {
  const std::uint64_t base = 0x140000000ULL;
  std::vector<std::uint8_t> image(0x400, 0xCC);
  // group 0, pattern A at 0x100 -> anchor base+0x40
  put(image, 0x100, {0x48, 0x8B, 0x0D, 0, 0, 0, 0});
  put_disp(image, 0x103, 0x100, base + 0x40, base);
  // group 0, pattern B at 0x200 -> the same anchor
  put(image, 0x200, {0x48, 0x8B, 0x35, 0, 0, 0, 0});
  put_disp(image, 0x203, 0x200, base + 0x40, base);
  // group 1: two patterns that disagree
  put(image, 0x240, {0x48, 0x8D, 0x05, 0, 0, 0, 0});
  put_disp(image, 0x243, 0x240, base + 0x80, base);
  put(image, 0x280, {0x48, 0x8D, 0x05, 0, 0, 0, 0});
  put_disp(image, 0x283, 0x280, base + 0x90, base);
  // group 2: resolves outside the image
  put(image, 0x2C0, {0x48, 0x8B, 0x05, 0, 0, 0, 0});
  put_disp(image, 0x2C3, 0x2C0, base + 0x100000, base);
  // group 3: one pattern, hit twice at different targets
  put(image, 0x300, {0x39, 0x1D, 0, 0, 0, 0});
  put32(image, 0x302, static_cast<std::uint32_t>(static_cast<std::int32_t>(
                          static_cast<std::int64_t>(base + 0x60) -
                          static_cast<std::int64_t>(base + 0x300 + 6))));
  put(image, 0x340, {0x39, 0x1D, 0, 0, 0, 0});
  put32(image, 0x342, static_cast<std::uint32_t>(static_cast<std::int32_t>(
                          static_cast<std::int64_t>(base + 0x70) -
                          static_cast<std::int64_t>(base + 0x340 + 6))));
  // group 4: nothing planted

  std::vector<AnchorPattern> patterns;
  struct Spec {
    const char* text;
    int group;
    std::uint32_t disp;
  };
  const Spec specs[] = {
      {"48 8B 0D ?? ?? ?? ??", 0, 3}, {"48 8B 35 ?? ?? ?? ??", 0, 3},
      {"48 8D 05 ?? ?? ?? ??", 1, 3}, {"48 8B 05 ?? ?? ?? ??", 2, 3},
      {"39 1D ?? ?? ?? ??", 3, 2},    {"4C 8B 2D ?? ?? ?? ??", 4, 3},
  };
  std::string err;
  for (const Spec& s : specs) {
    AnchorPattern p;
    CHECK(compile_pattern(s.text, s.group, s.disp, &p, &err));
    patterns.push_back(std::move(p));
  }

  ImageRange whole{0, image.size()};
  const ScanResult r = scan_anchors(patterns, image.data(), image.size(), base, {whole});

  // Group 0: two patterns agree -> resolved at base+0x40.
  CHECK(r.groups[0].resolved);
  CHECK(r.groups[0].address == base + 0x40);
  CHECK(r.groups[0].hits == 2);
  CHECK(r.groups[0].distinct == 1);

  // Group 1: disagree -> rejected, no address, and the reason says why.
  CHECK(!r.groups[1].resolved);
  CHECK(r.groups[1].address == 0);
  CHECK(std::strcmp(r.groups[1].reason.c_str(), "patterns disagree") == 0);
  CHECK(r.groups[1].observed.size() == 2); // both conflicting targets are reported

  // Group 2: target outside the image -> rejected.
  CHECK(!r.groups[2].resolved);
  CHECK(std::strstr(r.groups[2].reason.c_str(), "outside") != nullptr);

  // Group 3: same signature, two different targets -> rejected.
  CHECK(!r.groups[3].resolved);
  CHECK(r.groups[3].hits == 2);

  // Group 4: never planted -> "no signature matched".
  CHECK(!r.groups[4].resolved);
  CHECK(std::strcmp(r.groups[4].reason.c_str(), "no signature matched") == 0);

  CHECK(!r.all_resolved());

  // Ranges are clamped, never read out of bounds. A range that contains the first group-3
  // site but not the second resolves it instead of rejecting it.
  ImageRange clipped{0x2F0, 0x40};
  const ScanResult r2 = scan_anchors(patterns, image.data(), image.size(), base, {clipped});
  CHECK(r2.groups[0].hits == 0);
  CHECK(r2.groups[3].hits == 1);
  CHECK(r2.groups[3].resolved);
  CHECK(r2.groups[3].address == base + 0x60);

  // An empty image never resolves anything and never dereferences.
  const ScanResult r3 = scan_anchors(patterns, nullptr, 0, base, {whole});
  CHECK(!r3.all_resolved());
  CHECK(std::strcmp(r3.groups[0].reason.c_str(), "empty image") == 0);
}

} // namespace

int main(int argc, char** argv) {
  test_config_basics();
  test_config_schema_edges();
  test_dds_gate();
  test_floor_plan();
  test_bleed_chance();
  test_gear_rules();
  test_anchor_compile();
  test_anchor_scan();

  if (argc > 1) {
    // Optional: validate a real INI and report its shape without touching the file.
    Config cfg;
    std::string error;
    if (load_ini_file(argv[1], &cfg, &error)) {
      std::printf("ini: %zu values, %zu strings, %zu unknown, %zu clamped, %zu bad, %zu missing\n",
                  cfg.values.size(), cfg.strings.size(), cfg.unknown_keys.size(),
                  cfg.clamped_keys.size(), cfg.bad_values.size(), cfg.missing_keys.size());
      const auto print = [](const char* label, const std::vector<std::string>& list) {
        for (const std::string& item : list) std::printf("  %s: %s\n", label, item.c_str());
      };
      print("unknown", cfg.unknown_keys);
      print("clamped", cfg.clamped_keys);
      print("bad", cfg.bad_values);
      print("missing", cfg.missing_keys);
    } else {
      std::printf("ini: %s\n", error.c_str());
      ++g_failures;
    }
  }

  std::printf("%d checks, %d failures\n", g_checks, g_failures);
  return g_failures == 0 ? 0 : 1;
}
