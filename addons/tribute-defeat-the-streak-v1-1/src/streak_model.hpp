#pragma once
// Aurora Forge — Defeat The Streak: rule model.
//
// The reference plugin is a *scenario driver*, not a stat table: it gates on the
// match, runs a five-stage clock, and applies overrides (health guard, signature
// floor, infinite paybacks, finisher count) plus two scripted run-ins. This
// header models that rule set as data so the decisions are testable without the
// game. See SPEC.md for the evidence behind every rule.

#include <array>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::streak {

enum class Mirror { None, Both, P1 };

enum class Support { Undertaker, Opponent };

struct RunInConfig {
    bool enabled{false};
    std::uint32_t wrestler_id{0};
    Support support{Support::Undertaker};
    std::uint32_t seconds{0};
    std::uint32_t type{0}; // 0 = let the game choose

    bool second_enabled{false};
    std::uint32_t second_wrestler_id{0};
    Support second_support{Support::Undertaker};
    std::uint32_t second_delay_seconds{0};
    std::uint32_t second_type{0};
    std::uint32_t calm_wait_seconds{0};
    bool extreme_rules_blocks{true}; // run-in records crash no-DQ match loads
};

struct GuardConfig {
    bool enabled{false};
    std::uint32_t until_seconds{600};
    std::uint32_t window_seconds{300};
    std::uint32_t max_resets_per_window{1};
    std::uint32_t threshold_percent{20};
};

struct SignatureConfig {
    bool floor_enabled{false};
    std::uint32_t floor_percent{75};
    std::uint32_t floor_until_seconds{600};
};

struct PaybackConfig {
    bool infinite{false};
    std::uint32_t until_seconds{600};
};

struct StageConfig {
    std::array<std::uint32_t, 5> seconds{180, 360, 600, 900, 1200};
    std::array<std::uint32_t, 3> finisher_values{0, 0, 0};
};

struct Config {
    bool enabled{false};
    std::vector<std::uint32_t> undertaker_ids;
    std::vector<std::uint32_t> wrestlemania_arenas;
    std::vector<std::uint32_t> match_type_ids;
    bool restrict_to_1v1{true};
    Mirror mirror{Mirror::None};

    StageConfig stages;
    GuardConfig guard;
    SignatureConfig signature;
    PaybackConfig paybacks;

    bool show_title{false};
    std::string title_text;

    RunInConfig runin;

    std::vector<std::string> notes; // validation messages, in config order
    bool valid{false};
};

// What the plugin knows about the current match. Filled from the game each poll;
// in tests it is written directly.
struct MatchContext {
    bool match_loaded{false};
    std::uint32_t undertaker_slot_id{0}; // roster id of the Undertaker in the match
    std::uint32_t opponent_slot_id{0};
    std::uint32_t arena_id{0};
    std::uint32_t match_type_id{0};
    std::uint32_t match_seconds{0}; // entrances excluded
    bool opponent_is_undertaker{false};
    bool no_dq{false}; // Extreme Rules / DQ off
};

enum class GateReason {
    Accepted,
    Disabled,
    NoMatch,
    NoUndertaker,
    ArenaNotListed,
    MatchTypeNotListed,
    NotSingles,
    MirrorSuppressed,
};

const char *gate_reason_name(GateReason reason) noexcept;

struct GateResult {
    GateReason reason{GateReason::NoMatch};
    bool accepts_play{false};   // rules may run
    bool has_undertaker{false};
};

GateResult evaluate_gate(const Config &config, const MatchContext &context);

// Highest stage index (1..5) whose threshold has been reached; 0 before stage 1.
std::uint32_t stage_at(const Config &config, std::uint32_t match_seconds);

// Parses the configuration text. Dotted, case-insensitive keys, ';' comments,
// tolerant of unknown keys (recorded as a note) but strict about values that
// would make the rule set unsafe (non-increasing stages, out-of-range
// percentages). `valid` is false when any hard rule failed.
Config parse_config(const std::string &text);

// Applies the documented title rules: A-Z 0-9 ':' and space only, lower case is
// upper-cased, anything else becomes a space, 24 characters maximum, empty means
// the default title.
std::string sanitise_title(const std::string &text);

// One decision the plugin may act on this poll.
enum class Action {
    HealthGuard,
    SignatureFloor,
    InfinitePaybacks,
    FinisherOverride,
    RunIn1,
    RunIn2,
};

const char *action_name(Action action) noexcept;

struct Decision {
    std::vector<Action> actions;
    std::uint32_t stage{0};
    std::uint32_t finisher_value{0};
    std::string detail;
};

// Stateful evaluator: one call per poll, in match time order.
class Runner {
public:
    explicit Runner(const Config &config);

    // Feed the current match time; returns what to do now.
    Decision tick(const MatchContext &context);

    // For tests and for a new match.
    void reset();

    std::uint32_t health_resets_this_window() const { return resets_in_window_; }
    bool runin1_fired() const { return runin1_fired_; }
    bool runin2_fired() const { return runin2_fired_; }

private:
    const Config &config_;
    std::uint32_t resets_in_window_{0};
    std::uint32_t window_index_{0};
    bool runin1_fired_{false};
    bool runin2_fired_{false};
    std::uint32_t runin1_fired_at_{0};
    bool finishers_applied_{false};
    std::uint32_t applied_stage_{0};
};

} // namespace aurora::streak
