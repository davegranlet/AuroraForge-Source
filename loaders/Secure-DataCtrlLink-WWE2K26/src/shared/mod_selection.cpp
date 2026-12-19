#include "mod_selection.hpp"

#include <algorithm>
#include <cctype>
#include <fstream>
#include <iterator>
#include <unordered_map>
#include <unordered_set>

namespace secure_dcl {
namespace {
constexpr std::size_t kMaxSelectionBytes = 64 * 1024;
constexpr std::size_t kMaxSelectionEntries = 128;

std::string lower(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(),
                   [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return value;
}

bool safe_name(const std::string &name, bool &package, std::string &error) {
    if (name.empty() || name == "." || name == ".." || name.find('/') != std::string::npos ||
        name.find('\\') != std::string::npos || name.find(':') != std::string::npos) {
        error = "entry must be one direct-child filename";
        return false;
    }
    const auto folded = lower(name);
    if (folded.ends_with(".cak"))
        package = false;
    else if (folded.ends_with(".pck"))
        package = true;
    else {
        error = "entries must end in .cak or .pck";
        return false;
    }
    return true;
}

struct Parser {
    std::string_view text;
    std::size_t at{};
    std::string error;

    void ws() {
        while (at < text.size() && std::isspace(static_cast<unsigned char>(text[at])))
            ++at;
    }
    bool take(char value) {
        ws();
        if (at < text.size() && text[at] == value) {
            ++at;
            return true;
        }
        return false;
    }
    bool fail(const char *message) {
        if (error.empty())
            error = message;
        return false;
    }
    bool string(std::string &out) {
        ws();
        if (at >= text.size() || text[at++] != '"')
            return fail("expected JSON string");
        while (at < text.size()) {
            const unsigned char value = static_cast<unsigned char>(text[at++]);
            if (value == '"')
                return true;
            if (value < 0x20)
                return fail("control character in string");
            if (value != '\\') {
                out.push_back(static_cast<char>(value));
                continue;
            }
            if (at >= text.size())
                return fail("truncated string escape");
            const char escaped = text[at++];
            if (escaped == '"' || escaped == '\\' || escaped == '/')
                out.push_back(escaped);
            else
                return fail("unsupported string escape");
        }
        return fail("unterminated string");
    }
    bool boolean(bool &out) {
        ws();
        if (text.substr(at, 4) == "true") {
            at += 4;
            out = true;
            return true;
        }
        if (text.substr(at, 5) == "false") {
            at += 5;
            out = false;
            return true;
        }
        return fail("expected boolean");
    }
    bool version_one() {
        ws();
        if (at < text.size() && text[at] == '1') {
            ++at;
            return true;
        }
        return fail("version must be 1");
    }
};
}

std::filesystem::path mod_selection_path(const std::filesystem::path &game_dir) {
    return game_dir / L"mods" / L"mod-selection.json";
}

ModSelection load_mod_selection(const std::filesystem::path &game_dir) {
    ModSelection result;
    std::error_code ec;
    const auto path = mod_selection_path(game_dir);
    const auto status = std::filesystem::symlink_status(path, ec);
    if (ec || !std::filesystem::exists(status))
        return result;
    result.present = true;
    if (!std::filesystem::is_regular_file(status) || std::filesystem::is_symlink(status)) {
        result.error = "mod-selection.json must be a regular non-link file";
        return result;
    }
    const auto size = std::filesystem::file_size(path, ec);
    if (ec || size == 0 || size > kMaxSelectionBytes) {
        result.error = "mod-selection.json is empty or exceeds 64 KiB";
        return result;
    }
    std::ifstream input(path, std::ios::binary);
    if (!input) {
        result.error = "could not open mod-selection.json";
        return result;
    }
    std::string text((std::istreambuf_iterator<char>(input)), {});
    Parser parser{text, 0, {}};
    if (!parser.take('{')) {
        result.error = "expected JSON object";
        return result;
    }
    bool version = false, mods = false;
    std::vector<ModSelectionEntry> entries;
    parser.ws();
    while (!parser.take('}')) {
        std::string key;
        if (!parser.string(key) || !parser.take(':'))
            break;
        if (key == "version") {
            if (version || !parser.version_one()) {
                if (parser.error.empty())
                    parser.error = "duplicate version";
                break;
            }
            version = true;
        } else if (key == "mods") {
            if (mods || !parser.take('[')) {
                if (parser.error.empty())
                    parser.error = "duplicate mods";
                break;
            }
            mods = true;
            parser.ws();
            if (!parser.take(']')) {
                while (true) {
                    if (!parser.take('{')) {
                        parser.fail("expected mod object");
                        break;
                    }
                    ModSelectionEntry entry;
                    bool have_name = false, have_enabled = false;
                    parser.ws();
                    while (!parser.take('}')) {
                        std::string field;
                        if (!parser.string(field) || !parser.take(':'))
                            break;
                        if (field == "name") {
                            if (have_name || !parser.string(entry.name)) {
                                parser.fail("invalid name");
                                break;
                            }
                            have_name = true;
                        } else if (field == "enabled") {
                            if (have_enabled || !parser.boolean(entry.enabled)) {
                                parser.fail("invalid enabled flag");
                                break;
                            }
                            have_enabled = true;
                        } else {
                            parser.fail("unknown mod field");
                            break;
                        }
                        if (parser.take('}')) {
                            --parser.at;
                            continue;
                        }
                        if (!parser.take(','))
                            break;
                    }
                    if (!parser.error.empty())
                        break;
                    std::string reason;
                    if (!have_name || !have_enabled) {
                        parser.fail("mod entries require name and enabled");
                        break;
                    }
                    if (!safe_name(entry.name, entry.package, reason)) {
                        parser.fail(reason.c_str());
                        break;
                    }
                    if (entries.size() >= kMaxSelectionEntries) {
                        parser.fail("selection entry limit exceeded");
                        break;
                    }
                    entries.push_back(std::move(entry));
                    if (parser.take(']'))
                        break;
                    if (!parser.take(',')) {
                        parser.fail("expected comma in mods");
                        break;
                    }
                }
            }
        } else {
            parser.fail("unknown top-level field");
            break;
        }
        if (!parser.error.empty())
            break;
        if (parser.take('}')) {
            --parser.at;
            continue;
        }
        if (!parser.take(',')) {
            parser.fail("expected comma in object");
            break;
        }
    }
    if (parser.error.empty() && version && mods) {
        result.valid = true;
        result.entries = std::move(entries);
    } else {
        result.error = parser.error.empty() ? "selection requires version and mods" : parser.error;
    }
    return result;
}

bool save_mod_selection(const std::filesystem::path &game_dir, const ModSelection &selection) {
    const auto path = mod_selection_path(game_dir);
    std::error_code ec;
    std::filesystem::create_directories(path.parent_path(), ec);
    std::ofstream output(path.string() + ".tmp", std::ios::binary | std::ios::trunc);
    if (!output)
        return false;
    output << "{\n  \"version\": 1,\n  \"mods\": [\n";
    for (std::size_t i = 0; i < selection.entries.size(); ++i) {
        const auto &entry = selection.entries[i];
        output << "    {\"name\": \"" << entry.name << "\", \"enabled\": "
               << (entry.enabled ? "true" : "false") << "}";
        if (i + 1 < selection.entries.size())
            output << ',';
        output << '\n';
    }
    output << "  ]\n}\n";
    output.close();
    if (!output) {
        std::filesystem::remove(path.string() + ".tmp", ec);
        return false;
    }
    std::filesystem::remove(path, ec);
    std::filesystem::rename(path.string() + ".tmp", path, ec);
    return !ec;
}

std::vector<ModSelectionEntry> discover_mods(const std::filesystem::path &game_dir,
                                             const ModManifest &manifest) {
    std::vector<ModSelectionEntry> output;
    std::unordered_set<std::string> seen;
    auto add = [&](const std::string &name, bool package) {
        if (name.empty())
            return;
        const auto folded = lower(name);
        if (!seen.insert(folded).second)
            return;
        output.push_back({name, true, package});
    };
    if (manifest.valid) {
        for (const auto &name : manifest.cak_order)
            add(name, false);
        for (const auto &name : manifest.package_order)
            add(name, true);
    }
    std::error_code ec;
    const auto mods = game_dir / L"mods";
    for (std::filesystem::directory_iterator it(mods, ec), end; !ec && it != end; it.increment(ec)) {
        const auto &entry = *it;
        if (entry.is_symlink(ec) || !entry.is_regular_file(ec))
            continue;
        const auto name = entry.path().filename().string();
        const auto folded = lower(name);
        if (folded.ends_with(".cak"))
            add(name, false);
    }
    ec.clear();
    const auto sound = game_dir / L"sound";
    for (std::filesystem::directory_iterator it(sound, ec), end; !ec && it != end; it.increment(ec)) {
        const auto &entry = *it;
        if (entry.is_symlink(ec) || !entry.is_regular_file(ec))
            continue;
        const auto name = entry.path().filename().string();
        const auto folded = lower(name);
        if (folded.starts_with("custom") && folded.ends_with(".pck"))
            add(name, true);
    }
    std::sort(output.begin(), output.end(), [](const auto &left, const auto &right) {
        return lower(left.name) < lower(right.name);
    });
    return output;
}

ModSelection merge_discovered(const ModSelection &stored,
                              const std::vector<ModSelectionEntry> &discovered) {
    ModSelection result = stored;
    result.entries.clear();
    std::unordered_map<std::string, bool> saved;
    for (const auto &entry : stored.entries)
        saved.emplace(lower(entry.name), entry.enabled);
    for (const auto &entry : discovered) {
        auto merged = entry;
        const auto found = saved.find(lower(entry.name));
        merged.enabled = found == saved.end() ? true : found->second;
        result.entries.push_back(std::move(merged));
    }
    result.valid = true;
    return result;
}

bool selection_enabled(const ModSelection &selection, const std::string &name) {
    if (!selection.present || !selection.valid)
        return true;
    const auto folded = lower(name);
    for (const auto &entry : selection.entries) {
        if (lower(entry.name) == folded)
            return entry.enabled;
    }
    return true;
}

} // namespace secure_dcl
