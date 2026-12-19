// Aurora Forge — CakeHook framework contract tool.
//
//   contract                          print the observed third-party framework ABI
//   link <file>                       validate a bounded snapshot of a link object
//   hooks <image> <base> <site> <len> [--exec VA SIZE]... [--func VA END]...
//
// Offline only: nothing is loaded, mapped, patched or executed.
#include "framework_contract.hpp"
#include "hook_site.hpp"

#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <string>
#include <vector>

namespace {

bool parse_u64(const std::string &text, std::uint64_t &value) {
    if (text.empty()) return false;
    char *end = nullptr;
    const unsigned long long parsed = std::strtoull(text.c_str(), &end, 0);
    if (end == text.c_str() || *end != '\0') return false;
    value = parsed;
    return true;
}

std::vector<std::uint8_t> read_file(const std::string &path, bool &ok) {
    std::ifstream stream(path, std::ios::binary | std::ios::ate);
    if (!stream) {
        ok = false;
        return {};
    }
    const std::streamoff size = stream.tellg();
    if (size <= 0) {
        ok = false;
        return {};
    }
    stream.seekg(0);
    std::vector<std::uint8_t> data(static_cast<std::size_t>(size));
    stream.read(reinterpret_cast<char *>(data.data()), size);
    ok = stream.good() || stream.eof();
    return data;
}

int run_link(const std::string &path) {
    bool ok = false;
    const std::vector<std::uint8_t> data = read_file(path, ok);
    if (!ok) {
        std::fprintf(stderr, "contract-tool: cannot read %s\n", path.c_str());
        return 1;
    }
    const aurora::cakehook::LinkView view = aurora::cakehook::validate_link(data.data(), data.size());
    std::printf("link: %s%s, bundle=0x%llx\n", aurora::cakehook::describe(view.verdict),
                view.legacy_layout ? " (legacy layout)" : "",
                static_cast<unsigned long long>(view.bundle));
    return view.verdict == aurora::cakehook::LinkVerdict::Ok ? 0 : 2;
}

int run_hooks(const std::vector<std::string> &arguments) {
    // arguments[0] = image, [1] = base, [2] = site, [3] = length, then flag/VA/size triples.
    if (arguments.size() < 4) {
        std::fprintf(stderr, "usage: hooks <image> <base> <site> <len> [--exec VA SIZE] [--func VA END]\n");
        return 1;
    }
    std::uint64_t base = 0, site = 0, length = 0;
    if (!parse_u64(arguments[1], base) || !parse_u64(arguments[2], site) || !parse_u64(arguments[3], length)) {
        std::fprintf(stderr, "contract-tool: base, site and length must be numbers\n");
        return 1;
    }
    bool ok = false;
    const std::vector<std::uint8_t> image = read_file(arguments[0], ok);
    if (!ok) {
        std::fprintf(stderr, "contract-tool: cannot read %s\n", arguments[0].c_str());
        return 1;
    }

    std::vector<aurora::cakehook::SectionRange> sections;
    std::vector<aurora::cakehook::FunctionRange> functions;
    for (std::size_t index = 4; index < arguments.size();) {
        if (index + 2 >= arguments.size()) {
            std::fprintf(stderr, "contract-tool: %s needs two numbers\n", arguments[index].c_str());
            return 1;
        }
        std::uint64_t first = 0, second = 0;
        if (!parse_u64(arguments[index + 1], first) || !parse_u64(arguments[index + 2], second)) {
            std::fprintf(stderr, "contract-tool: %s needs two numbers\n", arguments[index].c_str());
            return 1;
        }
        if (arguments[index] == "--exec") {
            sections.push_back({first, second, true});
        } else if (arguments[index] == "--func") {
            functions.push_back({first, second});
        } else {
            std::fprintf(stderr, "contract-tool: unknown option %s\n", arguments[index].c_str());
            return 1;
        }
        index += 3;
    }

    const aurora::cakehook::HookSiteReport report =
        aurora::cakehook::pre_screen(image.data(), image.size(), base, site, static_cast<std::size_t>(length),
                                     sections, functions);
    std::fputs(aurora::cakehook::hook_site_text(report).c_str(), stdout);
    return report.safe() ? 0 : 3;
}

} // namespace

int main(int argc, char **argv) {
    std::vector<std::string> arguments;
    for (int index = 1; index < argc; ++index) arguments.emplace_back(argv[index]);
    if (arguments.empty()) {
        std::fprintf(stderr, "usage: contract-tool <contract|link|hooks> ...\n");
        return 1;
    }
    if (arguments[0] == "contract") {
        std::fputs(aurora::cakehook::contract_report().c_str(), stdout);
        return 0;
    }
    if (arguments[0] == "link" && arguments.size() >= 2) return run_link(arguments[1]);
    if (arguments[0] == "hooks") {
        std::vector<std::string> rest(arguments.begin() + 1, arguments.end());
        return run_hooks(rest);
    }
    std::fprintf(stderr, "contract-tool: unknown command\n");
    return 1;
}
