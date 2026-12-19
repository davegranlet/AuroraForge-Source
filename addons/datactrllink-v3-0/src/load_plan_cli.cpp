// Aurora Forge - loader host contract CLI.
//
// Two modes, both read-only:
//   --listing <file>  resolve a plan from a facts file produced by the host
//   --scan <dir>      list a plugins directory and resolve a plan from size only
//
// Facts file format (tab separated, '#' comments):
//   <filename>\t<size>\t<sha256 or ->\t<file|dir|reparse>
// Registry file format:
//   <filename>\t<sha256 or ->\t<priority>\t<core|extra>
// Order file: one filename per line.
//
// The tool never loads, maps or executes anything. It exists so the loader's
// decision can be reviewed before the game runs.

#include "host_contract.hpp"

#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

namespace {

std::vector<std::string> split_tabs(const std::string& line) {
    std::vector<std::string> parts;
    std::string current;
    for (const char c : line) {
        if (c == '\t') {
            parts.push_back(current);
            current.clear();
        } else {
            current.push_back(c);
        }
    }
    parts.push_back(current);
    return parts;
}

std::string trim(const std::string& value) {
    const auto first = value.find_first_not_of(" \t\r\n");
    if (first == std::string::npos) return {};
    const auto last = value.find_last_not_of(" \t\r\n");
    return value.substr(first, last - first + 1);
}

bool read_listing(const std::string& path, std::vector<aurora::host::Candidate>& out) {
    std::ifstream input(path);
    if (!input) return false;
    std::string line;
    while (std::getline(input, line)) {
        if (line.empty() || line[0] == '#') continue;
        const auto parts = split_tabs(line);
        if (parts.size() < 4) continue;
        aurora::host::Candidate candidate;
        candidate.filename = trim(parts[0]);
        candidate.size = std::strtoull(parts[1].c_str(), nullptr, 10);
        candidate.sha256 = trim(parts[2]) == "-" ? std::string{} : aurora::host::ascii_lower(trim(parts[2]));
        const std::string kind = trim(parts[3]);
        candidate.regular_file = kind == "file";
        candidate.reparse_point = kind == "reparse";
        out.push_back(candidate);
    }
    return true;
}

bool read_registry(const std::string& path, std::vector<aurora::host::Approved>& out) {
    std::ifstream input(path);
    if (!input) return false;
    std::string line;
    while (std::getline(input, line)) {
        if (line.empty() || line[0] == '#') continue;
        const auto parts = split_tabs(line);
        if (parts.size() < 4) continue;
        aurora::host::Approved entry;
        entry.filename = trim(parts[0]);
        entry.sha256 = trim(parts[1]) == "-" ? std::string{} : aurora::host::ascii_lower(trim(parts[1]));
        entry.priority = std::atoi(parts[2].c_str());
        entry.is_core = trim(parts[3]) == "core";
        out.push_back(entry);
    }
    return true;
}

bool read_order(const std::string& path, std::vector<std::string>& out) {
    std::ifstream input(path);
    if (!input) return false;
    std::string line;
    while (std::getline(input, line)) {
        const std::string value = trim(line);
        if (value.empty() || value[0] == '#') continue;
        out.push_back(value);
    }
    return true;
}

std::vector<std::string> split_commas(const std::string& value) {
    std::vector<std::string> parts;
    std::string current;
    for (const char c : value) {
        if (c == ',') {
            parts.push_back(current);
            current.clear();
        } else {
            current.push_back(c);
        }
    }
    if (!current.empty()) parts.push_back(current);
    return parts;
}

void usage() {
    std::printf(
        "usage: load_plan_cli (--listing <file> | --scan <dir>) [options]\n"
        "  --registry <file>   approved builds: filename<TAB>sha256<TAB>priority<TAB>core|extra\n"
        "  --order <file>      explicit load order, one filename per line\n"
        "  --ext a,b           allowed extensions (default .ftrib)\n"
        "  --require-core      refuse the plan when the core plugin is unusable\n"
        "  --max N             plugin budget (default 64)\n"
        "  --allow-unlisted    diagnostic only: accept files with no registry entry\n"
        "  --json              print the plan as JSON\n");
}

} // namespace

int main(int argc, char** argv) {
    std::string listing;
    std::string scan;
    std::string registry;
    std::string order;
    std::string extensions = ".ftrib";
    bool require_core = false;
    bool allow_unlisted = false;
    bool json = false;
    std::size_t max_plugins = 64;

    for (int i = 1; i < argc; ++i) {
        const std::string arg = argv[i];
        auto next = [&](const char* what) -> std::string {
            if (i + 1 >= argc) {
                std::fprintf(stderr, "missing value for %s\n", what);
                std::exit(2);
            }
            return argv[++i];
        };
        if (arg == "--listing") {
            listing = next("--listing");
        } else if (arg == "--scan") {
            scan = next("--scan");
        } else if (arg == "--registry") {
            registry = next("--registry");
        } else if (arg == "--order") {
            order = next("--order");
        } else if (arg == "--ext") {
            extensions = next("--ext");
        } else if (arg == "--max") {
            max_plugins = std::strtoull(next("--max").c_str(), nullptr, 10);
        } else if (arg == "--require-core") {
            require_core = true;
        } else if (arg == "--allow-unlisted") {
            allow_unlisted = true;
        } else if (arg == "--json") {
            json = true;
        } else if (arg == "--help" || arg == "-h") {
            usage();
            return 0;
        } else {
            std::fprintf(stderr, "unknown argument: %s\n", arg.c_str());
            usage();
            return 2;
        }
    }

    aurora::host::Policy policy;
    policy.extensions = split_commas(extensions);
    policy.require_core = require_core;
    policy.allow_unlisted = allow_unlisted;
    policy.max_plugins = max_plugins;
    if (!registry.empty() && !read_registry(registry, policy.approved)) {
        std::fprintf(stderr, "cannot read registry: %s\n", registry.c_str());
        return 2;
    }
    if (!order.empty() && !read_order(order, policy.order)) {
        std::fprintf(stderr, "cannot read order file: %s\n", order.c_str());
        return 2;
    }

    std::vector<aurora::host::Candidate> candidates;
    if (!listing.empty()) {
        if (!read_listing(listing, candidates)) {
            std::fprintf(stderr, "cannot read listing: %s\n", listing.c_str());
            return 2;
        }
    } else if (!scan.empty()) {
        std::error_code ec;
        for (const auto& entry : std::filesystem::directory_iterator(scan, ec)) {
            aurora::host::Candidate candidate;
            candidate.filename = entry.path().filename().string();
            std::error_code size_error;
            candidate.size = entry.is_regular_file(size_error) ? entry.file_size(size_error) : 0;
            std::error_code attr_error;
            candidate.regular_file = entry.is_regular_file(attr_error);
            candidate.reparse_point = entry.is_symlink(attr_error);
            candidates.push_back(candidate);
        }
        if (ec) {
            std::fprintf(stderr, "cannot scan: %s (%s)\n", scan.c_str(), ec.message().c_str());
            return 2;
        }
    } else {
        usage();
        return 2;
    }

    const aurora::host::LoadPlan plan = aurora::host::resolve_plan(candidates, policy);

    if (json) {
        std::fputs(aurora::host::plan_json(plan).c_str(), stdout);
    } else {
        std::printf("%s\n", aurora::host::plan_summary(plan).c_str());
        for (const aurora::host::Decision& decision : plan.decisions) {
            std::printf("  %-40s %-16s %s\n", decision.candidate.filename.c_str(),
                        aurora::host::reason_code(decision.reason), decision.detail.c_str());
        }
        for (const std::string& error : plan.errors) {
            std::printf("  error: %s\n", error.c_str());
        }
    }
    return plan.valid ? 0 : 1;
}
