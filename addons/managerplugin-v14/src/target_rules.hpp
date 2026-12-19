// Aurora Forge — manager targeting rules and fight policy.
//
// Pure predicates: no game pointers, no Windows. The live hook marshals the
// game's character objects into these structs, asks for a verdict, and either
// forwards the original call or substitutes a legal target.

#pragma once

#include <cstddef>
#include <cstdint>

namespace aurora::mpe {

// The three refusals the reference plugin enforces inside the game's own
// target picker.
enum class Refusal {
    none,
    manager_targets_own_superstar,   // a manager may not attack who they came out with
    superstar_targets_own_manager,   // that superstar may not attack their manager
    referee_targets_fighting_manager // the referee must keep officiating, not fight
};

struct TargetRequest {
    std::int32_t requester_id = -1;
    std::int32_t target_id = -1;
    bool requester_is_referee = false;
    bool requester_is_manager = false;
    bool target_is_manager = false;
    bool target_is_fighting = false;         // role == FighterRole
    std::int32_t requester_own_superstar_id = -1; // valid for managers, else -1
    std::int32_t target_own_superstar_id = -1;    // valid for managers, else -1
};

inline Refusal evaluate_target_request(const TargetRequest& r) {
    if (r.requester_id < 0 || r.target_id < 0) return Refusal::none;

    if (r.requester_is_manager && r.requester_own_superstar_id >= 0 &&
        r.target_id == r.requester_own_superstar_id) {
        return Refusal::manager_targets_own_superstar;
    }
    if (r.target_is_manager && r.target_own_superstar_id >= 0 &&
        r.requester_id == r.target_own_superstar_id) {
        return Refusal::superstar_targets_own_manager;
    }
    if (r.requester_is_referee && r.target_is_manager && r.target_is_fighting) {
        return Refusal::referee_targets_fighting_manager;
    }
    return Refusal::none;
}

struct Candidate {
    std::int32_t id = -1;
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    bool legal = false; // present, alive, not a manager, not self
};

inline bool is_excluded(std::int32_t id, const std::int32_t* exclude, std::size_t count) {
    for (std::size_t i = 0; i < count; ++i) {
        if (exclude[i] == id) return true;
    }
    return false;
}

// Nearest legal character by squared 3-D distance. Returns false when nothing
// legal is available (the caller then forwards the original request untouched).
inline bool nearest_legal_target(const Candidate* list, std::size_t count, float x, float y,
                                 float z, const std::int32_t* exclude, std::size_t exclude_count,
                                 std::int32_t* out_id) {
    bool found = false;
    float best = 0.0f;
    std::int32_t best_id = -1;
    for (std::size_t i = 0; i < count; ++i) {
        const Candidate& c = list[i];
        if (!c.legal || c.id < 0) continue;
        if (is_excluded(c.id, exclude, exclude_count)) continue;
        const float dx = c.x - x;
        const float dy = c.y - y;
        const float dz = c.z - z;
        const float distance = dx * dx + dy * dy + dz * dz;
        if (!found || distance < best) {
            found = true;
            best = distance;
            best_id = c.id;
        }
    }
    if (!found) return false;
    *out_id = best_id;
    return true;
}

// ---------------------------------------------------------------------------
// Fight policy (documented defaults; the profile may override each value).
// ---------------------------------------------------------------------------
struct FightPolicy {
    unsigned delay_seconds = 60;
    unsigned ai_delay_seconds = 60;
    unsigned start_finishers = 3;
    unsigned distract_chance = 65;
    unsigned distract_every_seconds = 30;
    unsigned attack_chance = 25;
    unsigned attack_every_seconds = 60;
    unsigned attack_seconds = 30;
    unsigned return_seconds = 15;
};

// `value_0_99` is a uniform sample in [0,100). Chance is clamped to 0..100.
inline bool roll_percent(unsigned chance, unsigned value_0_99) {
    if (chance == 0) return false;
    if (chance >= 100) return true;
    return value_0_99 < chance;
}

// Deterministic 32-bit LCG so the plugin does not need rand()/time and the
// policy can be tested. Any seed is valid.
struct Rng {
    std::uint32_t state = 0x9E3779B9u;
    std::uint32_t next() {
        state = state * 1664525u + 1013904223u;
        return state;
    }
    unsigned percent() { return static_cast<unsigned>(next() % 100u); }
};

} // namespace aurora::mpe
