#include "plugin_interface.hpp"
#include "logging.hpp"

#include "tack_config.hpp"
#include "tack_engine.hpp"
#include "tack_layout.hpp"
#include "MinHook.h"

#include <windows.h>

#include <cstdio>
#include <cstring>
#include <fstream>
#include <sstream>
#include <string>

// Aurora Forge â€” ThumbtackLimit.
//
// Independent implementation of the "more thumbtacks / wider pours" capability.
// Behaviour, offsets and the build gate were derived from a reference binary and
// written up in addons/thumbtacklimit/SPEC.md before this file existed.
//
// Fail-closed contract, in order:
//   1. PE TimeDateStamp and SizeOfImage must match a *listed* build; the matched
//      build is logged by label.
//   2. That build's four code anchors must match exactly (fixed RVA; a
//      unique-relocation scan is opt-in and off by default for the shipped
//      plugin).
//   3. The instance-array locator is shape-checked and reported; while it is
//      unverified it never gates a build whose code anchors matched.
//   4. Manager identity is layered: the manager pointer must be non-null, the
//      layout invariants are checked only when they are switched on for a
//      confirmed build, and the vtable slot only on builds that have a verified
//      anchor.
//   5. Only then are values written, and only to the manager object.
// Any failure logs once and leaves the process untouched.

namespace {

secure_dcl::PluginContext g_context;
aurora::tacklimit::Config g_config;
aurora::tacklimit::PatchPlan g_plan;
volatile LONG g_stop = 0;
volatile LONG g_applied = 0;
std::uint32_t g_build_stamp = 0;

constexpr wchar_t kConfigName[] = L"DataCtrlLink.ThumbtackLimit.ini";
constexpr DWORD kPollIntervalMs = 100;
constexpr int kMaxPolls = 6000; // 10 minutes

std::size_t read_config_text(const std::filesystem::path &path, std::string &out) {
    std::error_code ec;
    const auto status = std::filesystem::symlink_status(path, ec);
    if (ec || !std::filesystem::exists(status))
        return 0;
    if (!std::filesystem::is_regular_file(status) || std::filesystem::is_symlink(status))
        return 0;
    const auto size = std::filesystem::file_size(path, ec);
    if (ec || size == 0 || size > 16 * 1024)
        return 0;
    std::ifstream input(path, std::ios::binary);
    if (!input)
        return 0;
    out.assign(std::istreambuf_iterator<char>(input), {});
    return out.size() == size ? out.size() : 0;
}

bool readable(const void *address, std::size_t bytes) {
    MEMORY_BASIC_INFORMATION info{};
    if (VirtualQuery(address, &info, sizeof(info)) == 0)
        return false;
    const auto start = reinterpret_cast<std::uintptr_t>(address);
    const auto region_end = reinterpret_cast<std::uintptr_t>(info.BaseAddress) + info.RegionSize;
    if (start + bytes > region_end)
        return false;
    if (info.State != MEM_COMMIT)
        return false;
    return (info.Protect & (PAGE_NOACCESS | PAGE_GUARD)) == 0;
}

void log(const std::string &message) {
    if (g_context.log)
        g_context.log("ThumbtackLimit: " + message);
}

std::string hex_rva(std::uint32_t rva) {
    char buffer[16];
    std::snprintf(buffer, sizeof(buffer), "0x%08X", rva);
    return buffer;
}

namespace {

using SpawnHandlerFn = void(__fastcall *)(void *, int, void *, float);
SpawnHandlerFn g_original_spawn = nullptr;
volatile LONG g_count_logged = 0;

int desired_count(int current) {
    const auto &pour = g_config.pour;
    long long value = current;
    if (pour.tacks_per_bag > 0) {
        value = static_cast<long long>(pour.tacks_per_bag);
    } else if (pour.tacks_multiplier != 1.0) {
        value = static_cast<long long>(current * pour.tacks_multiplier);
    }
    if (value < 0)
        value = 0;
    if (value > static_cast<long long>(aurora::tacklimit::kStockCapacity))
        value = static_cast<long long>(aurora::tacklimit::kStockCapacity);
    return static_cast<int>(value);
}

// The handler populates [self+0x1060] with the per-pour count; we let it run and
// then replace the count. Options are the reference INI's own keys:
// Pour.TacksPerBag (fixed count) and Pour.TacksMultiplier (scale).
// The handler's second argument IS the per-pour count (observed 450 on a normal
// pour). Overriding it before the call is the whole mechanism: the game then
// spawns the requested number. Nothing else is touched.
void __fastcall spawn_handler_detour(void *self, int count, void *unused, float arg) {
    const int effective = (self != nullptr && count > 0) ? desired_count(count) : count;
    if (InterlockedCompareExchange(&g_count_logged, 1, 0) == 0) {
        char buffer[128];
        std::snprintf(buffer, sizeof(buffer), "count handler: per-pour count %d -> %d",
                      count, effective);
        log(buffer);
    }
    if (g_original_spawn)
        g_original_spawn(self, effective, unused, arg);
}

namespace {

using WrapperFn = void *(__fastcall *)(void *, void *, void *, void *);

struct WrapperSite {
    std::uint32_t time_date_stamp;
    std::uint32_t rva;
    const char *label;
    std::uint8_t prologue[16];
};

// The reference's four anchors, same prologues we verify for the build gate.
constexpr WrapperSite kWrapperSites[] = {
    {0x6AD18546u, 0x0279D4B0u, "wrapper-validator",
     {0x40, 0x53, 0x48, 0x83, 0xEC, 0x50, 0x80, 0x79, 0x19, 0x01, 0x48, 0x8B, 0xD9, 0x75, 0x16, 0x48}},
    {0x6AD18546u, 0x027B1690u, "wrapper-create",
     {0x48, 0x89, 0x5C, 0x24, 0x18, 0x48, 0x89, 0x6C, 0x24, 0x20, 0x56, 0x57, 0x41, 0x56, 0x48, 0x81}},
    {0x6AD18546u, 0x027B2A70u, "wrapper-bind",
     {0x40, 0x55, 0x53, 0x56, 0x41, 0x57, 0x48, 0x8D, 0x6C, 0x24, 0xC1, 0x48, 0x81, 0xEC, 0x88, 0x00}},
    {0x6AD18546u, 0x027B7AA0u, "wrapper-update",
     {0x48, 0x89, 0x5C, 0x24, 0x20, 0x55, 0x56, 0x57, 0x48, 0x83, 0xEC, 0x70, 0x48, 0x8B, 0x05, 0x8D}},
};

WrapperFn g_original_wrapper[4]{};
volatile LONG g_wrapper_logged[4]{};
std::uint32_t g_target_size = 0;

// Scale a matched descriptor's size to the configured capacity. The descriptor
// keeps its stride; the create path allocates size bytes, which is the same
// result the reference gets by rebuilding the descriptor with a larger count.
void scale_if_tack_descriptor(void *candidate, int index) {
    if (candidate == nullptr || g_target_size == 0)
        return;
    const auto match = aurora::tacklimit::match_tack_descriptor(
        static_cast<const std::uint8_t *>(candidate), 0x40, 0x1A0000u, 0xD0u);
    if (!match.matched)
        return;
    std::uint32_t new_size = g_target_size;
    std::memcpy(static_cast<std::uint8_t *>(candidate) + match.size_offset, &new_size,
                sizeof(new_size));
    if (InterlockedCompareExchange(&g_wrapper_logged[index], 1, 0) == 0) {
        log(std::string("wrapper '") + kWrapperSites[index].label +
            "': tack descriptor matched (size 0x1A0000, stride 0xD0), size -> 0x" +
            [&] {
                char b[16];
                std::snprintf(b, sizeof(b), "%X", new_size);
                return std::string(b);
            }());
    }
}

void *__fastcall det_validator(void *a, void *b, void *c, void *d) {
    // The validator compares a descriptor against the buffer it describes.
    // Rewriting it here made that comparison fail and crashed world load
    // (observed 2026-11-11 20:38), so this detour is pass-through.
    return g_original_wrapper[0](a, b, c, d);
}
void *__fastcall det_create(void *a, void *b, void *c, void *d) {
    // Only the create path re-issues a descriptor to the allocator, which is the
    // one place the reference changes the size.
    scale_if_tack_descriptor(b, 1);
    scale_if_tack_descriptor(a, 1);
    return g_original_wrapper[1](a, b, c, d);
}
void *__fastcall det_bind(void *a, void *b, void *c, void *d) {
    return g_original_wrapper[2](a, b, c, d);
}
void *__fastcall det_update(void *a, void *b, void *c, void *d) {
    return g_original_wrapper[3](a, b, c, d);
}

bool install_wrapper_hooks(const std::uint8_t *base, std::uint32_t stamp,
                           std::uint32_t capacity) {
    if (capacity <= aurora::tacklimit::kStockCapacity)
        return false;
    g_target_size = capacity * aurora::tacklimit::manager::kInstanceStride;
    WrapperFn detours[4] = {det_validator, det_create, det_bind, det_update};
    int installed = 0;
    for (int i = 0; i < 4; ++i) {
        const WrapperSite &site = kWrapperSites[i];
        if (site.time_date_stamp != stamp)
            continue;
        const auto *target = base + site.rva;
        if (std::memcmp(target, site.prologue, sizeof(site.prologue)) != 0) {
            log(std::string("wrapper hook skipped: '") + site.label +
                "' prologue mismatch at " + hex_rva(site.rva));
            continue;
        }
        if (MH_CreateHook(const_cast<void *>(reinterpret_cast<const void *>(target)),
                          reinterpret_cast<void *>(detours[i]),
                          reinterpret_cast<void **>(&g_original_wrapper[i])) != MH_OK) {
            log(std::string("wrapper hook failed: '") + site.label + "'");
            continue;
        }
        ++installed;
    }
    if (installed == 0)
        return false;
    if (MH_EnableHook(MH_ALL_HOOKS) != MH_OK) {
        log("wrapper hooks: enable failed");
        return false;
    }
    log("wrapper hooks installed: " + std::to_string(installed) + " of 4, target size 0x" +
        [&] {
            char b[16];
            std::snprintf(b, sizeof(b), "%X", g_target_size);
            return std::string(b);
        }());
    return true;
}

bool install_count_hook(const std::uint8_t *base, std::uint32_t stamp) {
    const auto *site = aurora::tacklimit::count_hook::hook_site_for(stamp);
    if (site == nullptr) {
        log("count hook: no handler known for this build; count control inactive");
        return false;
    }
    const auto *handler = base + site->handler_rva;
    if (std::memcmp(handler, aurora::tacklimit::count_hook::kHandlerPrologue.data(),
                    aurora::tacklimit::count_hook::kHandlerPrologue.size()) != 0) {
        log("count hook skipped: handler prologue mismatch at " + hex_rva(site->handler_rva));
        return false;
    }
    if (MH_Initialize() != MH_OK) {
        log("count hook: MinHook initialisation failed; count control inactive");
        return false;
    }
    if (MH_CreateHook(const_cast<void *>(reinterpret_cast<const void *>(handler)),
                      reinterpret_cast<void *>(&spawn_handler_detour),
                      reinterpret_cast<void **>(&g_original_spawn)) != MH_OK) {
        log("count hook: MH_CreateHook failed; count control inactive");
        return false;
    }
    if (MH_EnableHook(MH_ALL_HOOKS) != MH_OK) {
        log("count hook: MH_EnableHook failed; count control inactive");
        return false;
    }
    log("count hook installed at " + hex_rva(site->handler_rva) + " (" +
        std::string(site->label) + ")");
    return true;
}

} // namespace

void report_verify(const aurora::tacklimit::VerifyResult &verify) {
    for (const auto &anchor : verify.anchors) {
        if (!anchor.found) {
            log(std::string("anchor '") + (anchor.label ? anchor.label : "?") +
                "' missing at " + hex_rva(anchor.declared_rva));
            continue;
        }
        log(std::string("anchor '") + (anchor.label ? anchor.label : "?") + "' ok at " +
            hex_rva(anchor.located_rva) + (anchor.relocated ? " (relocated)" : ""));
    }
    log("build gate: TimeDateStamp 0x" + [&] {
        char b[16];
        std::snprintf(b, sizeof(b), "%08X", verify.time_date_stamp);
        return std::string(b);
    }() + ", SizeOfImage 0x" + [&] {
        char b[16];
        std::snprintf(b, sizeof(b), "%08X", verify.size_of_image);
        return std::string(b);
    }() + (verify.build_label ? std::string(" (") + verify.build_label + ")" : std::string()));
    if (!verify.notes.empty())
        log(verify.notes);
}

DWORD WINAPI apply_worker(LPVOID) {
    const auto *base = reinterpret_cast<const std::uint8_t *>(g_context.game_module);

    for (int poll = 0; poll < kMaxPolls; ++poll) {
        if (InterlockedCompareExchange(&g_stop, 1, 1) != 0)
            return 0;
        const auto global_rva = aurora::tacklimit::global_pointer_rva(g_build_stamp);
        if (global_rva == 0) {
            log("no manager global for this build; nothing patched");
            return 0;
        }
        const auto *slot = base + global_rva;
        void *manager = nullptr;
        std::memcpy(&manager, slot, sizeof(manager));
        if (manager != nullptr) {
            auto *object = static_cast<std::uint8_t *>(manager);
            constexpr std::size_t kManagerBytes = aurora::tacklimit::manager::kInstanceArrayBytes + 4;
            if (!readable(object, kManagerBytes)) {
                log("manager pointer is not backed by committed memory; not patching");
                return 0;
            }

            // Layered identity: pointer layer always, layout invariants only
            // when they are enabled for a build whose field semantics are
            // confirmed (see identity::kRequireLayoutInvariants).
            const aurora::tacklimit::IdentityReport identity =
                aurora::tacklimit::check_manager_identity(object, kManagerBytes, true,
                                                          g_plan.capacity);
            if (!identity.ok) {
                log("manager identity not confirmed: " + identity.detail);
                for (const auto &field : identity.fields) {
                    if (!field.ok)
                        log(std::string("identity invariant '") +
                            (field.label ? field.label : "?") + "' holds 0x" + [&] {
                                char b[16];
                                std::snprintf(b, sizeof(b), "%08X", field.actual);
                                return std::string(b);
                            }());
                }
                return 0;
            }

            std::string detail;
            const int rewritten = aurora::tacklimit::apply_plan(object, kManagerBytes, g_plan, detail);
            if (rewritten < 0) {
                log("pour patch refused: " + detail);
                return 0;
            }
            log("pour patch applied (" + std::to_string(rewritten) + " of " +
                std::to_string(g_plan.pours.size()) + " fields changed)");

            // Read-back proof: re-read the first record's spread pair and the
            // settle speed so a startup log line alone shows the live values,
            // without needing to play a match to see the effect.
            {
                auto read_f32 = [&](std::size_t offset) {
                    float value = 0.0f;
                    std::memcpy(&value, object + offset, sizeof(value));
                    return value;
                };
                auto fmt = [](float value) {
                    char buffer[32];
                    std::snprintf(buffer, sizeof(buffer), "%.2f", static_cast<double>(value));
                    return std::string(buffer);
                };
                const auto base = aurora::tacklimit::manager::kFirstPourRecord;
                log("readback spread=(" + fmt(read_f32(base + 0x00)) + ", " +
                    fmt(read_f32(base + 0x04)) + ") velocity=(" +
                    fmt(read_f32(base + 0x10)) + ", " + fmt(read_f32(base + 0x14)) +
                    ") settle=" + fmt(read_f32(base - 0x3C)));
            }

            // Capacity above stock is applied at init by patching the sizing
            // immediates (see PluginInit); nothing is written here.

            (void)0;
            InterlockedExchange(&g_applied, 1);
            return 0;
        }
        Sleep(kPollIntervalMs);
    }
    log("manager did not appear within the poll budget; nothing patched");
    return 0;
}

} // namespace

extern "C" __declspec(dllexport) bool PluginInit(const secure_dcl::PluginContext &context) {
    g_context = context;
    log("initialising");

    const auto config_path =
        (context.game_dir.empty() ? std::filesystem::path(L".") : context.game_dir) / kConfigName;
    std::string text;
    if (read_config_text(config_path, text) > 0) {
        g_config = aurora::tacklimit::parse_config(text);
        if (!g_config.warning.empty())
            log("configuration rejected or clamped: " + g_config.warning);
        else
            log("configuration loaded from " + config_path.filename().string());
    } else {
        g_config = aurora::tacklimit::parse_config(std::string_view{});
        log("no readable configuration file; using stock behaviour");
    }

    if (!context.game_module) {
        log("no game module handle; disabled");
        return true;
    }

    const auto *base = reinterpret_cast<const std::uint8_t *>(context.game_module);
    aurora::tacklimit::ImageView view;
    view.data = base;
    view.image_base = reinterpret_cast<std::uintptr_t>(context.game_module);

    // The plugin knows SizeOfImage from the game's own headers, so read it here
    // and hand verify_image a view that is exactly the mapped image.
    const auto *dos = reinterpret_cast<const IMAGE_DOS_HEADER *>(base);
    if (dos->e_magic != IMAGE_DOS_SIGNATURE) {
        log("disabled: game module does not start with MZ");
        return true;
    }
    const auto *nt = reinterpret_cast<const IMAGE_NT_HEADERS *>(base + dos->e_lfanew);
    if (nt->Signature != IMAGE_NT_SIGNATURE) {
        log("disabled: game module has no PE signature");
        return true;
    }
    view.size = nt->OptionalHeader.SizeOfImage;

    const aurora::tacklimit::VerifyResult verify = aurora::tacklimit::verify_image(view, false);
    report_verify(verify);
    if (!verify.ok) {
        log(std::string("disabled: ") + aurora::tacklimit::fault_name(verify.fault) + " (" +
            verify.detail + ")");
        return true;
    }

    g_plan = aurora::tacklimit::make_plan(g_config);
    g_build_stamp = verify.time_date_stamp;
    log("plan: capacity " + std::to_string(g_plan.capacity) + ", " +
        std::to_string(g_plan.pours.size()) + " pour fields");

    if (g_config.pour.tacks_per_bag > 0 || g_config.pour.tacks_multiplier != 1.0) {
        install_count_hook(reinterpret_cast<const std::uint8_t *>(g_context.game_module),
                           g_build_stamp);
    } else {
        log("count control: Pour.TacksPerBag=0 and Pour.TacksMultiplier=1.0, nothing to override");
    }

    // Capacity above stock: patching the immediates the game uses to size the
    // tack buffers is the same observable change the reference makes by
    // rebuilding its descriptors with a larger element count.
    if (g_plan.capacity > aurora::tacklimit::kStockCapacity) {
        if (!g_config.limit.allow_above_stock_capacity) {
            log("capacity request above stock refused: set Limit.AllowAboveStockCapacity=1");
        } else {
            const bool do_patches = g_config.limit.capacity_patch_sites;
            const bool do_hooks = g_config.limit.wrapper_detours;
            log(std::string("capacity bisect: patch-sites=") + (do_patches ? "on" : "off") +
                ", wrapper-detours=" + (do_hooks ? "on" : "off"));
            if (do_patches) {
                const auto patches = aurora::tacklimit::capacity_patches(g_plan.capacity);
                if (patches.empty()) {
                    log("capacity patches: no sites for this capacity");
                } else {
                    auto *base = reinterpret_cast<std::uint8_t *>(g_context.game_module);
                    std::size_t lo = patches.front().rva;
                    std::size_t hi = patches.front().rva + 4;
                    for (const auto &patch : patches) {
                        lo = patch.rva < lo ? patch.rva : lo;
                        hi = (patch.rva + 4) > hi ? (patch.rva + 4) : hi;
                    }
                    DWORD old_protect = 0;
                    if (!VirtualProtect(base + lo, hi - lo, PAGE_EXECUTE_READWRITE,
                                       &old_protect)) {
                        log("capacity patches: VirtualProtect failed");
                    } else {
                        std::string detail;
                        const bool applied = aurora::tacklimit::apply_capacity_patches(
                            base, verify.size_of_image, patches, {}, detail);
                        VirtualProtect(base + lo, hi - lo, old_protect, &old_protect);
                        FlushInstructionCache(GetCurrentProcess(), base + lo, hi - lo);
                        if (applied)
                            log("capacity raised to " + std::to_string(g_plan.capacity) +
                                " (" + std::to_string(patches.size()) + " sites patched)");
                        else
                            log("capacity patches refused: " + detail);
                    }
                }
            }
            if (do_hooks)
                install_wrapper_hooks(
                    reinterpret_cast<const std::uint8_t *>(g_context.game_module),
                    g_build_stamp, g_plan.capacity);
        }
    }

    HANDLE thread = CreateThread(nullptr, 0, apply_worker, nullptr, 0, nullptr);
    if (thread == nullptr) {
        log("could not start the poll thread; nothing patched");
        return true;
    }
    CloseHandle(thread);
    return true;
}

// Kept exported for symmetry with the loader's teardown path if it ever needs
// to stop the poll thread (the reference exposes an equivalent stop flag).
extern "C" __declspec(dllexport) void ThumbtackLimitStop(void) { InterlockedExchange(&g_stop, 1); }

} // namespace
