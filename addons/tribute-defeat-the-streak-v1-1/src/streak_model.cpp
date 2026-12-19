#include "streak_model.hpp"

#include <algorithm>
#include <cstdio>

namespace aurora::streak {
namespace {

bool listed(const std::vector<std::uint32_t> &values, std::uint32_t value) {
    return std::find(values.begin(), values.end(), value) != values.end();
}

} // namespace

const char *gate_reason_name(GateReason reason) noexcept {
    switch (reason) {
    case GateReason::Accepted: return "accepted";
    case GateReason::Disabled: return "plugin-disabled";
    case GateReason::NoMatch: return "no-match-loaded";
    case GateReason::NoUndertaker: return "no-undertaker-in-match";
    case GateReason::ArenaNotListed: return "arena-not-in-list";
    case GateReason::MatchTypeNotListed: return "match-type-not-in-list";
    case GateReason::NotSingles: return "not-a-singles-match";
    case GateReason::MirrorSuppressed: return "mirror-match-suppressed";
    }
    return "unknown";
}

const char *action_name(Action action) noexcept {
    switch (action) {
    case Action::HealthGuard: return "health-guard";
    case Action::SignatureFloor: return "signature-floor";
    case Action::InfinitePaybacks: return "infinite-paybacks";
    case Action::FinisherOverride: return "finisher-override";
    case Action::RunIn1: return "run-in-1";
    case Action::RunIn2: return "run-in-2";
    }
    return "unknown";
}

GateResult evaluate_gate(const Config &config, const MatchContext &context) {
    GateResult result;
    if (!config.enabled) {
        result.reason = GateReason::Disabled;
        return result;
    }
    if (!context.match_loaded) {
        result.reason = GateReason::NoMatch;
        return result;
    }
    result.has_undertaker = context.undertaker_slot_id != 0 || context.opponent_is_undertaker;
    if (!result.has_undertaker) {
        result.reason = GateReason::NoUndertaker;
        return result;
    }
    if (!config.wrestlemania_arenas.empty() && !listed(config.wrestlemania_arenas, context.arena_id)) {
        result.reason = GateReason::ArenaNotListed;
        return result;
    }
    if (!config.match_type_ids.empty() && !listed(config.match_type_ids, context.match_type_id)) {
        result.reason = GateReason::MatchTypeNotListed;
        return result;
    }
    if (config.restrict_to_1v1 && context.opponent_slot_id == 0) {
        result.reason = GateReason::NotSingles;
        return result;
    }
    if (context.opponent_is_undertaker) {
        // Undertaker vs Undertaker: the mirror policy decides.
        if (config.mirror == Mirror::None) {
            result.reason = GateReason::MirrorSuppressed;
            return result;
        }
    }
    result.reason = GateReason::Accepted;
    result.accepts_play = true;
    return result;
}

std::uint32_t stage_at(const Config &config, std::uint32_t match_seconds) {
    std::uint32_t stage = 0;
    for (std::size_t i = 0; i < config.stages.seconds.size(); ++i) {
        if (match_seconds >= config.stages.seconds[i])
            stage = static_cast<std::uint32_t>(i) + 1;
    }
    return stage;
}

Runner::Runner(const Config &config) : config_(config) { reset(); }

void Runner::reset() {
    resets_in_window_ = 0;
    window_index_ = 0;
    runin1_fired_ = false;
    runin2_fired_ = false;
    runin1_fired_at_ = 0;
    finishers_applied_ = false;
    applied_stage_ = 0;
}

Decision Runner::tick(const MatchContext &context) {
    Decision decision;
    const GateResult gate = evaluate_gate(config_, context);
    if (!gate.accepts_play) {
        decision.detail = gate_reason_name(gate.reason);
        return decision;
    }

    const std::uint32_t seconds = context.match_seconds;
    decision.stage = stage_at(config_, seconds);

    // Health guard: below the threshold, at most N resets per window, only until
    // the configured deadline. The plugin evaluates at the top of a window and
    // stops after max_resets_per_window.
    if (config_.guard.enabled && seconds < config_.guard.until_seconds) {
        const std::uint32_t window = seconds / std::max<std::uint32_t>(1, config_.guard.window_seconds);
        if (window != window_index_) {
            window_index_ = window;
            resets_in_window_ = 0;
        }
        if (resets_in_window_ < config_.guard.max_resets_per_window) {
            decision.actions.push_back(Action::HealthGuard);
            ++resets_in_window_;
        }
    }

    if (config_.signature.floor_enabled && seconds < config_.signature.floor_until_seconds)
        decision.actions.push_back(Action::SignatureFloor);

    if (config_.paybacks.infinite && seconds < config_.paybacks.until_seconds)
        decision.actions.push_back(Action::InfinitePaybacks);

    // Finisher override: the value for the current stage, applied once per stage.
    if (decision.stage > 0 && decision.stage != applied_stage_) {
        const std::size_t index = std::min<std::size_t>(decision.stage - 1, 2);
        decision.finisher_value = config_.stages.finisher_values[index];
        if (decision.finisher_value != 0) {
            decision.actions.push_back(Action::FinisherOverride);
            applied_stage_ = decision.stage;
            finishers_applied_ = true;
        }
    }

    // Run-ins: each fires once, at its own match time, and never in a no-DQ match.
    const auto runin_blocked = [&]() {
        return !config_.runin.enabled || (config_.runin.extreme_rules_blocks && context.no_dq);
    };
    if (!runin_blocked() && !runin1_fired_ && seconds >= config_.runin.seconds) {
        decision.actions.push_back(Action::RunIn1);
        runin1_fired_ = true;
        runin1_fired_at_ = seconds;
    }
    if (!runin_blocked() && runin1_fired_ && !runin2_fired_ && config_.runin.second_enabled &&
        seconds >= runin1_fired_at_ + config_.runin.second_delay_seconds) {
        decision.actions.push_back(Action::RunIn2);
        runin2_fired_ = true;
    }

    if (decision.actions.empty())
        decision.detail = "no action";
    return decision;
}

} // namespace aurora::streak
