#pragma once

#include <cstdint>
#include <filesystem>
#include <string>
#include <vector>

namespace secure_dcl {

// A decoded export name from a plug-in image.
struct DlpExport {
    std::uint32_t ordinal = 0;
    std::string name;
};

// Read-only facts about one CakeHook-style plug-in (`.dlp` / `.plgn`).
//
// These files are ordinary PE images. AuroraForge inventories them so the mod
// manager can report what is present without ever loading third-party code.
struct DlpInventoryEntry {
    std::string filename;
    std::uint64_t size = 0;
    std::string sha256;
    std::string machine;              // "x86-64", "x86", "arm64", "unknown"
    std::string subsystem;            // "gui", "console", "native", "unknown"
    bool managed = false;             // has a CLR directory
    std::uint32_t resource_bytes = 0; // raw size of the resource directory
    std::vector<DlpExport> exports;
    std::string error;                // empty when the image parsed cleanly
};

struct DlpInventory {
    std::vector<DlpInventoryEntry> entries;
    std::size_t ignored = 0;          // plug-in-extension files that are not PE images
};

// Parse a PE image held in memory. Never throws; a problem is reported through
// DlpInventoryEntry::error and whatever facts were recoverable are kept.
DlpInventoryEntry inspect_plugin_image(const std::string &filename,
                                       const std::vector<std::uint8_t> &image);

// Enumerate `*.dlp` and `*.plgn` in a directory and inspect each file. The scan
// is read-only: nothing is loaded, mapped or modified.
DlpInventory scan_plugin_directory(const std::filesystem::path &plugins_directory);

// Deterministic UTF-8 JSON report (no BOM).
std::string dlp_inventory_json(const DlpInventory &inventory);

// One-line human summary for the mod manager, e.g.
// "2 CakeHook plug-ins detected (not loaded)".
std::wstring dlp_inventory_summary(const DlpInventory &inventory);

} // namespace secure_dcl
