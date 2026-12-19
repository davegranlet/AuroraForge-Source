// Aurora Forge — JiggleForce-compatible configuration tool.
//
// Commands
//   validate <file.ini>   parse, resolve and report diagnostics (exit 2 on error)
//   compile  <file.ini>   same, but emit the resolved profile as JSON
//   scan     <image>      verify the game-code anchors against a PE image
//
// Offline only: this tool never loads, maps, patches or executes anything.
#include "jiggle_anchors.hpp"
#include "jiggle_config.hpp"

#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

namespace {

std::string read_file(const std::string &path, bool &ok) {
    std::ifstream stream(path, std::ios::binary);
    if (!stream) {
        ok = false;
        return {};
    }
    std::ostringstream buffer;
    buffer << stream.rdbuf();
    ok = true;
    return buffer.str();
}

std::vector<std::uint8_t> read_image(const std::string &path, bool &ok) {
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
    std::vector<std::uint8_t> image(static_cast<std::size_t>(size));
    stream.read(reinterpret_cast<char *>(image.data()), size);
    ok = stream.good() || stream.eof();
    return image;
}

void usage() {
    std::fprintf(stderr,
                 "usage:\n"
                 "  jiggle-tool validate <file.ini>\n"
                 "  jiggle-tool compile  <file.ini> [--json|--text]\n"
                 "  jiggle-tool scan     <image-file> [--json]\n");
}

} // namespace

int main(int argc, char **argv) {
    std::vector<std::string> arguments;
    for (int index = 1; index < argc; ++index) arguments.emplace_back(argv[index]);

    if (arguments.empty()) {
        usage();
        return 1;
    }
    const std::string command = arguments[0];
    bool json = false;
    std::string path;
    for (std::size_t index = 1; index < arguments.size(); ++index) {
        if (arguments[index] == "--json") {
            json = true;
        } else if (arguments[index] == "--text") {
            json = false;
        } else if (path.empty()) {
            path = arguments[index];
        }
    }

    if (command == "validate" || command == "compile") {
        if (path.empty()) {
            usage();
            return 1;
        }
        bool ok = false;
        const std::string text = read_file(path, ok);
        if (!ok) {
            std::fprintf(stderr, "jiggle-tool: cannot read %s\n", path.c_str());
            return 1;
        }
        const aurora::jiggle::CompileResult result = aurora::jiggle::compile_ini(text);
        std::fputs(json ? aurora::jiggle::to_json(result).c_str() : aurora::jiggle::to_text(result).c_str(), stdout);
        return result.ok() ? 0 : 2;
    }

    if (command == "scan") {
        if (path.empty()) {
            usage();
            return 1;
        }
        bool ok = false;
        const std::vector<std::uint8_t> image = read_image(path, ok);
        if (!ok) {
            std::fprintf(stderr, "jiggle-tool: cannot read %s\n", path.c_str());
            return 1;
        }
        const aurora::jiggle::AnchorReport report =
            aurora::jiggle::verify_anchors(image.data(), image.size());
        std::fputs(json ? aurora::jiggle::anchors_to_json(report, path, image.size()).c_str()
                        : aurora::jiggle::anchors_to_text(report).c_str(),
                  stdout);
        return report.supported() ? 0 : 3;
    }

    usage();
    return 1;
}
