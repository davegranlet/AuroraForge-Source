// Aurora Forge - loader host contract (v1).
//
// The reference loader resolves what to load by scanning <game>\plugins and
// calling LoadLibrary on every .dlp/.asi it finds, in directory order, with no
// validation. This module is our own answer to the same problem: a deterministic,
// explainable load plan computed from facts the host already has (directory
// listing + SHA-256), with no code from any third-party loader.
//
// It is pure: no Windows headers, no file access, no globals. The caller supplies
// the candidate facts; the plan is data that the host can log, diff or refuse.

#pragma once

#include <cstddef>
#include <cstdint>
#include <string>
#include <vector>

namespace aurora::host {

// Why a candidate did not become a load step. Short codes are what the log and
// the JSON report use; the human text is for the owner-facing summary.
enum class Reason {
    load,              // will be loaded, in this position
    wrong_extension,   // not in the host's allowed extension set
    not_regular,       // directory, device or other non-file entry
    reparse_point,     // junction/symlink - never loaded
    unlisted,          // filename not in the host's approved registry
    hash_mismatch,     // approved filename, unexpected content
    duplicate,         // same filename appears twice
    conflict,          // duplicates that disagree on content: plan refused
    missing_core,      // this build needs the core plugin and it is not usable
    too_many,          // over the host's plugin budget
};

const char* reason_code(Reason reason);
const char* reason_text(Reason reason);

// One file as the host sees it. `sha256` is lower-case hex (empty when the host
// has not hashed it; the plan then refuses any registry check).
struct Candidate {
    std::string filename;
    std::uint64_t size = 0;
    std::string sha256;
    bool regular_file = true;
    bool reparse_point = false;
};

// An approved build of one plugin, exactly like our addon registry entries.
struct Approved {
    std::string filename;
    std::string sha256;   // lower-case hex
    int priority = 0;     // lower loads first when there is no explicit order
    bool is_core = false; // required before non-core plugins may load
};

struct Policy {
    std::vector<std::string> extensions{".ftrib"}; // compat mode adds .dlp/.asi
    std::vector<Approved> approved;
    std::vector<std::string> order;      // explicit filename order, highest precedence
    std::size_t max_plugins = 64;
    bool require_core = false;           // e.g. a compat shim that user plugins need
    bool allow_unlisted = false;         // diagnostic mode only
};

struct Decision {
    Candidate candidate;
    Reason reason = Reason::load;
    std::string detail;      // why, in words, for the log
    std::size_t position = 0; // load position; only meaningful when reason == load
};

struct LoadPlan {
    std::vector<Decision> decisions; // every candidate, in load order then rejections
    std::vector<Decision> loads;     // convenience: only the loads, in order
    std::vector<std::string> errors; // fatal reasons that refuse the whole plan
    bool valid = true;
};

// Deterministic. Same inputs always produce the same plan and the same report.
LoadPlan resolve_plan(const std::vector<Candidate>& candidates, const Policy& policy);

// Stable UTF-8 JSON (sorted by filename) for logs and the mod manager.
std::string plan_json(const LoadPlan& plan);

// One-line owner-facing summary, e.g. "3 plugins will load, 1 rejected".
std::string plan_summary(const LoadPlan& plan);

// Lower-case a copy (ASCII) - used for extension and filename comparisons.
std::string ascii_lower(const std::string& value);

// File extension including the dot, lower-cased ("" when none).
std::string extension_of(const std::string& filename);

} // namespace aurora::host
