// Aurora Forge — live-module glue for the anchor engine.
//
// Kept out of anchor_engine.hpp so the engine stays pure and testable. Only the
// loader plugins include this file.

#pragma once

#include "anchor_engine.hpp"

#include <windows.h>

#include <string>
#include <vector>

namespace aurora::anchors {

// Section split used by the measured behaviour: signatures are searched in
// executable, committed sections; pointer slots (vtables) live in the
// non-executable ones.
struct ModuleView {
    HMODULE module = nullptr;
    std::vector<Range> exec;
    std::vector<Range> data;

    Image exec_image() const {
        Image img{};
        img.data = reinterpret_cast<std::uint8_t*>(module);
        img.size = image_size();
        img.ranges = exec.empty() ? nullptr : exec.data();
        img.range_count = exec.size();
        return img;
    }

    Image data_image() const {
        Image img{};
        img.data = reinterpret_cast<std::uint8_t*>(module);
        img.size = image_size();
        img.ranges = data.empty() ? nullptr : data.data();
        img.range_count = data.size();
        return img;
    }

    std::size_t image_size() const {
        if (module == nullptr) return 0;
        const auto* base = reinterpret_cast<const std::uint8_t*>(module);
        const auto* dos = reinterpret_cast<const IMAGE_DOS_HEADER*>(base);
        if (dos == nullptr || dos->e_magic != IMAGE_DOS_SIGNATURE) return 0;
        const auto* nt = reinterpret_cast<const IMAGE_NT_HEADERS*>(base + dos->e_lfanew);
        if (nt == nullptr || nt->Signature != IMAGE_NT_SIGNATURE) return 0;
        return nt->OptionalHeader.SizeOfImage;
    }
};

inline bool build_module_view(HMODULE module, ModuleView& view, std::string& why) {
    view = ModuleView{};
    view.module = module;
    if (module == nullptr) {
        why = "game module handle is null";
        return false;
    }

    const auto* base = reinterpret_cast<const std::uint8_t*>(module);
    const auto* dos = reinterpret_cast<const IMAGE_DOS_HEADER*>(base);
    if (dos == nullptr || dos->e_magic != IMAGE_DOS_SIGNATURE) {
        why = "game module has no MZ header";
        return false;
    }
    const auto* nt = reinterpret_cast<const IMAGE_NT_HEADERS*>(base + dos->e_lfanew);
    if (nt == nullptr || nt->Signature != IMAGE_NT_SIGNATURE) {
        why = "game module has no PE header";
        return false;
    }

    const IMAGE_SECTION_HEADER* section = IMAGE_FIRST_SECTION(nt);
    for (unsigned i = 0; i < nt->FileHeader.NumberOfSections; ++i, ++section) {
        const std::size_t size = section->Misc.VirtualSize != 0 ? section->Misc.VirtualSize
                                                               : section->SizeOfRawData;
        if (size == 0 || section->VirtualAddress == 0) continue;

        // Only committed, readable, non-guard pages are offered to the engine.
        auto* start = const_cast<std::uint8_t*>(base) + section->VirtualAddress;
        MEMORY_BASIC_INFORMATION info{};
        if (VirtualQuery(start, &info, sizeof(info)) == 0) continue;
        if (info.State != MEM_COMMIT) continue;
        if (info.Protect == 0 || (info.Protect & (PAGE_NOACCESS | PAGE_GUARD)) != 0) continue;

        Range range{start, size};
        const bool executable = (section->Characteristics & IMAGE_SCN_MEM_EXECUTE) != 0;
        if (executable) {
            view.exec.push_back(range);
        } else if ((section->Characteristics & IMAGE_SCN_MEM_WRITE) != 0 ||
                   (section->Characteristics & IMAGE_SCN_MEM_READ) != 0) {
            // vtables are in .rdata (read-only) or .data (read/write)
            view.data.push_back(range);
        }
    }

    if (view.exec.empty()) {
        why = "game module has no executable section";
        return false;
    }
    return true;
}

// Applies a plan in order. On the first failure the already-written range is
// rolled back from the recorded pre-patch bytes, so the caller never ends up
// with half a patch.
inline bool commit_plan(const Plan& plan, std::string& why) {
    std::size_t applied = 0;
    for (const Write& w : plan.writes) {
        DWORD previous = 0;
        if (!VirtualProtect(w.address, w.size, PAGE_EXECUTE_READWRITE, &previous)) {
            why = std::string("VirtualProtect failed for ") + w.what;
            break;
        }
        std::memcpy(w.address, w.bytes, w.size);
        FlushInstructionCache(GetCurrentProcess(), w.address, w.size);
        DWORD ignored = 0;
        VirtualProtect(w.address, w.size, previous, &ignored);
        ++applied;
    }

    if (applied == plan.writes.size()) return true;

    for (std::size_t i = applied; i-- > 0;) {
        const Write& w = plan.writes[i];
        DWORD previous = 0;
        if (!VirtualProtect(w.address, w.size, PAGE_EXECUTE_READWRITE, &previous)) continue;
        std::memcpy(w.address, w.before, w.size);
        FlushInstructionCache(GetCurrentProcess(), w.address, w.size);
        DWORD ignored = 0;
        VirtualProtect(w.address, w.size, previous, &ignored);
    }
    return false;
}

// Executable scratch for a stub or trampoline.
inline std::uint8_t* alloc_executable(std::size_t size, const void* initial, std::size_t initial_size,
                                      std::string& why) {
    auto* block = static_cast<std::uint8_t*>(
        VirtualAlloc(nullptr, size, MEM_COMMIT | MEM_RESERVE, PAGE_EXECUTE_READWRITE));
    if (block == nullptr) {
        why = "VirtualAlloc failed";
        return nullptr;
    }
    if (initial != nullptr && initial_size != 0) {
        std::memcpy(block, initial, initial_size);
        FlushInstructionCache(GetCurrentProcess(), block, initial_size);
    }
    return block;
}

} // namespace aurora::anchors
