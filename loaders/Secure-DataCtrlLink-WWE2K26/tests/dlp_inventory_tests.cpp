#include "dlp_inventory.hpp"

#include <windows.h>

#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

namespace {

void require(bool condition, const char *message) {
    if (!condition) throw std::runtime_error(message);
}

void put_u16(std::vector<std::uint8_t> &image, std::size_t offset, std::uint16_t value) {
    image[offset] = static_cast<std::uint8_t>(value & 0xff);
    image[offset + 1] = static_cast<std::uint8_t>(value >> 8);
}

void put_u32(std::vector<std::uint8_t> &image, std::size_t offset, std::uint32_t value) {
    for (int index = 0; index < 4; ++index) {
        image[offset + index] = static_cast<std::uint8_t>((value >> (index * 8)) & 0xff);
    }
}

void put_text(std::vector<std::uint8_t> &image, std::size_t offset, const char *text) {
    std::memcpy(image.data() + offset, text, std::strlen(text) + 1);
}

// Minimal x86-64 PE32+ image with one exported pair and a small resource
// directory. Layout mirrors a real plug-in: DOS header, PE header, one section,
// export directory, names table, ordinals table.
std::vector<std::uint8_t> sample_image() {
    std::vector<std::uint8_t> image(0x800, 0);
    image[0] = 'M';
    image[1] = 'Z';
    put_u32(image, 0x3c, 0x80);

    image[0x80] = 'P';
    image[0x81] = 'E';
    put_u16(image, 0x84, 0x8664);  // machine
    put_u16(image, 0x86, 1);       // sections
    put_u16(image, 0x94, 0xf0);    // optional header size
    put_u16(image, 0x96, 0x2022);  // characteristics

    const std::size_t optional = 0x98;
    put_u16(image, optional, 0x20b);      // PE32+
    put_u32(image, optional + 60, 0x200); // SizeOfHeaders
    put_u16(image, optional + 68, 3);     // console subsystem
    put_u32(image, optional + 108, 16);   // NumberOfRvaAndSizes
    const std::size_t directory = optional + 112;
    put_u32(image, directory + 0, 0x1000);  // export RVA
    put_u32(image, directory + 4, 0x100);   // export size
    put_u32(image, directory + 16, 0x1400); // resource RVA
    put_u32(image, directory + 20, 0x40);   // resource size

    const std::size_t section = optional + 0xf0;
    std::memcpy(image.data() + section, ".rdata", 6);
    put_u32(image, section + 8, 0x2000);  // VirtualSize
    put_u32(image, section + 12, 0x1000); // VirtualAddress
    put_u32(image, section + 16, 0x800);  // SizeOfRawData
    put_u32(image, section + 20, 0x200);  // PointerToRawData

    const std::size_t export_directory = 0x200;
    put_u32(image, export_directory + 16, 1);      // Base ordinal
    put_u32(image, export_directory + 20, 2);      // NumberOfFunctions
    put_u32(image, export_directory + 24, 2);      // NumberOfNames
    put_u32(image, export_directory + 28, 0x1140); // AddressOfFunctions
    put_u32(image, export_directory + 32, 0x1150); // AddressOfNames
    put_u32(image, export_directory + 36, 0x1160); // AddressOfNameOrdinals

    put_u32(image, 0x340, 0x1200);
    put_u32(image, 0x344, 0x1210);
    put_u32(image, 0x350, 0x1180);
    put_u32(image, 0x354, 0x1190);
    put_u16(image, 0x360, 0);
    put_u16(image, 0x362, 1);
    put_text(image, 0x380, "GetGlobal_CKGui");
    put_text(image, 0x390, "GetModMenuApi");
    return image;
}

std::filesystem::path scratch_directory() {
    wchar_t buffer[MAX_PATH]{};
    GetTempPathW(MAX_PATH, buffer);
    const std::filesystem::path directory =
        std::filesystem::path(buffer) / L"aurora-dlp-inventory-test";
    std::error_code error;
    std::filesystem::remove_all(directory, error);
    std::filesystem::create_directories(directory, error);
    return directory;
}

void write_file(const std::filesystem::path &path, const std::vector<std::uint8_t> &bytes) {
    std::ofstream stream(path, std::ios::binary);
    if (!bytes.empty()) stream.write(reinterpret_cast<const char *>(bytes.data()),
                                     static_cast<std::streamsize>(bytes.size()));
    if (!stream) throw std::runtime_error("could not write the scratch fixture");
}

} // namespace

int main(int argc, char **argv) try {
    using namespace secure_dcl;

    if (argc > 1) {
        // Diagnostic mode: inventory a real directory and print the report.
        const DlpInventory scanned_external = scan_plugin_directory(argv[1]);
        std::cout << dlp_inventory_json(scanned_external);
        return 0;
    }

    const std::vector<std::uint8_t> image = sample_image();
    DlpInventoryEntry entry = inspect_plugin_image("mod_menu.dlp", image);
    require(entry.error.empty(), "a well-formed image must parse");
    require(entry.machine == "x86-64", "machine must be reported as x86-64");
    require(entry.subsystem == "console", "subsystem must be reported");
    require(!entry.managed, "native plug-in must not be marked managed");
    require(entry.resource_bytes == 0x40, "resource directory size must be reported");
    require(entry.size == image.size(), "image size must be recorded");
    require(entry.sha256.size() == 64, "sha256 must be 64 hex characters");
    require(entry.exports.size() == 2, "both exports must be decoded");
    require(entry.exports[0].ordinal == 1 && entry.exports[0].name == "GetGlobal_CKGui",
            "first export is wrong");
    require(entry.exports[1].ordinal == 2 && entry.exports[1].name == "GetModMenuApi",
            "second export is wrong");

    DlpInventoryEntry empty = inspect_plugin_image("empty.dlp", {});
    require(!empty.error.empty(), "an empty file must report an error");
    require(empty.machine.empty(), "an empty file has no machine");

    std::vector<std::uint8_t> bad_offset(0x40, 0);
    bad_offset[0] = 'M';
    bad_offset[1] = 'Z';
    put_u32(bad_offset, 0x3c, 0x400);
    require(inspect_plugin_image("bad.dlp", bad_offset).error == "PE header offset is out of range",
            "out-of-range PE offset must be named");

    std::vector<std::uint8_t> bad_signature(0x100, 0);
    bad_signature[0] = 'M';
    bad_signature[1] = 'Z';
    put_u32(bad_signature, 0x3c, 0x40);
    require(inspect_plugin_image("sig.dlp", bad_signature).error == "PE signature missing",
            "missing PE signature must be named");

    DlpInventory inventory;
    inventory.entries.push_back(entry);
    inventory.ignored = 1;
    const std::string json = dlp_inventory_json(inventory);
    require(json.find("\"schema\": \"aurora-forge/dlp-inventory/v1\"") != std::string::npos,
            "json schema line is missing");
    require(json.find("\"GetGlobal_CKGui\"") != std::string::npos, "json export is missing");
    require(json.find("\"loaded\": false") != std::string::npos, "json must state nothing was loaded");

    DlpInventoryEntry quoting = entry;
    quoting.filename = "a\"b.dlp";
    DlpInventory quoted;
    quoted.entries.push_back(quoting);
    require(dlp_inventory_json(quoted).find("a\\\"b.dlp") != std::string::npos,
            "json must escape quotes");

    require(dlp_inventory_summary(DlpInventory{}) == L"No CakeHook plug-ins found.",
            "empty summary is wrong");
    require(dlp_inventory_summary(inventory) == L"1 CakeHook plug-in detected (not loaded)",
            "singular summary is wrong");
    DlpInventory two = inventory;
    two.entries.push_back(entry);
    require(dlp_inventory_summary(two) == L"2 CakeHook plug-ins detected (not loaded)",
            "plural summary is wrong");
    DlpInventory broken = two;
    broken.entries[1].error = "not a PE image";
    require(dlp_inventory_summary(broken) == L"2 CakeHook plug-ins detected (not loaded); 1 unreadable",
            "unreadable summary is wrong");

    const std::filesystem::path scratch = scratch_directory();
    write_file(scratch / "mod_menu.dlp", image);
    write_file(scratch / "legacy.plgn", image);
    write_file(scratch / "notes.txt", {'h', 'i'});
    write_file(scratch / "garbage.dlp", {'n', 'o', 't', 'p', 'e'});
    const DlpInventory scanned = scan_plugin_directory(scratch);
    require(scanned.entries.size() == 2, "both plug-in files must be inventoried");
    require(scanned.ignored == 1, "non-PE plug-in files must be counted, not listed");
    require(scanned.entries[0].filename == "legacy.plgn" || scanned.entries[1].filename == "legacy.plgn",
            "the .plgn file must be inventoried");
    std::error_code cleanup;
    std::filesystem::remove_all(scratch, cleanup);

    std::cout << "PASS: CakeHook plug-in inventory parses PE images, exports and the directory scan\n";
    return 0;
} catch (const std::exception &error) {
    std::cerr << "FAIL: " << error.what() << '\n';
    return 1;
}
