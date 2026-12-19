#include "plugin_interface.hpp"

#include <windows.h>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>

namespace fs = std::filesystem;

int main(int argc, char **argv) {
    if (argc < 2) {
        std::cerr << "usage: mod_manager_smoke <AuroraForge.CAKModLoader.ftrib>\n";
        return 2;
    }
    const fs::path plugin = fs::absolute(argv[1]);
    const fs::path root = fs::temp_directory_path() / "aurora-mod-manager-smoke";
    fs::remove_all(root);
    fs::create_directories(root / "mods");
    fs::create_directories(root / "sound");
    std::ofstream(root / "mods" / "base.cak") << "x";
    std::ofstream(root / "sound" / "Custom_Music.pck") << "x";

    HMODULE module = LoadLibraryW(plugin.c_str());
    if (!module) {
        std::cerr << "FAIL: could not load plugin\n";
        return 1;
    }
    const auto init = reinterpret_cast<secure_dcl::PluginInitFn>(GetProcAddress(module, "PluginInit"));
    if (!init) {
        std::cerr << "FAIL: PluginInit export missing\n";
        return 1;
    }

    secure_dcl::PluginContext context{};
    context.game_module = GetModuleHandleW(nullptr);
    context.game_dir = root;
    context.log = [](const std::string &message) { std::cout << "[plugin] " << message << '\n'; };
    context.profile = nullptr;
    init(context);

    Sleep(500);
    keybd_event(VK_F8, 0, 0, 0);
    keybd_event(VK_F8, 0, KEYEVENTF_KEYUP, 0);
    Sleep(500);
    HWND window = FindWindowW(L"AuroraForgeModManagerWindow", nullptr);
    if (!window) {
        std::cerr << "FAIL: F8 did not create the mod manager window\n";
        return 1;
    }
    PostMessageW(window, WM_KEYDOWN, VK_SPACE, 0);
    PostMessageW(window, WM_KEYDOWN, VK_RETURN, 0);
    Sleep(500);

    std::ifstream saved(root / "mods" / "mod-selection.json");
    const std::string json((std::istreambuf_iterator<char>(saved)), {});
    saved.close();
    if (json.find("base.cak") == std::string::npos || json.find("false") == std::string::npos) {
        std::cerr << "FAIL: mod-selection.json did not record the toggled mod\n";
        return 1;
    }
    std::cout << "PASS: F8 mod manager opened, toggled, and saved mod-selection.json\n";
    fs::remove_all(root);
    return 0;
}
