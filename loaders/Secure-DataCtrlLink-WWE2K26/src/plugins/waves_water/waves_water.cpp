// AuroraForge Waves water probe.
// Read-only diagnostic: locates RB_RingTop in the running game, then finds the
// objects that reference the body-name string and dumps their nearby memory.
#include "../shared/plugin_interface.hpp"

#include <windows.h>
#include <psapi.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <set>
#include <string>
#include <thread>
#include <vector>
#include <map>

namespace {

secure_dcl::PluginContext g_context;
std::mutex g_mutex;
std::ofstream g_log;
std::set<std::uint64_t> g_seen;
std::set<std::uint64_t> g_refSeen;
std::map<std::string, std::vector<std::uintptr_t>> g_nameVas;
std::atomic<bool> g_heapScanned{false};
std::atomic<int> g_pass{0};
std::chrono::steady_clock::time_point g_start;
std::string g_prefix;
std::set<std::uintptr_t> g_fogSeen;

const char* kTargets[] = {
    "RB_RingTop",
    "RB_RingTop_hkPrismaticConstraint",
    "Liquid1_v2",
    "Liquid2_v2",
    "Water.ysh",
    "vfx_wwe26_fog_hovering_blue",
    "vfx_wwe25_fog_90_opaque",
};

void RefreshPrefix() {
    std::chrono::duration<double> elapsed = std::chrono::steady_clock::now() - g_start;
    char buffer[64];
    std::snprintf(buffer, sizeof(buffer), "[P%d t=%010.3f] ", g_pass.load(), elapsed.count());
    g_prefix = buffer;
}

void LogLine(const std::string& line) {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_log.is_open()) {
        g_log << g_prefix << line << "\n";
        g_log.flush();
    }
}

void DumpBytes(const std::uint8_t* address, std::size_t bytes);

void ClampedDump(std::uintptr_t dumpStart, std::size_t bytes) {
    MEMORY_BASIC_INFORMATION info{};
    if (VirtualQuery(reinterpret_cast<const void*>(dumpStart), &info, sizeof(info)) == 0) return;
    const std::uintptr_t regionEnd = reinterpret_cast<std::uintptr_t>(info.BaseAddress) + info.RegionSize;
    if (dumpStart >= regionEnd) return;
    DumpBytes(reinterpret_cast<const std::uint8_t*>(dumpStart),
              std::min<std::size_t>(bytes, static_cast<std::size_t>(regionEnd - dumpStart)));
}

std::string Hex(std::uint64_t value) {
    char buffer[32];
    std::snprintf(buffer, sizeof(buffer), "0x%llX", static_cast<unsigned long long>(value));
    return buffer;
}

bool Readable(DWORD protect) {
    if (protect & PAGE_NOACCESS) return false;
    if (protect & PAGE_GUARD) return false;
    return (protect & (PAGE_READONLY | PAGE_READWRITE | PAGE_WRITECOPY |
                       PAGE_EXECUTE_READ | PAGE_EXECUTE_READWRITE | PAGE_EXECUTE_WRITECOPY)) != 0;
}

    // SEH-guarded single u64 read (safe during allocator churn).
    bool ReadU64Safe(std::uintptr_t address, std::uint64_t* out) {
        __try {
            *out = *reinterpret_cast<const std::uint64_t*>(address);
            return true;
        } __except (EXCEPTION_EXECUTE_HANDLER) {
            return false;
        }
    }

// SEH-guarded u64 sweep of one committed region. Returns false if any read
// faulted (region raced an allocator free/decommit). Records up to
// kMaxFindings hit addresses into a caller-provided plain array (no C++
// objects on the __try frame).
struct RegionSweepResult {
    std::size_t count;
    std::uintptr_t addresses[64];
};

bool SweepRegionForU64(const std::uint8_t* begin, const std::uint8_t* end,
                       std::uint64_t value, RegionSweepResult* result) {
    __try {
        std::size_t n = 0;
        for (const std::uint8_t* p = begin; p + 8 <= end; p += 8) {
            const std::uint64_t v = *reinterpret_cast<const std::uint64_t*>(p);
            if (v != value) continue;
            if (n < 64) {
                result->addresses[n++] = reinterpret_cast<std::uintptr_t>(p);
            }
        }
        result->count = n;
        return true;
    } __except (EXCEPTION_EXECUTE_HANDLER) {
        result->count = 0;
        return false;
    }
}

// SEH-guarded multi-value u64 sweep: finds hits for ANY of up to 16 values.
struct MultiSweepHit {
    std::uintptr_t place;
    int index;
};
struct MultiSweepResult {
    std::size_t count;
    MultiSweepHit hits[160];
};

bool SweepRegionForValues(const std::uint8_t* begin, const std::uint8_t* end,
                          const std::uint64_t* values, const int vcount,
                          MultiSweepResult* result) {
    __try {
        std::size_t n = 0;
        for (const std::uint8_t* p = begin; p + 8 <= end; p += 8) {
            const std::uint64_t v = *reinterpret_cast<const std::uint64_t*>(p);
            if (v == 0) continue;
            for (int i = 0; i < vcount; ++i) {
                if (v == values[i] && n < 160) {
                    result->hits[n].place = reinterpret_cast<std::uintptr_t>(p);
                    result->hits[n].index = i;
                    ++n;
                    break;
                }
            }
        }
        result->count = n;
        return true;
    } __except (EXCEPTION_EXECUTE_HANDLER) {
        result->count = 0;
        return false;
    }
}

void DumpBytes(const std::uint8_t* address, std::size_t bytes) {
    char line[256];
    for (std::size_t row = 0; row < bytes; row += 16) {
        std::string hex;
        for (std::size_t i = 0; i < 16 && row + i < bytes; ++i) {
            char byte[4];
            std::snprintf(byte, sizeof(byte), "%02X ", address[row + i]);
            hex += byte;
        }
        std::snprintf(line, sizeof(line), "  %s | %s", Hex(reinterpret_cast<std::uintptr_t>(address + row)).c_str(), hex.c_str());
        LogLine(line);
    }
}

void ScanRange(const std::uint8_t* base, std::size_t size, const char* needle) {
    const std::size_t needle_len = std::strlen(needle);
    if (needle_len == 0 || size < needle_len) return;

    std::size_t cursor = 0;
    while (cursor < size) {
        MEMORY_BASIC_INFORMATION info{};
        if (VirtualQuery(base + cursor, &info, sizeof(info)) == 0) break;
        const std::size_t offset = static_cast<const std::uint8_t*>(info.BaseAddress) - base;
        if (offset >= size) break;
        const std::size_t region = std::min<std::size_t>(info.RegionSize, size - offset);
        if (info.State == MEM_COMMIT && Readable(info.Protect)) {
            const std::uint8_t* begin = base + offset;
            const std::uint8_t* end = begin + region;
            const std::uint8_t* hit = begin;
            while (hit + needle_len <= end) {
                hit = std::search(hit, end - needle_len + 1,
                                  reinterpret_cast<const std::uint8_t*>(needle),
                                  reinterpret_cast<const std::uint8_t*>(needle) + needle_len);
                if (hit == end - needle_len + 1) break;
                const std::uintptr_t va = reinterpret_cast<std::uintptr_t>(hit);
                const std::uint64_t key = (static_cast<std::uint64_t>(va) << 8) ^
                                          static_cast<std::uint64_t>(needle_len);
                if (g_seen.insert(key).second) {
                    LogLine(std::string("FOUND ") + needle + " rva=" +
                            Hex(va - reinterpret_cast<std::uintptr_t>(base)) + " va=" + Hex(va));
                    g_nameVas[needle].push_back(va);
                }
                hit += needle_len;
            }
        }
        if (region == 0) break;
        cursor = offset + region;
    }
}

void ScanPointers(const std::uint8_t* base, std::size_t size, std::uintptr_t target, const char* label) {
    const std::uintptr_t end = reinterpret_cast<std::uintptr_t>(base) + size;
    std::size_t refs = 0;
    for (std::uintptr_t address = reinterpret_cast<std::uintptr_t>(base);
         address + sizeof(std::uint64_t) <= end && refs < 12; address += sizeof(std::uint64_t)) {
        MEMORY_BASIC_INFORMATION info{};
        if (VirtualQuery(reinterpret_cast<const void*>(address), &info, sizeof(info)) == 0) break;
        const std::size_t region = info.RegionSize;
        if (info.State != MEM_COMMIT || !Readable(info.Protect)) {
            if (region == 0) break;
            address = reinterpret_cast<std::uintptr_t>(info.BaseAddress) + region - sizeof(std::uint64_t);
            continue;
        }
        const std::uintptr_t regionEnd = reinterpret_cast<std::uintptr_t>(info.BaseAddress) + region;
        const std::uintptr_t stop = std::min<std::uintptr_t>(regionEnd, end);
        for (; address + sizeof(std::uint64_t) <= stop && refs < 12; address += sizeof(std::uint64_t)) {
            const auto value = *reinterpret_cast<const std::uint64_t*>(address);
            if (value != static_cast<std::uint64_t>(target)) continue;
            const std::uint64_t key = (static_cast<std::uint64_t>(address) << 8) ^ target;
            if (!g_refSeen.insert(key).second) continue;
            LogLine(std::string("REF ") + label + " target=" + Hex(target) +
                    " at=" + Hex(address) + " rva=" +
                    Hex(address - reinterpret_cast<std::uintptr_t>(base)));
            const std::size_t dumpBytes = 160;
            const std::uintptr_t dumpStart = address >= 64 ? address - 64 : address;
            DumpBytes(reinterpret_cast<const std::uint8_t*>(dumpStart), dumpBytes);
            refs += 1;
        }
        address = stop;
    }
    LogLine(std::string("REFCOUNT ") + label + " " + std::to_string(refs));
}

void HeapScan(const std::uint8_t* moduleBase, std::size_t moduleSize) {
    struct Target {
        std::string label;
        std::uint64_t value;
        int hits;
    };
    std::vector<Target> targets;
    for (const auto& entry : g_nameVas) {
        if (entry.first != "RB_RingTop" && entry.first != "RB_RingTop_hkPrismaticConstraint") continue;
        for (std::size_t i = 0; i < entry.second.size() && i < 2; ++i)
            targets.push_back({entry.first, static_cast<std::uint64_t>(entry.second[i]), 0});
    }
    const std::uint64_t tableEntry =
        static_cast<std::uint64_t>(reinterpret_cast<std::uintptr_t>(moduleBase)) + 0x3D3BC10ull;
    targets.push_back({"RINGTOP_TABLE_ENTRY", tableEntry, 0});

    const std::uintptr_t moduleStart = reinterpret_cast<std::uintptr_t>(moduleBase);
    const std::uintptr_t moduleEnd = moduleStart + moduleSize;
    const std::uintptr_t limit = 0x7FFFFFFE0000ull;

    const char* kHeapNames[] = {
        "RB_RingTop_hkPrismaticConstraint",
        "hkPrismaticConstraint",
        "RB_RingTop",
        "hkpPrismaticConstraintData",
        "vfx_wwe26_fog_hovering_blue",
        "vfx_wwe25_fog_90_opaque",
    };

    // Pass 1: the constraint name may only exist in heap memory, not the module.
    // Find the literal strings first, then treat their addresses as pointer targets.
    std::uintptr_t address = 0x10000;
    std::size_t scanned = 0;
    std::set<std::uint64_t> stringHits;
    while (address < limit) {
        MEMORY_BASIC_INFORMATION info{};
        if (VirtualQuery(reinterpret_cast<const void*>(address), &info, sizeof(info)) == 0) break;
        const std::uintptr_t regionBase = reinterpret_cast<std::uintptr_t>(info.BaseAddress);
        const std::uintptr_t regionEnd = regionBase + info.RegionSize;
        const bool usable = info.State == MEM_COMMIT && Readable(info.Protect) &&
                            info.Type != MEM_IMAGE &&
                            (regionEnd <= moduleStart || regionBase >= moduleEnd);
        if (usable && info.RegionSize <= (64ull << 20)) {
            const auto* begin = reinterpret_cast<const std::uint8_t*>(regionBase);
            const auto* end = reinterpret_cast<const std::uint8_t*>(regionEnd);
            for (const char* needle : kHeapNames) {
                const std::size_t len = std::strlen(needle);
                if (len == 0 || len > info.RegionSize) continue;
                const auto* at = begin;
                int found = 0;
                while (at + len <= end && found < 3) {
                    at = std::search(at, end, reinterpret_cast<const std::uint8_t*>(needle),
                                     reinterpret_cast<const std::uint8_t*>(needle) + len);
                    if (at == end) break;
                    const auto va = reinterpret_cast<std::uintptr_t>(at);
                    if (stringHits.insert(static_cast<std::uint64_t>(va)).second) {
                        LogLine(std::string("HEAPSTR ") + needle + " at=" + Hex(va));
                        if (std::strcmp(needle, "RB_RingTop_hkPrismaticConstraint") == 0 ||
                            std::strcmp(needle, "hkPrismaticConstraint") == 0) {
                            targets.push_back({"HEAP_" + std::string(needle),
                                               static_cast<std::uint64_t>(va), 0});
                        }
                    }
                    found += 1;
                    at += len;
                }
            }
            scanned += info.RegionSize;
        }
        if (regionEnd <= address) break;
        address = regionEnd;
    }
    LogLine("HEAPSTRSCAN done scannedMB=" + std::to_string(scanned / (1024 * 1024)) +
            " strings=" + std::to_string(stringHits.size()) + " targets=" + std::to_string(targets.size()));

    // Pass 2: pointers to any target found so far (SEH-guarded sweep per region).
    std::uint64_t values[16] = {};
    const char* valueLabels[16] = {};
    int vcount = 0;
    for (const auto& target : targets) {
        if (vcount >= 16) break;
        values[vcount] = target.value;
        valueLabels[vcount] = target.label.c_str();
        ++vcount;
    }
    std::vector<int> hitCaps(static_cast<std::size_t>(vcount), 0);

    address = 0x10000;
    scanned = 0;
    int sweepFaults = 0;
    while (address < limit) {
        MEMORY_BASIC_INFORMATION info{};
        if (VirtualQuery(reinterpret_cast<const void*>(address), &info, sizeof(info)) == 0) break;
        const std::uintptr_t regionBase = reinterpret_cast<std::uintptr_t>(info.BaseAddress);
        const std::uintptr_t regionEnd = regionBase + info.RegionSize;
        const bool usable = info.State == MEM_COMMIT && Readable(info.Protect) &&
                            info.Type != MEM_IMAGE &&
                            (regionEnd <= moduleStart || regionBase >= moduleEnd);
        if (usable) {
            MultiSweepResult r{};
            if (SweepRegionForValues(reinterpret_cast<const std::uint8_t*>(regionBase),
                                     reinterpret_cast<const std::uint8_t*>(regionEnd),
                                     values, vcount, &r)) {
                for (std::size_t i = 0; i < r.count; ++i) {
                    const int idx = r.hits[i].index;
                    if (hitCaps[static_cast<std::size_t>(idx)] >= 6) continue;
                    hitCaps[static_cast<std::size_t>(idx)] += 1;
                    LogLine(std::string("HEAPREF ") + valueLabels[idx] + " target=" +
                            Hex(values[idx]) + " at=" + Hex(r.hits[i].place));
                    ClampedDump(static_cast<std::uintptr_t>(
                                    r.hits[i].place >= 64 ? r.hits[i].place - 64 : r.hits[i].place),
                                160);
                }
            } else {
                sweepFaults += 1;
                LogLine("HEAPSWEEPFAULT at=" + Hex(regionBase));
            }
            scanned += info.RegionSize;
        }
        if (regionEnd <= address) break;
        address = regionEnd;
    }
    LogLine("HEAPSCAN done scannedMB=" + std::to_string(scanned / (1024 * 1024)) +
            " targets=" + std::to_string(targets.size()) + " sweepFaults=" + std::to_string(sweepFaults));
}

void ScanFogResource() {
    const std::uint64_t fogHash = 0xE1165F1760DD96FCull; // vfx_wwe26_fog_hovering_blue.pkfx
    const std::uintptr_t moduleStart = reinterpret_cast<std::uintptr_t>(g_context.game_module);
    const std::uintptr_t moduleEnd = moduleStart + 0x3DC2E000ull;
    const std::uintptr_t limit = 0x7FFFFFFE0000ull;
    std::uintptr_t address = 0x10000;
    int found = 0;
    int dumped = 0;
    std::size_t scanned = 0;
    while (address < limit) {
        MEMORY_BASIC_INFORMATION info{};
        if (VirtualQuery(reinterpret_cast<const void*>(address), &info, sizeof(info)) == 0) break;
        const std::uintptr_t regionBase = reinterpret_cast<std::uintptr_t>(info.BaseAddress);
        const std::uintptr_t regionEnd = regionBase + info.RegionSize;
        const bool usable = info.State == MEM_COMMIT && Readable(info.Protect) &&
                            info.Type != MEM_IMAGE && info.RegionSize <= (64ull << 20);
        if (usable) {
            RegionSweepResult r{};
            if (SweepRegionForU64(reinterpret_cast<const std::uint8_t*>(regionBase),
                                  reinterpret_cast<const std::uint8_t*>(regionEnd),
                                  fogHash, &r)) {
                found += static_cast<int>(r.count);
                for (std::size_t i = 0; i < r.count && dumped < 32; ++i) {
                    const std::uintptr_t p = r.addresses[i];
                    if (!g_fogSeen.insert(p).second) continue;
                    ++dumped;
                    LogLine("FOGREF hash at=" + Hex(p));
                    const std::uintptr_t start = p >= 64 ? p - 64 : p;
                    std::size_t count = 0;
                    MEMORY_BASIC_INFORMATION di{};
                    if (VirtualQuery(reinterpret_cast<const void*>(start), &di, sizeof(di)) != 0) {
                        const std::uintptr_t dEnd =
                            reinterpret_cast<std::uintptr_t>(di.BaseAddress) + di.RegionSize;
                        if (start < dEnd) {
                            count = std::min<std::size_t>(256, static_cast<std::size_t>(dEnd - start));
                            DumpBytes(reinterpret_cast<const std::uint8_t*>(start), count);
                        }
                    }
                    // any module pointers inside the dumped object are candidate vtables/functions
                    const std::uintptr_t scanEnd = std::min<std::uintptr_t>(start + 256, start + count);
                    for (std::uintptr_t q = start; q + 8 <= scanEnd; q += 8) {
                        std::uint64_t inner = 0;
                        if (!ReadU64Safe(q, &inner)) break;
                        if (inner > moduleStart && inner < moduleEnd) {
                            LogLine("  MODPTR at=" + Hex(q) + " -> rva=" + Hex(inner - moduleStart));
                            // if it looks like a vtable, list its first entries
                            MEMORY_BASIC_INFORMATION vi{};
                            if (VirtualQuery(reinterpret_cast<const void*>(inner), &vi, sizeof(vi)) != 0 &&
                                vi.State == MEM_COMMIT && Readable(vi.Protect)) {
                                for (int slot = 0; slot < 16; ++slot) {
                                    std::uint64_t fn = 0;
                                    if (!ReadU64Safe(inner + slot * 8, &fn)) break;
                                    if (fn > moduleStart && fn < moduleEnd)
                                        LogLine("    VT[" + std::to_string(slot) + "] rva=" + Hex(fn - moduleStart));
                                }
                            }
                        }
                    }
                }
            } else {
                LogLine("FOGSWEEPFAULT at=" + Hex(regionBase));
            }
            scanned += info.RegionSize;
        }
        if (regionEnd <= address) break;
        address = regionEnd;
    }
    LogLine("FOGSCAN done scannedMB=" + std::to_string(scanned / (1024 * 1024)) +
            " hits=" + std::to_string(found) + " newDumps=" + std::to_string(dumped) +
            " uniqueTotal=" + std::to_string(g_fogSeen.size()));
}

void ScanOnce() {
    g_pass.fetch_add(1);
    RefreshPrefix();
    LogLine("PASS " + std::to_string(g_pass.load()) + " begin");
    MODULEINFO info{};
    if (!GetModuleInformation(GetCurrentProcess(), g_context.game_module, &info, sizeof(info))) {
        LogLine("ERROR GetModuleInformation failed");
        return;
    }
    const auto* base = reinterpret_cast<const std::uint8_t*>(info.lpBaseOfDll);
    LogLine("SCAN base=" + Hex(reinterpret_cast<std::uintptr_t>(base)) +
            " size=" + Hex(info.SizeOfImage));
    for (const char* target : kTargets) ScanRange(base, info.SizeOfImage, target);
    if (!g_heapScanned.exchange(true)) HeapScan(base, info.SizeOfImage);
    ScanFogResource();
    for (const auto va : g_nameVas["RB_RingTop"]) ScanPointers(base, info.SizeOfImage, va, "RB_RingTop");
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext& context) {
    g_context = context;
    g_start = std::chrono::steady_clock::now();
    RefreshPrefix();
    std::error_code ec;
    const auto log_dir = context.game_dir / "mods" / "_aurora-test-caks";
    std::filesystem::create_directories(log_dir, ec);
    g_log.open(log_dir / "waves-water-probe.log", std::ios::out | std::ios::app);
    LogLine("WavesWaterProbe start (v5: pass/time stamps, all-pass fog scan, clamped dumps)");
    if (context.log) context.log("WavesWaterProbe: pointer probe installed");

    std::thread([]() {
        for (int pass = 0; pass < 40; ++pass) {
            std::this_thread::sleep_for(std::chrono::seconds(pass == 0 ? 5 : 10));
            ScanOnce();
        }
        RefreshPrefix();
        LogLine("WavesWaterProbe done (40 passes)");
    }).detach();
    return true;
}
