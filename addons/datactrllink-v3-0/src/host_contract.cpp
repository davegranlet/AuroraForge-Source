#include "host_contract.hpp"

#include <algorithm>
#include <cstdio>
#include <map>
#include <set>

namespace aurora::host {

const char* reason_code(Reason reason) {
    switch (reason) {
    case Reason::load: return "load";
    case Reason::wrong_extension: return "wrong_extension";
    case Reason::not_regular: return "not_regular";
    case Reason::reparse_point: return "reparse_point";
    case Reason::unlisted: return "unlisted";
    case Reason::hash_mismatch: return "hash_mismatch";
    case Reason::duplicate: return "duplicate";
    case Reason::conflict: return "conflict";
    case Reason::missing_core: return "missing_core";
    case Reason::too_many: return "too_many";
    }
    return "unknown";
}

const char* reason_text(Reason reason) {
    switch (reason) {
    case Reason::load: return "will load";
    case Reason::wrong_extension:
        return "file extension is not one this host loads";
    case Reason::not_regular:
        return "not a regular file";
    case Reason::reparse_point:
        return "junction or symbolic link; refused";
    case Reason::unlisted:
        return "filename is not in this build's approved registry";
    case Reason::hash_mismatch:
        return "content does not match the approved build for this filename";
    case Reason::duplicate:
        return "same filename appears more than once";
    case Reason::conflict:
        return "duplicate filenames disagree on content";
    case Reason::missing_core:
        return "the core host plugin is missing or unusable";
    case Reason::too_many:
        return "over this host's plugin budget";
    }
    return "unknown";
}

std::string ascii_lower(const std::string& value) {
    std::string out = value;
    for (char& c : out) {
        if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
    }
    return out;
}

std::string extension_of(const std::string& filename) {
    const std::size_t slash = filename.find_last_of("\\/");
    const std::size_t dot = filename.find_last_of('.');
    if (dot == std::string::npos) return {};
    if (slash != std::string::npos && dot < slash) return {};
    return ascii_lower(filename.substr(dot));
}

namespace {

bool extension_allowed(const std::string& filename, const Policy& policy) {
    const std::string ext = extension_of(filename);
    if (ext.empty()) return false;
    for (const std::string& allowed : policy.extensions) {
        if (ascii_lower(allowed) == ext) return true;
    }
    return false;
}

const Approved* find_approved(const std::string& filename, const Policy& policy) {
    const std::string key = ascii_lower(filename);
    for (const Approved& entry : policy.approved) {
        if (ascii_lower(entry.filename) == key) return &entry;
    }
    return nullptr;
}

int order_index(const std::string& filename, const Policy& policy) {
    const std::string key = ascii_lower(filename);
    for (std::size_t i = 0; i < policy.order.size(); ++i) {
        if (ascii_lower(policy.order[i]) == key) return static_cast<int>(i);
    }
    return -1;
}

struct Pending {
    Candidate candidate;
    const Approved* approved = nullptr;
    std::string sort_key;
    int priority = 0;
    int explicit_order = -1;
    std::size_t decision_index = 0;
};

} // namespace

LoadPlan resolve_plan(const std::vector<Candidate>& candidates, const Policy& policy) {
    LoadPlan plan;
    std::vector<Pending> pending;
    std::map<std::string, std::size_t> seen; // lower-case filename -> index

    // Pass 1: eligibility (extension, file kind, registry, duplicates).
    for (const Candidate& candidate : candidates) {
        Decision decision;
        decision.candidate = candidate;

        if (!extension_allowed(candidate.filename, policy)) {
            decision.reason = Reason::wrong_extension;
            decision.detail = std::string(reason_text(Reason::wrong_extension)) + " (" +
                              extension_of(candidate.filename) + ")";
            plan.decisions.push_back(decision);
            continue;
        }
        if (!candidate.regular_file) {
            decision.reason = Reason::not_regular;
            decision.detail = reason_text(Reason::not_regular);
            plan.decisions.push_back(decision);
            continue;
        }
        if (candidate.reparse_point) {
            decision.reason = Reason::reparse_point;
            decision.detail = reason_text(Reason::reparse_point);
            plan.decisions.push_back(decision);
            continue;
        }

        const std::string key = ascii_lower(candidate.filename);
        const auto previous = seen.find(key);
        if (previous != seen.end()) {
            const Candidate& first = plan.decisions[previous->second].candidate;
            decision.reason = Reason::duplicate;
            decision.detail = reason_text(Reason::duplicate);
            if (first.size != candidate.size || ascii_lower(first.sha256) != ascii_lower(candidate.sha256)) {
                decision.reason = Reason::conflict;
                decision.detail = reason_text(Reason::conflict);
                plan.valid = false;
                plan.errors.push_back("conflicting duplicates: " + candidate.filename);
            }
            plan.decisions.push_back(decision);
            continue;
        }
        seen.emplace(key, plan.decisions.size());

        const Approved* approved = find_approved(candidate.filename, policy);
        if (approved == nullptr && !policy.allow_unlisted) {
            decision.reason = Reason::unlisted;
            decision.detail = reason_text(Reason::unlisted);
            plan.decisions.push_back(decision);
            continue;
        }
        if (approved != nullptr && !approved->sha256.empty()) {
            if (ascii_lower(candidate.sha256) != ascii_lower(approved->sha256)) {
                decision.reason = Reason::hash_mismatch;
                decision.detail = reason_text(Reason::hash_mismatch);
                plan.decisions.push_back(decision);
                continue;
            }
        }

        // Eligible: queue it for ordering.
        decision.reason = Reason::load;
        decision.detail = reason_text(Reason::load);
        Pending entry;
        entry.candidate = candidate;
        entry.approved = approved;
        entry.sort_key = key;
        entry.priority = approved != nullptr ? approved->priority : 0;
        entry.explicit_order = order_index(candidate.filename, policy);
        entry.decision_index = plan.decisions.size();
        pending.push_back(entry);
        plan.decisions.push_back(decision);
    }

    // Pass 2: core dependency. A build that needs its core plugin must not load
    // user plugins without it; the reference host has the same implicit coupling
    // (it maps cakehook.dlp before anything else) but never reports it.
    bool core_ok = true;
    if (policy.require_core) {
        core_ok = false;
        for (const Pending& entry : pending) {
            if (entry.approved != nullptr && entry.approved->is_core) {
                core_ok = true;
                break;
            }
        }
        if (!core_ok) {
            plan.valid = false;
            plan.errors.push_back("core host plugin is missing or unusable");
        }
    }

    // Pass 3: deterministic ordering. Explicit order first, then registry
    // priority, then case-insensitive filename. Directory iteration order is
    // never used - that is the one behaviour of the reference host we refuse to
    // copy, because it makes two identical installs load differently.
    std::stable_sort(pending.begin(), pending.end(), [](const Pending& a, const Pending& b) {
        const bool a_ordered = a.explicit_order >= 0;
        const bool b_ordered = b.explicit_order >= 0;
        if (a_ordered != b_ordered) return a_ordered;
        if (a_ordered && b_ordered) return a.explicit_order < b.explicit_order;
        if (a.priority != b.priority) return a.priority < b.priority;
        return a.sort_key < b.sort_key;
    });

    std::size_t position = 0;
    for (Pending& entry : pending) {
        Decision& decision = plan.decisions[entry.decision_index];
        if (!core_ok) {
            decision.reason = Reason::missing_core;
            decision.detail = reason_text(Reason::missing_core);
            continue;
        }
        if (position >= policy.max_plugins) {
            decision.reason = Reason::too_many;
            decision.detail = reason_text(Reason::too_many);
            continue;
        }
        decision.reason = Reason::load;
        decision.detail = reason_text(Reason::load);
        decision.position = position++;
        plan.loads.push_back(decision);
    }

    return plan;
}

namespace {

std::string json_escape(const std::string& value) {
    std::string out;
    out.reserve(value.size() + 8);
    for (const char c : value) {
        switch (c) {
        case '"': out += "\\\""; break;
        case '\\': out += "\\\\"; break;
        case '\n': out += "\\n"; break;
        case '\r': out += "\\r"; break;
        case '\t': out += "\\t"; break;
        default:
            if (static_cast<unsigned char>(c) < 0x20) {
                char buffer[8];
                std::snprintf(buffer, sizeof(buffer), "\\u%04x", static_cast<unsigned>(c) & 0xFF);
                out += buffer;
            } else {
                out += c;
            }
        }
    }
    return out;
}

} // namespace

std::string plan_json(const LoadPlan& plan) {
    std::vector<const Decision*> ordered;
    ordered.reserve(plan.decisions.size());
    for (const Decision& decision : plan.decisions) ordered.push_back(&decision);
    std::sort(ordered.begin(), ordered.end(), [](const Decision* a, const Decision* b) {
        return ascii_lower(a->candidate.filename) < ascii_lower(b->candidate.filename);
    });

    std::string out = "{\n  \"valid\": ";
    out += plan.valid ? "true" : "false";
    out += ",\n  \"load_count\": " + std::to_string(plan.loads.size());
    out += ",\n  \"errors\": [";
    for (std::size_t i = 0; i < plan.errors.size(); ++i) {
        if (i != 0) out += ", ";
        out += "\"" + json_escape(plan.errors[i]) + "\"";
    }
    out += "],\n  \"decisions\": [";
    for (std::size_t i = 0; i < ordered.size(); ++i) {
        const Decision& d = *ordered[i];
        out += i == 0 ? "\n" : ",\n";
        out += "    {\"filename\": \"" + json_escape(d.candidate.filename) + "\", ";
        out += "\"reason\": \"" + std::string(reason_code(d.reason)) + "\", ";
        out += "\"size\": " + std::to_string(d.candidate.size) + ", ";
        if (d.reason == Reason::load) {
            out += "\"position\": " + std::to_string(d.position);
        } else {
            out += "\"position\": null";
        }
        out += "}";
    }
    out += "\n  ]\n}\n";
    return out;
}

std::string plan_summary(const LoadPlan& plan) {
    std::size_t rejected = 0;
    for (const Decision& decision : plan.decisions) {
        if (decision.reason != Reason::load) ++rejected;
    }
    std::string out = std::to_string(plan.loads.size()) + " plugin(s) will load";
    if (rejected != 0) out += ", " + std::to_string(rejected) + " refused";
    if (!plan.valid) out += " (plan refused)";
    return out;
}

} // namespace aurora::host
