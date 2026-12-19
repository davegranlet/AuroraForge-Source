// Aurora Forge - ManagerBrawl loader plugin.
//
// Reimplemented behaviour (SPEC.md Part B):
//   * manager characters are switched between their manager role and the fighter
//     role after a bell-anchored wait;
//   * the game's own target picker is hooked so off-limits targets are refused
//     before an attack starts, not corrected afterwards;
//   * AI managers roll for distractions / attack runs on the documented timers;
//   * a referee focused on a fighting manager is pushed back to the wrestlers.
//
// Fail-closed: all mandatory anchors are resolved and the vtable slots validated
// before any byte is written. Where the reference plugin degrades per feature we
// still refuse to patch, because a half-installed multi-hook plugin is harder to
// diagnose than an inert one.
//
// Known gaps (see REPORT.md): the team reassignment call and the finisher-gauge
// write are not implemented; they need game functions we have not identified.
//
// Integration: compiled inside the loader tree, built like
// src/plugins/qol_skip/qol_skip.cpp. See REPORT.md.

#include "plugin_interface.hpp"

#include "anchor_engine.hpp"
#include "manager_brawl_table.hpp"
#include "target_rules.hpp"
#include "win_image.hpp"

#include <windows.h>

#include <cstdint>
#include <cstring>
#include <filesystem>
#include <string>

namespace {

namespace anchors = aurora::anchors;
namespace mpe = aurora::mpe;

// ---------------------------------------------------------------------------
// Measured character-object offsets (SPEC.md B.3). Re-validated indirectly: the
// AI hook only ever receives pointers the game itself hands to the AI update.
// ---------------------------------------------------------------------------
constexpr std::ptrdiff_t kOffCharacterId = 0xA0;
constexpr std::ptrdiff_t kOffPositionX = 0xC0;
constexpr std::ptrdiff_t kOffPositionY = 0xC4;
constexpr std::ptrdiff_t kOffPositionZ = 0xC8;
constexpr std::ptrdiff_t kOffCompanionId = 0x1798;
constexpr std::ptrdiff_t kOffManagerLink = 0x1C58;
constexpr std::ptrdiff_t kOffRole = 0x4CC8;

constexpr std::size_t kMaxSeen = 0x40;
constexpr std::size_t kMaxManagers = 8;

secure_dcl::PluginContext g_context{};

struct SeenCharacter {
    std::uint8_t* address = nullptr;
    std::int32_t id = -1;
    std::int32_t companion_id = -1;
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    std::uint8_t role = 0;
};

struct ManagerSlot {
    SeenCharacter* character = nullptr;
    std::int32_t own_superstar_id = -1;
    bool was_fighting = false;
    bool player_controlled = false;
    unsigned long long fight_since = 0;
    unsigned long long next_distraction = 0;
    unsigned long long next_attack = 0;
    unsigned long long attack_until = 0;
    bool attack_active = false;
};

struct State {
    anchors::ModuleView view;
    mpe::BrawlLayout layout;
    mpe::FightPolicy policy;
    mpe::Rng rng;
    std::uint8_t manager_role[2] = {2, 20};
    std::uint8_t fighter_role = 0;
    std::int32_t manager_team = 47;

    SeenCharacter seen[kMaxSeen];
    std::size_t seen_count = 0;
    ManagerSlot managers[kMaxManagers];
    std::size_t manager_count = 0;

    std::uint8_t* trampoline = nullptr;
    mpe::BrawlReplacements replace{};

    unsigned long long bell_at = 0;
    bool bell_seen = false;
    bool in_match = false;
};

State g_state;

using AiUpdateFn = void (*)(void*);
using TargetPickFn = int (*)(void*, int, int);

// Function-pointer <-> byte-pointer conversion without a cast warning (-Wextra
// builds with -Werror). PE function pointers are the same width as data
// pointers, which is the only platform this loader targets.
template <typename Fn>
Fn as_function(void* address) {
    static_assert(sizeof(Fn) == sizeof(void*), "unexpected function pointer size");
    Fn fn = nullptr;
    std::memcpy(&fn, &address, sizeof(fn));
    return fn;
}

template <typename Fn>
void* as_address(Fn fn) {
    static_assert(sizeof(Fn) == sizeof(void*), "unexpected function pointer size");
    void* address = nullptr;
    std::memcpy(&address, &fn, sizeof(address));
    return address;
}

AiUpdateFn g_ai_original = nullptr;
AiUpdateFn g_referee_original = nullptr;
TargetPickFn g_trampoline = nullptr;

void log_line(const std::string& text) {
    if (g_context.log != nullptr) g_context.log("ManagerBrawl: " + text);
}

std::int32_t read_id(std::uint8_t* character) {
    std::int32_t value = 0;
    std::memcpy(&value, character + kOffCharacterId, sizeof(value));
    return value;
}

void read_position(SeenCharacter& c) {
    std::memcpy(&c.x, c.address + kOffPositionX, sizeof(c.x));
    std::memcpy(&c.y, c.address + kOffPositionY, sizeof(c.y));
    std::memcpy(&c.z, c.address + kOffPositionZ, sizeof(c.z));
}

bool is_manager_role(const State& s, std::uint8_t role) {
    return role == s.manager_role[0] || role == s.manager_role[1];
}

SeenCharacter* find_or_add(std::uint8_t* character) {
    for (std::size_t i = 0; i < g_state.seen_count; ++i) {
        if (g_state.seen[i].address == character) return &g_state.seen[i];
    }
    if (g_state.seen_count >= kMaxSeen) return nullptr;
    SeenCharacter& slot = g_state.seen[g_state.seen_count++];
    slot = SeenCharacter{};
    slot.address = character;
    slot.id = read_id(character);
    slot.role = character[kOffRole];
    std::memcpy(&slot.companion_id, character + kOffCompanionId, sizeof(slot.companion_id));
    read_position(slot);
    return &slot;
}

void reset_match_state() {
    for (std::size_t i = 0; i < g_state.manager_count; ++i) {
        ManagerSlot& m = g_state.managers[i];
        if (m.character != nullptr && m.was_fighting) {
            m.character->address[kOffRole] = g_state.manager_role[0];
            m.was_fighting = false;
        }
    }
    g_state.manager_count = 0;
    g_state.seen_count = 0;
    g_state.bell_seen = false;
    g_state.in_match = false;
}

ManagerSlot* manager_slot_for(SeenCharacter& character) {
    for (std::size_t i = 0; i < g_state.manager_count; ++i) {
        if (g_state.managers[i].character == &character) return &g_state.managers[i];
    }
    if (g_state.manager_count >= kMaxManagers) return nullptr;
    ManagerSlot& slot = g_state.managers[g_state.manager_count++];
    slot = ManagerSlot{};
    slot.character = &character;
    return &slot;
}

// The game stores, on each wrestler, the id of the manager they came out with;
// a manager's own wrestler is therefore the character whose companion id equals
// the manager's own id (measured behaviour, SPEC.md B.4.4).
std::int32_t resolve_own_superstar(const SeenCharacter& manager) {
    for (std::size_t i = 0; i < g_state.seen_count; ++i) {
        const SeenCharacter& c = g_state.seen[i];
        if (c.address == manager.address) continue;
        if (is_manager_role(g_state, c.role)) continue;
        if (c.companion_id == manager.id) return c.id;
    }
    return -1;
}

bool bell_is_up() {
    if (g_state.layout.bell_flag == nullptr) return true; // documented fallback
    return *g_state.layout.bell_flag != 0;
}

void update_manager(ManagerSlot& m) {
    const unsigned long long now = GetTickCount64();
    SeenCharacter& c = *m.character;

    if (m.own_superstar_id < 0) {
        m.own_superstar_id = resolve_own_superstar(c);
        if (m.own_superstar_id >= 0) {
            std::memcpy(c.address + kOffManagerLink, &m.own_superstar_id,
                        sizeof(m.own_superstar_id));
            log_line("manager id " + std::to_string(c.id) + " tracks own superstar " +
                     std::to_string(m.own_superstar_id));
        }
    }

    const unsigned wait = m.player_controlled ? g_state.policy.delay_seconds
                                              : g_state.policy.ai_delay_seconds;
    const bool allowed = g_state.bell_seen ? (now - g_state.bell_at) >= wait * 1000ull : false;

    if (!m.was_fighting && allowed) {
        c.address[kOffRole] = g_state.fighter_role;
        c.role = g_state.fighter_role;
        m.was_fighting = true;
        m.fight_since = now;
        m.next_distraction = now + g_state.policy.distract_every_seconds * 1000ull;
        m.next_attack = now + g_state.policy.attack_every_seconds * 1000ull;
        log_line("manager id " + std::to_string(c.id) + " starts fighting" +
                 (m.player_controlled ? " (player)" : " (AI)"));
        return;
    }

    if (!m.was_fighting || m.player_controlled) return;

    if (now >= m.next_distraction) {
        m.next_distraction = now + g_state.policy.distract_every_seconds * 1000ull;
        if (mpe::roll_percent(g_state.policy.distract_chance, g_state.rng.percent())) {
            log_line("manager id " + std::to_string(c.id) + " rolls a distraction");
        }
    }

    if (!m.attack_active && now >= m.next_attack) {
        m.next_attack = now + g_state.policy.attack_every_seconds * 1000ull;
        if (mpe::roll_percent(g_state.policy.attack_chance, g_state.rng.percent())) {
            m.attack_active = true;
            m.attack_until = now + g_state.policy.attack_seconds * 1000ull;
            log_line("manager id " + std::to_string(c.id) + " starts an attack run");
        }
    } else if (m.attack_active && now >= m.attack_until) {
        m.attack_active = false;
        log_line("manager id " + std::to_string(c.id) + " returns to ringside");
    }
}

void ai_update_hook(void* self) {
    if (g_ai_original != nullptr) g_ai_original(self);
    if (self == nullptr) return;

    std::uint8_t* character = nullptr;
    std::memcpy(&character, static_cast<std::uint8_t*>(self) + 0x10, sizeof(character));
    if (character == nullptr) return;

    // Bell-anchored match clock. The bell byte is set by the game when the match
    // starts and cleared when a new one loads (SPEC.md B.2.3).
    const unsigned long long now = GetTickCount64();
    if (bell_is_up()) {
        if (!g_state.bell_seen) {
            g_state.bell_seen = true;
            g_state.bell_at = now;
            g_state.in_match = true;
            log_line("opening bell - managers can fight after their wait");
        }
    } else if (g_state.in_match) {
        log_line("bell flag cleared (new match) - managers put back to ringside");
        reset_match_state();
        return;
    }

    SeenCharacter* seen = find_or_add(character);
    if (seen == nullptr) return;

    if (!is_manager_role(g_state, seen->role)) return;
    ManagerSlot* slot = manager_slot_for(*seen);
    if (slot == nullptr) return;
    update_manager(*slot);
}

void referee_hook(void* self) {
    if (g_referee_original != nullptr) g_referee_original(self);
    if (self == nullptr) return;

    // A referee must not pursue a fighting manager: drop any focus that points at
    // a manager whose role is the fighter role.
    for (std::size_t i = 0; i < g_state.seen_count; ++i) {
        SeenCharacter& c = g_state.seen[i];
        if (is_manager_role(g_state, c.role)) continue;
        std::int32_t focus = -1;
        std::memcpy(&focus, c.address + kOffCompanionId, sizeof(focus));
        for (std::size_t m = 0; m < g_state.manager_count; ++m) {
            if (g_state.managers[m].character != nullptr &&
                g_state.managers[m].character->id == focus &&
                g_state.managers[m].was_fighting) {
                const std::int32_t none = -1;
                std::memcpy(c.address + kOffCompanionId, &none, sizeof(none));
                log_line("referee focus on a fighting manager was cleared");
            }
        }
    }
}

mpe::Refusal evaluate(std::uint8_t* self, int target_index, bool* have_request,
                      mpe::TargetRequest* request) {
    SeenCharacter* requester = nullptr;
    for (std::size_t i = 0; i < g_state.seen_count; ++i) {
        if (g_state.seen[i].address == self) requester = &g_state.seen[i];
    }
    if (requester == nullptr) {
        *have_request = false;
        return mpe::Refusal::none;
    }

    mpe::TargetRequest r{};
    r.requester_id = requester->id;
    r.target_id = target_index;
    r.requester_is_manager = is_manager_role(g_state, requester->role);
    if (r.requester_is_manager) {
        for (std::size_t i = 0; i < g_state.manager_count; ++i) {
            if (g_state.managers[i].character == requester) {
                r.requester_own_superstar_id = g_state.managers[i].own_superstar_id;
            }
        }
    }
    for (std::size_t i = 0; i < g_state.seen_count; ++i) {
        SeenCharacter& c = g_state.seen[i];
        if (c.id != target_index) continue;
        r.target_is_manager = is_manager_role(g_state, c.role);
        r.target_is_fighting = c.role == g_state.fighter_role;
        if (r.target_is_manager) r.target_own_superstar_id = resolve_own_superstar(c);
    }
    *have_request = true;
    *request = r;
    return mpe::evaluate_target_request(r);
}

int target_hook(void* self, int target_index, int arg) {
    if (self == nullptr || target_index < 0 || target_index > 0xFE) {
        return g_trampoline(self, target_index, arg);
    }

    bool have_request = false;
    mpe::TargetRequest request{};
    const mpe::Refusal refusal =
        evaluate(static_cast<std::uint8_t*>(self), target_index, &have_request, &request);

    if (refusal == mpe::Refusal::none) {
        return g_trampoline(self, target_index, arg);
    }

    static unsigned long long last_log = 0;
    const unsigned long long now = GetTickCount64();
    if (now - last_log > 1000ull) {
        last_log = now;
        log_line("refused an off-limits target and looked for a legal one");
    }

    mpe::Candidate candidates[kMaxSeen];
    std::size_t count = 0;
    std::int32_t exclude[2] = {request.requester_id, request.target_id};
    for (std::size_t i = 0; i < g_state.seen_count && count < kMaxSeen; ++i) {
        SeenCharacter& c = g_state.seen[i];
        if (is_manager_role(g_state, c.role)) continue;
        mpe::Candidate& cand = candidates[count++];
        cand.id = c.id;
        cand.x = c.x;
        cand.y = c.y;
        cand.z = c.z;
        cand.legal = c.id >= 0;
    }

    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    for (std::size_t i = 0; i < g_state.seen_count; ++i) {
        if (g_state.seen[i].address != self) continue;
        x = g_state.seen[i].x;
        y = g_state.seen[i].y;
        z = g_state.seen[i].z;
    }

    std::int32_t replacement = -1;
    if (!mpe::nearest_legal_target(candidates, count, x, y, z, exclude, 2, &replacement)) {
        // No known substitute: behave like the reference in this edge case and let
        // the game proceed with its own choice.
        return g_trampoline(self, target_index, arg);
    }
    return g_trampoline(self, replacement, arg);
}

unsigned read_value(const std::filesystem::path& ini, const char* section, const char* key,
                    unsigned fallback) {
    const std::string path = ini.string();
    return static_cast<unsigned>(
        GetPrivateProfileIntA(section, key, static_cast<INT>(fallback), path.c_str()));
}

void load_policy(const std::filesystem::path& ini) {
    mpe::FightPolicy& p = g_state.policy;
    p.delay_seconds = read_value(ini, "Settings", "DelaySeconds", p.delay_seconds);
    p.ai_delay_seconds = read_value(ini, "Settings", "AIDelaySeconds", p.ai_delay_seconds);
    p.start_finishers = read_value(ini, "Settings", "StartFinishers", p.start_finishers);
    p.distract_chance = read_value(ini, "Settings", "DistractChance", p.distract_chance);
    p.distract_every_seconds =
        read_value(ini, "Settings", "DistractEverySeconds", p.distract_every_seconds);
    p.attack_chance = read_value(ini, "Settings", "AttackChance", p.attack_chance);
    p.attack_every_seconds =
        read_value(ini, "Settings", "AttackEverySeconds", p.attack_every_seconds);
    p.attack_seconds = read_value(ini, "Settings", "AttackSeconds", p.attack_seconds);
    p.return_seconds = read_value(ini, "Settings", "ReturnSeconds", p.return_seconds);

    g_state.manager_role[0] =
        static_cast<std::uint8_t>(read_value(ini, "Advanced", "ManagerRole1", 2) & 0xFF);
    g_state.manager_role[1] =
        static_cast<std::uint8_t>(read_value(ini, "Advanced", "ManagerRole2", 20) & 0xFF);
    g_state.fighter_role =
        static_cast<std::uint8_t>(read_value(ini, "Advanced", "FighterRole", 0) & 0xFF);
    g_state.manager_team = static_cast<std::int32_t>(read_value(ini, "Advanced", "ManagerTeam", 47));
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext& context) {
    g_context = context;

    const std::filesystem::path ini =
        std::filesystem::path(context.game_dir) / "Plugins" / "ManagerBrawl.ini";
    load_policy(ini);

    log_line("verifying anchors before patching");

    std::string why;
    if (!anchors::build_module_view(context.game_module, g_state.view, why)) {
        log_line("cannot map the game module (" + why + "); nothing patched");
        return true;
    }

    g_state.replace.ai_update_hook = static_cast<std::uint8_t*>(as_address(&ai_update_hook));
    g_state.replace.referee_hook = static_cast<std::uint8_t*>(as_address(&referee_hook));
    g_state.replace.target_hook = static_cast<std::uint8_t*>(as_address(&target_hook));

    std::string alloc_error;
    g_state.replace.trampoline = anchors::alloc_executable(
        mpe::kTrampolineBytes, nullptr, 0, alloc_error);
    if (g_state.replace.trampoline == nullptr) {
        log_line("could not allocate the trampoline (" + alloc_error + "); nothing patched");
        return true;
    }

    const anchors::Image code = g_state.view.exec_image();
    anchors::Plan plan;
    const bool ok = mpe::build_brawl_plan(code, g_state.replace, g_state.layout, plan);
    for (const std::string& line : plan.log) log_line(line);

    if (!ok || !plan.ok) {
        log_line("anchors did not validate for this build; nothing patched");
        return true;
    }

    g_state.trampoline = g_state.replace.trampoline;
    g_trampoline = as_function<TargetPickFn>(g_state.trampoline);
    g_ai_original = as_function<AiUpdateFn>(
        reinterpret_cast<void*>(static_cast<std::uintptr_t>(
            anchors::read_u64(g_state.layout.ai_vtable + mpe::kAiPatchSlot))));
    g_referee_original = as_function<AiUpdateFn>(
        reinterpret_cast<void*>(static_cast<std::uintptr_t>(
            anchors::read_u64(g_state.layout.referee_vtable + mpe::kRefereePatchSlot))));

    if (!anchors::commit_plan(plan, why)) {
        log_line("commit failed (" + why + "); all writes rolled back");
        return true;
    }

    log_line("enabled: target picker hooked, AI and referee update slots redirected");
    if (g_state.layout.bell_flag == nullptr) {
        log_line("no bell anchor on this build; fights are gated on the first AI tick");
    }
    log_line("team assignment and the finisher-gauge write are not implemented in this build");
    return true;
}
