// Aurora Forge - offline tests for the loader host contract.
//
// No game, no Windows APIs: the plan resolver is pure, so every rule in the
// contract can be asserted here.

#include "host_contract.hpp"

#include <algorithm>
#include <cstdio>
#include <string>
#include <vector>

namespace {

namespace host = aurora::host;

int g_failures = 0;

void check(bool condition, const std::string& what) {
    if (condition) {
        std::printf("  ok   %s\n", what.c_str());
    } else {
        std::printf("  FAIL %s\n", what.c_str());
        ++g_failures;
    }
}

host::Candidate file(const std::string& name, std::uint64_t size, const std::string& hash,
                     bool regular = true, bool reparse = false) {
    host::Candidate candidate;
    candidate.filename = name;
    candidate.size = size;
    candidate.sha256 = hash;
    candidate.regular_file = regular;
    candidate.reparse_point = reparse;
    return candidate;
}

host::Policy ftrib_policy() {
    host::Policy policy;
    policy.extensions = {".ftrib"};
    policy.approved = {
        {"AuroraForge.CAKModLoader.ftrib", "aaaa", 10, false},
        {"AuroraForge.Entrance60FPS.ftrib", "bbbb", 20, false},
        {"AuroraForge.Core.ftrib", "cccc", 0, true},
        {"AuroraForge.Example.Test.ftrib", "dddd", 30, false},
    };
    return policy;
}

const host::Decision* find(const host::LoadPlan& plan, const std::string& name) {
    for (const host::Decision& decision : plan.decisions) {
        if (host::ascii_lower(decision.candidate.filename) == host::ascii_lower(name)) return &decision;
    }
    return nullptr;
}

void test_basics() {
    std::printf("helpers\n");
    check(host::extension_of("A.FTRIB") == ".ftrib", "extension is lower-cased");
    check(host::extension_of("noext") == "", "no extension is empty");
    check(host::extension_of("a.b.c") == ".c", "last dot wins");
    check(host::extension_of("dir.with.dot\\file") == "", "dots in directories are ignored");
    check(host::ascii_lower("AbC.ftrib") == "abc.ftrib", "ascii_lower folds only A-Z");
}

void test_eligibility() {
    std::printf("eligibility\n");
    host::Policy policy = ftrib_policy();
    const std::vector<host::Candidate> candidates = {
        file("AuroraForge.CAKModLoader.ftrib", 100, "aaaa"),
        file("Plugin.dlp", 100, "eeee"),
        file("AuroraForge.Entrance60FPS.ftrib", 100, "bbbb", false),
        file("AuroraForge.Core.ftrib", 100, "cccc", true, true),
        file("Unknown.ftrib", 100, "ffff"),
        file("AuroraForge.Example.Test.ftrib", 100, "dddd"),
        file("AuroraForge.Example.Test.ftrib", 200, "9999"),
    };
    const host::LoadPlan plan = host::resolve_plan(candidates, policy);
    check(plan.valid == false, "a conflict refuses the whole plan");
    check(plan.loads.size() == 2, "the two eligible plugins load");
    check(find(plan, "Plugin.dlp")->reason == host::Reason::wrong_extension, ".dlp refused when only .ftrib is allowed");
    check(find(plan, "AuroraForge.Example.Test.ftrib")->reason == host::Reason::load,
          "the first copy of a conflicting pair is still reported");
    check(plan.decisions.back().reason == host::Reason::conflict,
          "same filename with different content is a conflict");
    check(find(plan, "Unknown.ftrib")->reason == host::Reason::unlisted, "unlisted filename is refused");
    check(!plan.valid, "a conflict refuses the whole plan");
}

void test_separate_rules() {
    std::printf("individual refusals\n");
    host::Policy policy = ftrib_policy();

    {
        const std::vector<host::Candidate> c = {file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa", false)};
        const host::LoadPlan plan = host::resolve_plan(c, policy);
        check(find(plan, "AuroraForge.CAKModLoader.ftrib")->reason == host::Reason::not_regular,
              "directory is refused");
    }
    {
        const std::vector<host::Candidate> c = {file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa", true, true)};
        const host::LoadPlan plan = host::resolve_plan(c, policy);
        check(find(plan, "AuroraForge.CAKModLoader.ftrib")->reason == host::Reason::reparse_point,
              "reparse point is refused");
    }
    {
        const std::vector<host::Candidate> c = {file("AuroraForge.CAKModLoader.ftrib", 1, "zzzz")};
        const host::LoadPlan plan = host::resolve_plan(c, policy);
        check(find(plan, "AuroraForge.CAKModLoader.ftrib")->reason == host::Reason::hash_mismatch,
              "hash mismatch is refused");
        check(plan.loads.empty(), "nothing loads after a hash mismatch");
    }
    {
        host::Policy permissive = policy;
        permissive.allow_unlisted = true;
        const std::vector<host::Candidate> c = {file("ThirdParty.ftrib", 1, "9999")};
        const host::LoadPlan plan = host::resolve_plan(c, permissive);
        check(plan.loads.size() == 1, "diagnostic mode can accept an unlisted file");
    }
    {
        const std::vector<host::Candidate> c = {
            file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
            file("auroraforge.cakmodloader.FTRIB", 1, "aaaa"),
        };
        const host::LoadPlan plan = host::resolve_plan(c, policy);
        check(plan.valid, "identical duplicate does not refuse the plan");
        check(plan.loads.size() == 1, "identical duplicate loads once");
        check(plan.decisions.size() == 2, "both entries are reported");
    }
    {
        host::Policy tiny = policy;
        tiny.max_plugins = 1;
        const std::vector<host::Candidate> c = {
            file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
            file("AuroraForge.Entrance60FPS.ftrib", 1, "bbbb"),
        };
        const host::LoadPlan plan = host::resolve_plan(c, tiny);
        check(plan.loads.size() == 1, "budget is enforced");
        const host::Decision* over = find(plan, "AuroraForge.Entrance60FPS.ftrib");
        check(over != nullptr && over->reason == host::Reason::too_many, "the over-budget entry says so");
    }
}

void test_ordering() {
    std::printf("ordering\n");
    host::Policy policy = ftrib_policy();
    std::vector<host::Candidate> candidates = {
        file("AuroraForge.Entrance60FPS.ftrib", 1, "bbbb"),
        file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
    };
    host::LoadPlan plan = host::resolve_plan(candidates, policy);
    check(plan.loads.size() == 2 && plan.loads[0].position == 0, "both load");
    check(plan.loads[0].candidate.filename == "AuroraForge.CAKModLoader.ftrib",
          "registry priority decides order, not directory order");
    check(plan.loads[1].position == 1, "positions are dense");

    host::Policy ordered = policy;
    ordered.order = {"AuroraForge.Entrance60FPS.ftrib"};
    plan = host::resolve_plan(candidates, ordered);
    check(plan.loads[0].candidate.filename == "AuroraForge.Entrance60FPS.ftrib",
          "explicit order beats priority");
}

void test_determinism() {
    std::printf("determinism\n");
    host::Policy policy = ftrib_policy();
    const std::vector<host::Candidate> a = {
        file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
        file("AuroraForge.Entrance60FPS.ftrib", 1, "bbbb"),
    };
    std::vector<host::Candidate> b = a;
    std::reverse(b.begin(), b.end());
    const std::string first = host::plan_json(host::resolve_plan(a, policy));
    const std::string second = host::plan_json(host::resolve_plan(b, policy));
    check(first == second, "the JSON report does not depend on input order");
    check(first.find("\"load_count\": 2") != std::string::npos, "report states the load count");
    check(first.find("\"reason\": \"load\"") != std::string::npos, "report states reasons");
}

void test_core_dependency() {
    std::printf("core dependency\n");
    host::Policy policy = ftrib_policy();
    policy.require_core = true;

    const std::vector<host::Candidate> without = {
        file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
    };
    host::LoadPlan plan = host::resolve_plan(without, policy);
    check(!plan.valid, "missing core refuses the plan");
    check(plan.loads.empty(), "nothing loads without the core plugin");
    check(find(plan, "AuroraForge.CAKModLoader.ftrib")->reason == host::Reason::missing_core,
          "the refusal names the missing core");

    const std::vector<host::Candidate> with = {
        file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
        file("AuroraForge.Core.ftrib", 1, "cccc"),
    };
    plan = host::resolve_plan(with, policy);
    check(plan.valid && plan.loads.size() == 2, "core present loads everything");
    check(plan.loads[0].candidate.filename == "AuroraForge.Core.ftrib", "core loads first");
}

void test_summary() {
    std::printf("summary\n");
    host::Policy policy = ftrib_policy();
    const std::vector<host::Candidate> candidates = {
        file("AuroraForge.CAKModLoader.ftrib", 1, "aaaa"),
        file("Unknown.ftrib", 1, "eeee"),
    };
    const host::LoadPlan plan = host::resolve_plan(candidates, policy);
    const std::string summary = host::plan_summary(plan);
    check(summary.find("1 plugin(s) will load") != std::string::npos, "summary counts loads");
    check(summary.find("1 refused") != std::string::npos, "summary counts refusals");
}

} // namespace

int main() {
    std::printf("datactrllink-v3-0 loader contract tests\n");
    test_basics();
    test_eligibility();
    test_separate_rules();
    test_ordering();
    test_determinism();
    test_core_dependency();
    test_summary();

    if (g_failures == 0) {
        std::printf("all checks passed\n");
        return 0;
    }
    std::printf("%d check(s) failed\n", g_failures);
    return 1;
}
