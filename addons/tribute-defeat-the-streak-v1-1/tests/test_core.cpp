// Offline tests for the Defeat The Streak rule model.
//
// No game, no memory writes: a configuration text in, a match context in, a
// decision out. This is the part of the reference plugin that can be verified
// without a live capture, so it is the part we implement and test.

#include "streak_model.hpp"

#include <cstdio>
#include <string>

namespace st = aurora::streak;

namespace {

int g_checks = 0;
int g_failures = 0;

void check(bool condition, const char *what) {
    ++g_checks;
    if (!condition) {
        ++g_failures;
        std::printf("FAIL: %s\n", what);
    }
}

void check_eq_u32(std::uint32_t got, std::uint32_t want, const char *what) {
    ++g_checks;
    if (got != want) {
        ++g_failures;
        std::printf("FAIL: %s (got %u, want %u)\n", what, got, want);
    }
}

bool has(const st::Decision &decision, st::Action action) {
    for (auto a : decision.actions)
        if (a == action)
            return true;
    return false;
}

std::string shipped_ini() {
    return
        ";; TRIBUTE Defeat The Streak 1.1\n"
        "[General]\n"
        "Enabled=1                 ; 0 = plugin idle\n"
        "UndertakerIds=103,210,796,962,346,1339,1412\n"
        "WrestleManiaArenas=165,519,682,890\n"
        "MatchTypeIds=1,50         ; 1 = 1v1 singles, 50 = Extreme Rules\n"
        "Mirror=None               ; comment\n"
        "\n[Stages]\n"
        "Stage1Seconds=180\nStage2Seconds=360\nStage3Seconds=600\n"
        "Stage4Seconds=900\nStage5Seconds=1200\n"
        "\n[Guard]\nEnabled=1\n"
        "\n[Signature]\nFloorEnabled=1\n"
        "\n[Paybacks]\nInfinite=1\n"
        "\n[Display]\nShowTitle=1\nTitleText=DEFEAT THE STREAK ; comment\n"
        "\n[RunIn]\nEnabled=1\nRunInId=348\nRunInSupport=Undertaker\nRunInSeconds=60\n"
        "RunIn2Enabled=1\nRunIn2Id=246\nRunIn2Support=Undertaker\nRunIn2DelaySeconds=180\n"
        "CalmWaitSeconds=120\nRunInType=1\nRunIn2Type=4\n";
}

st::MatchContext streak_match(std::uint32_t seconds) {
    st::MatchContext context;
    context.match_loaded = true;
    context.undertaker_slot_id = 103;
    context.opponent_slot_id = 500;
    context.arena_id = 165;
    context.match_type_id = 1;
    context.match_seconds = seconds;
    return context;
}

// --------------------------------------------------------------------- parser ---

void test_defaults_and_parse() {
    const st::Config config = st::parse_config(shipped_ini());
    check(config.valid, "config: shipped INI parses");
    check(config.enabled, "config: enabled");
    check(config.notes.empty(), "config: no notes for the shipped INI");
    check(config.undertaker_ids.size() == 7, "config: seven undertaker ids");
    check(config.match_type_ids.size() == 2, "config: two match types");
    check(config.stages.seconds[0] == 180 && config.stages.seconds[4] == 1200,
          "config: stage thresholds");
    check(config.guard.enabled && config.signature.floor_enabled && config.paybacks.infinite,
          "config: rule switches");
    check(config.title_text == "DEFEAT THE STREAK", "config: title text");
    check(config.runin.enabled && config.runin.wrestler_id == 348 && config.runin.seconds == 60,
          "config: run-in 1");
    check(config.runin.second_enabled && config.runin.second_wrestler_id == 246 &&
              config.runin.second_delay_seconds == 180,
          "config: run-in 2");
}

void test_validation_failures() {
    const std::string bad_stage =
        "[Stages]\nStage1Seconds=300\nStage2Seconds=200\n";
    const st::Config config = st::parse_config(bad_stage);
    check(!config.valid, "config: non-increasing stages rejected");
    check(!config.notes.empty(), "config: rejection is explained");

    check(!st::parse_config("[Guard]\nThresholdPercent=0\n").valid,
          "config: zero guard threshold rejected");
    check(!st::parse_config("[Signature]\nFloorPercent=150\n").valid,
          "config: floor above 100 rejected");
    check(!st::parse_config("[RunIn]\nEnabled=1\nRunInId=0\n").valid,
          "config: run-in without an id rejected");
    check(!st::parse_config("[General]\nEnabled=2\n").valid,
          "config: bad boolean rejected");
    check(!st::parse_config("[General]\nUndertakerIds=0,1\n").valid, "config: id 0 rejected");
}

void test_notes() {
    const st::Config same =
        st::parse_config("[RunIn]\nEnabled=1\nRunInId=348\nRunIn2Enabled=1\nRunIn2Id=348\n");
    check(same.valid, "config: same-run-in-id is a note, not a failure");
    check(!same.runin.second_enabled, "config: run-in 2 switched off");
    check(!same.notes.empty(), "config: note recorded");

    const st::Config unknown = st::parse_config("Advanced.LogLevel=3\nHotkeys=F1\n");
    check(unknown.valid, "config: unknown keys do not fail the file");
    check(unknown.notes.size() == 2, "config: unknown keys are noted");
}

void test_title_rules() {
    check(st::sanitise_title("defeat the streak") == "DEFEAT THE STREAK", "title: upper-cased");
    check(st::sanitise_title("a-b_c!") == "A B C ", "title: other characters become spaces");
    check(st::sanitise_title("DROP: 123") == "DROP: 123", "title: colon and digits kept");
    const std::string long_text(40, 'A');
    check(st::sanitise_title(long_text).size() == 24, "title: truncated to 24");
    check(st::sanitise_title("") == "", "title: empty stays empty for the caller to default");
}

// ----------------------------------------------------------------------- gate ---

void test_gate() {
    const st::Config config = st::parse_config(shipped_ini());

    check(st::evaluate_gate(config, streak_match(10)).accepts_play, "gate: accepted");

    st::MatchContext idle = streak_match(10);
    idle.match_loaded = false;
    check(st::evaluate_gate(config, idle).reason == st::GateReason::NoMatch, "gate: no match");

    st::MatchContext wrong_arena = streak_match(10);
    wrong_arena.arena_id = 1;
    check(st::evaluate_gate(config, wrong_arena).reason == st::GateReason::ArenaNotListed,
          "gate: arena not listed");

    st::MatchContext wrong_type = streak_match(10);
    wrong_type.match_type_id = 7;
    check(st::evaluate_gate(config, wrong_type).reason == st::GateReason::MatchTypeNotListed,
          "gate: match type not listed");

    st::MatchContext no_taker = streak_match(10);
    no_taker.undertaker_slot_id = 0;
    check(st::evaluate_gate(config, no_taker).reason == st::GateReason::NoUndertaker,
          "gate: no undertaker");

    st::MatchContext tag = streak_match(10);
    tag.opponent_slot_id = 0;
    check(st::evaluate_gate(config, tag).reason == st::GateReason::NotSingles,
          "gate: tags rejected");

    st::MatchContext mirror = streak_match(10);
    mirror.opponent_is_undertaker = true;
    check(st::evaluate_gate(config, mirror).reason == st::GateReason::MirrorSuppressed,
          "gate: mirror suppressed with Mirror=None");

    st::Config mirror_both = st::parse_config(shipped_ini() + "[General]\nMirror=Both\n");
    check(st::evaluate_gate(mirror_both, mirror).accepts_play,
          "gate: Mirror=Both allows the mirror match");
}

// ---------------------------------------------------------------------- rules ---

void test_stages() {
    const st::Config config = st::parse_config(shipped_ini());
    check_eq_u32(st::stage_at(config, 0), 0, "stage: before stage 1");
    check_eq_u32(st::stage_at(config, 179), 0, "stage: 179 s");
    check_eq_u32(st::stage_at(config, 180), 1, "stage: 180 s");
    check_eq_u32(st::stage_at(config, 359), 1, "stage: 359 s");
    check_eq_u32(st::stage_at(config, 360), 2, "stage: 360 s");
    check_eq_u32(st::stage_at(config, 1200), 5, "stage: 1200 s");
    check_eq_u32(st::stage_at(config, 99999), 5, "stage: capped at 5");
}

void test_guard_window() {
    st::Config config = st::parse_config(shipped_ini());
    config.guard.window_seconds = 300;
    config.guard.max_resets_per_window = 1;
    config.guard.until_seconds = 600;
    st::Runner runner(config);

    std::uint32_t guard_calls = 0;
    for (std::uint32_t t = 0; t <= 900; t += 10) {
        const st::Decision decision = runner.tick(streak_match(t));
        if (has(decision, st::Action::HealthGuard))
            ++guard_calls;
    }
    // Windows 0 (0-299) and 1 (300-599) each allow one reset; from 600 s the
    // guard is past its deadline.
    check_eq_u32(guard_calls, 2, "guard: one reset per window, none after the deadline");

    st::Config unlimited = config;
    unlimited.guard.max_resets_per_window = 3;
    st::Runner runner2(unlimited);
    std::uint32_t calls2 = 0;
    for (std::uint32_t t = 0; t < 300; t += 10) {
        if (has(runner2.tick(streak_match(t)), st::Action::HealthGuard))
            ++calls2;
    }
    check_eq_u32(calls2, 3, "guard: max resets per window honoured");
}

void test_signature_and_paybacks_expire() {
    const st::Config config = st::parse_config(shipped_ini());
    st::Runner runner(config);

    const st::Decision early = runner.tick(streak_match(100));
    check(has(early, st::Action::SignatureFloor), "signature: active before the deadline");
    check(has(early, st::Action::InfinitePaybacks), "paybacks: active before the deadline");

    const st::Decision late = runner.tick(streak_match(700));
    check(!has(late, st::Action::SignatureFloor), "signature: expired after 600 s");
    check(!has(late, st::Action::InfinitePaybacks), "paybacks: expired after 600 s");
}

void test_finisher_override() {
    st::Config config = st::parse_config(shipped_ini() +
                                         "[Stages]\nFinisher1Value=2\nFinisher2Value=3\n"
                                         "Finisher3Value=4\n");
    st::Runner runner(config);

    const st::Decision before = runner.tick(streak_match(100));
    check(!has(before, st::Action::FinisherOverride), "finisher: nothing before stage 1");

    const st::Decision stage1 = runner.tick(streak_match(200));
    check(has(stage1, st::Action::FinisherOverride), "finisher: stage 1 applies");
    check_eq_u32(stage1.finisher_value, 2, "finisher: stage 1 value");

    const st::Decision again = runner.tick(streak_match(210));
    check(!has(again, st::Action::FinisherOverride), "finisher: not re-applied in the same stage");

    const st::Decision stage2 = runner.tick(streak_match(400));
    check_eq_u32(stage2.finisher_value, 3, "finisher: stage 2 value");

    const st::Decision stage4 = runner.tick(streak_match(1000));
    check_eq_u32(stage4.finisher_value, 4, "finisher: stages 4-5 clamp to the last value");
}

void test_runin_schedule() {
    const st::Config config = st::parse_config(shipped_ini());
    st::Runner runner(config);

    std::uint32_t runin1 = 0, runin2 = 0;
    for (std::uint32_t t = 0; t <= 600; t += 5) {
        const st::Decision decision = runner.tick(streak_match(t));
        if (has(decision, st::Action::RunIn1))
            ++runin1;
        if (has(decision, st::Action::RunIn2))
            ++runin2;
    }
    check_eq_u32(runin1, 1, "run-in 1: fires exactly once");
    check_eq_u32(runin2, 1, "run-in 2: fires exactly once");
    check(runner.runin1_fired() && runner.runin2_fired(), "run-in: latched");

    // No-DQ match: the reference never adds run-in records there.
    st::Runner nodq(config);
    st::MatchContext context = streak_match(60);
    context.no_dq = true;
    check(!has(nodq.tick(context), st::Action::RunIn1), "run-in: blocked when DQ is off");

    // Disabled run-ins.
    st::Config off = st::parse_config(shipped_ini() + "RunIn.Enabled=0\n");
    st::Runner no_runin(off);
    check(!has(no_runin.tick(streak_match(120)), st::Action::RunIn1),
          "run-in: master switch off");
}

void test_reset_between_matches() {
    const st::Config config = st::parse_config(shipped_ini());
    st::Runner runner(config);
    runner.tick(streak_match(120));
    check(runner.runin1_fired(), "reset: fired in match 1");
    runner.reset();
    check(!runner.runin1_fired(), "reset: cleared for match 2");
}

void test_gate_blocks_all_rules() {
    st::Config config = st::parse_config(shipped_ini());
    st::Runner runner(config);
    st::MatchContext context = streak_match(400);
    context.arena_id = 999;
    const st::Decision decision = runner.tick(context);
    check(decision.actions.empty(), "gate: nothing runs when the gate refuses");
    check(decision.detail == "arena-not-in-list", "gate: refusal named in the detail");
}

} // namespace

int main() {
    test_defaults_and_parse();
    test_validation_failures();
    test_notes();
    test_title_rules();
    test_gate();
    test_stages();
    test_guard_window();
    test_signature_and_paybacks_expire();
    test_finisher_override();
    test_runin_schedule();
    test_reset_between_matches();
    test_gate_blocks_all_rules();

    std::printf("%d checks, %d failures\n", g_checks, g_failures);
    return g_failures == 0 ? 0 : 1;
}
