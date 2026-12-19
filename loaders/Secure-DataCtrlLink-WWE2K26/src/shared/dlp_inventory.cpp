#include "dlp_inventory.hpp"

#include <windows.h>
#include <bcrypt.h>

#include <algorithm>
#include <array>
#include <cctype>
#include <cstdio>
#include <fstream>
#include <ios>
#include <iterator>
#include <sstream>
#include <utility>

namespace secure_dcl {
namespace {

constexpr std::size_t kMaxImageBytes = 512u * 1024u * 1024u;
constexpr std::uint32_t kMaxExports = 512;
constexpr std::uint32_t kMaxExportName = 256;

struct Section {
    std::uint32_t virtual_address = 0;
    std::uint32_t virtual_size = 0;
    std::uint32_t raw_pointer = 0;
    std::uint32_t raw_size = 0;
};

bool read_u16(const std::vector<std::uint8_t> &image, std::size_t offset, std::uint16_t &value) {
    if (offset + 2 > image.size()) return false;
    value = static_cast<std::uint16_t>(image[offset] | (image[offset + 1] << 8));
    return true;
}

bool read_u32(const std::vector<std::uint8_t> &image, std::size_t offset, std::uint32_t &value) {
    if (offset + 4 > image.size()) return false;
    value = static_cast<std::uint32_t>(image[offset]) |
            (static_cast<std::uint32_t>(image[offset + 1]) << 8) |
            (static_cast<std::uint32_t>(image[offset + 2]) << 16) |
            (static_cast<std::uint32_t>(image[offset + 3]) << 24);
    return true;
}

std::uint32_t rva_to_offset(std::uint32_t rva, std::uint32_t size_of_headers,
                            const std::vector<Section> &sections) {
    if (rva < size_of_headers) return rva;
    for (const Section &section : sections) {
        const std::uint32_t span = std::max(section.virtual_size, section.raw_size);
        if (rva >= section.virtual_address && rva - section.virtual_address < span) {
            return section.raw_pointer + (rva - section.virtual_address);
        }
    }
    return 0;
}

std::string read_ascii(const std::vector<std::uint8_t> &image, std::size_t offset) {
    std::string name;
    while (offset < image.size() && name.size() < kMaxExportName) {
        const char character = static_cast<char>(image[offset]);
        if (character == '\0') break;
        if (character < 0x20 || character > 0x7e) break;
        name.push_back(character);
        ++offset;
    }
    return name;
}

std::string machine_name(std::uint16_t machine) {
    switch (machine) {
    case 0x8664: return "x86-64";
    case 0x14c: return "x86";
    case 0xaa64: return "arm64";
    default: return "unknown";
    }
}

std::string subsystem_name(std::uint16_t subsystem) {
    switch (subsystem) {
    case 2: return "gui";
    case 3: return "console";
    case 1: return "native";
    default: return "unknown";
    }
}

std::string sha256_hex(const std::vector<std::uint8_t> &data) {
    BCRYPT_ALG_HANDLE algorithm = nullptr;
    if (BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) != 0) return {};
    BCRYPT_HASH_HANDLE hash = nullptr;
    std::array<std::uint8_t, 32> digest{};
    bool ok = BCryptCreateHash(algorithm, &hash, nullptr, 0, nullptr, 0, 0) == 0;
    if (ok && !data.empty()) {
        ok = BCryptHashData(hash, const_cast<PUCHAR>(data.data()), static_cast<ULONG>(data.size()), 0) == 0;
    }
    if (ok) ok = BCryptFinishHash(hash, digest.data(), static_cast<ULONG>(digest.size()), 0) == 0;
    if (hash) BCryptDestroyHash(hash);
    BCryptCloseAlgorithmProvider(algorithm, 0);
    if (!ok) return {};
    std::string text;
    text.reserve(digest.size() * 2);
    static const char digits[] = "0123456789abcdef";
    for (const std::uint8_t byte : digest) {
        text.push_back(digits[byte >> 4]);
        text.push_back(digits[byte & 0x0f]);
    }
    return text;
}

bool read_file(const std::filesystem::path &path, std::vector<std::uint8_t> &image) {
    std::error_code error;
    const auto size = std::filesystem::file_size(path, error);
    if (error || size > kMaxImageBytes) return false;
    std::ifstream stream(path, std::ios::binary);
    if (!stream) return false;
    image.assign(static_cast<std::size_t>(size), 0);
    if (size != 0) stream.read(reinterpret_cast<char *>(image.data()), static_cast<std::streamsize>(size));
    return stream.good() || stream.eof();
}

std::string escape_json(const std::string &value) {
    std::string text;
    text.reserve(value.size() + 8);
    for (const char character : value) {
        switch (character) {
        case '"': text += "\\\""; break;
        case '\\': text += "\\\\"; break;
        case '\n': text += "\\n"; break;
        case '\r': text += "\\r"; break;
        case '\t': text += "\\t"; break;
        default:
            if (static_cast<unsigned char>(character) < 0x20) {
                char buffer[8]{};
                std::snprintf(buffer, sizeof(buffer), "\\u%04x", static_cast<unsigned char>(character));
                text += buffer;
            } else {
                text += character;
            }
        }
    }
    return text;
}

std::string lowercase(std::string value) {
    std::transform(value.begin(), value.end(), value.begin(), [](unsigned char character) {
        return static_cast<char>(std::tolower(character));
    });
    return value;
}

} // namespace

DlpInventoryEntry inspect_plugin_image(const std::string &filename,
                                       const std::vector<std::uint8_t> &image) {
    DlpInventoryEntry entry;
    entry.filename = filename;
    entry.size = image.size();
    entry.sha256 = sha256_hex(image);

    if (image.size() < 0x40 || image[0] != 'M' || image[1] != 'Z') {
        entry.error = "not a PE image";
        return entry;
    }
    std::uint32_t pe_offset = 0;
    if (!read_u32(image, 0x3c, pe_offset) || pe_offset + 24 > image.size()) {
        entry.error = "PE header offset is out of range";
        return entry;
    }
    if (image[pe_offset] != 'P' || image[pe_offset + 1] != 'E' ||
        image[pe_offset + 2] != 0 || image[pe_offset + 3] != 0) {
        entry.error = "PE signature missing";
        return entry;
    }

    std::uint16_t machine = 0;
    std::uint16_t section_count = 0;
    std::uint16_t optional_size = 0;
    read_u16(image, pe_offset + 4, machine);
    read_u16(image, pe_offset + 6, section_count);
    read_u16(image, pe_offset + 20, optional_size);
    entry.machine = machine_name(machine);

    const std::size_t optional = pe_offset + 24;
    if (optional + optional_size > image.size() || optional_size < 96) {
        entry.error = "optional header is truncated";
        return entry;
    }
    std::uint16_t magic = 0;
    read_u16(image, optional, magic);
    const bool pe32_plus = magic == 0x20b;
    const std::size_t directory_offset = optional + (pe32_plus ? 112 : 96);
    const std::size_t directory_count_offset = optional + (pe32_plus ? 108 : 92);

    std::uint32_t size_of_headers = 0;
    std::uint32_t directory_count = 0;
    std::uint16_t subsystem = 0;
    read_u32(image, optional + 60, size_of_headers);
    read_u32(image, directory_count_offset, directory_count);
    read_u16(image, optional + 68, subsystem);
    entry.subsystem = subsystem_name(subsystem);

    std::vector<Section> sections;
    const std::size_t section_table = optional + optional_size;
    for (std::uint16_t index = 0; index < section_count && index < 96; ++index) {
        const std::size_t base = section_table + static_cast<std::size_t>(index) * 40;
        if (base + 40 > image.size()) break;
        Section section;
        read_u32(image, base + 8, section.virtual_size);
        read_u32(image, base + 12, section.virtual_address);
        read_u32(image, base + 16, section.raw_size);
        read_u32(image, base + 20, section.raw_pointer);
        sections.push_back(section);
    }

    const auto directory_rva = [&](std::uint32_t index, std::uint32_t &rva, std::uint32_t &bytes) {
        rva = 0;
        bytes = 0;
        if (index >= directory_count) return;
        const std::size_t base = directory_offset + static_cast<std::size_t>(index) * 8;
        if (base + 8 > image.size()) return;
        read_u32(image, base, rva);
        read_u32(image, base + 4, bytes);
    };

    std::uint32_t resource_rva = 0;
    std::uint32_t resource_size = 0;
    directory_rva(2, resource_rva, resource_size);
    if (resource_rva != 0) entry.resource_bytes = resource_size;

    std::uint32_t com_rva = 0;
    std::uint32_t com_size = 0;
    directory_rva(14, com_rva, com_size);
    entry.managed = com_rva != 0 || com_size != 0;

    std::uint32_t export_rva = 0;
    std::uint32_t export_size = 0;
    directory_rva(0, export_rva, export_size);
    if (export_rva == 0 || export_size < 40) return entry;

    const std::uint32_t export_offset = rva_to_offset(export_rva, size_of_headers, sections);
    if (export_offset == 0 || export_offset + 40 > image.size()) {
        entry.error = "export directory is out of range";
        return entry;
    }
    std::uint32_t base_ordinal = 0;
    std::uint32_t function_count = 0;
    std::uint32_t name_count = 0;
    std::uint32_t names_rva = 0;
    std::uint32_t ordinals_rva = 0;
    read_u32(image, export_offset + 16, base_ordinal);
    read_u32(image, export_offset + 20, function_count);
    read_u32(image, export_offset + 24, name_count);
    read_u32(image, export_offset + 32, names_rva);
    read_u32(image, export_offset + 36, ordinals_rva);

    const std::uint32_t limit = std::min({name_count, function_count, kMaxExports});
    const std::uint32_t names_offset = rva_to_offset(names_rva, size_of_headers, sections);
    const std::uint32_t ordinals_offset = rva_to_offset(ordinals_rva, size_of_headers, sections);
    for (std::uint32_t index = 0; index < limit; ++index) {
        std::uint32_t name_rva = 0;
        std::uint16_t ordinal_index = 0;
        if (!read_u32(image, names_offset + static_cast<std::size_t>(index) * 4, name_rva)) break;
        if (!read_u16(image, ordinals_offset + static_cast<std::size_t>(index) * 2, ordinal_index)) break;
        const std::uint32_t name_offset = rva_to_offset(name_rva, size_of_headers, sections);
        if (name_offset == 0) continue;
        std::string name = read_ascii(image, name_offset);
        if (name.empty()) continue;
        entry.exports.push_back(DlpExport{base_ordinal + ordinal_index, std::move(name)});
    }
    std::sort(entry.exports.begin(), entry.exports.end(),
              [](const DlpExport &left, const DlpExport &right) { return left.ordinal < right.ordinal; });
    return entry;
}

DlpInventory scan_plugin_directory(const std::filesystem::path &plugins_directory) {
    DlpInventory inventory;
    std::error_code error;
    std::filesystem::directory_iterator iterator(plugins_directory, error);
    if (error) return inventory;

    std::vector<std::filesystem::path> candidates;
    for (const auto &entry : iterator) {
        if (!entry.is_regular_file(error) || error) {
            error.clear();
            continue;
        }
        const std::string extension = lowercase(entry.path().extension().string());
        if (extension == ".dlp" || extension == ".plgn") candidates.push_back(entry.path());
    }
    std::sort(candidates.begin(), candidates.end());

    for (const auto &path : candidates) {
        std::vector<std::uint8_t> image;
        if (!read_file(path, image)) {
            DlpInventoryEntry entry;
            entry.filename = path.filename().string();
            entry.error = "could not read the file";
            inventory.entries.push_back(std::move(entry));
            continue;
        }
        DlpInventoryEntry entry = inspect_plugin_image(path.filename().string(), image);
        if (entry.error == "not a PE image") {
            ++inventory.ignored;
            continue;
        }
        inventory.entries.push_back(std::move(entry));
    }
    return inventory;
}

std::string dlp_inventory_json(const DlpInventory &inventory) {
    std::ostringstream json;
    json << "{\n";
    json << "  \"schema\": \"aurora-forge/dlp-inventory/v1\",\n";
    json << "  \"loaded\": false,\n";
    json << "  \"note\": \"Read-only inventory. These CakeHook plug-ins are not loaded by AuroraForge.\",\n";
    json << "  \"ignoredNonPeFiles\": " << inventory.ignored << ",\n";
    json << "  \"plugins\": [";
    for (std::size_t index = 0; index < inventory.entries.size(); ++index) {
        const DlpInventoryEntry &entry = inventory.entries[index];
        json << (index == 0 ? "\n" : ",\n");
        json << "    {\n";
        json << "      \"file\": \"" << escape_json(entry.filename) << "\",\n";
        json << "      \"size\": " << entry.size << ",\n";
        json << "      \"sha256\": \"" << escape_json(entry.sha256) << "\",\n";
        json << "      \"machine\": \"" << escape_json(entry.machine) << "\",\n";
        json << "      \"subsystem\": \"" << escape_json(entry.subsystem) << "\",\n";
        json << "      \"managed\": " << (entry.managed ? "true" : "false") << ",\n";
        json << "      \"resourceBytes\": " << entry.resource_bytes << ",\n";
        json << "      \"error\": \"" << escape_json(entry.error) << "\",\n";
        json << "      \"exports\": [";
        for (std::size_t export_index = 0; export_index < entry.exports.size(); ++export_index) {
            if (export_index != 0) json << ", ";
            json << "{\"ordinal\": " << entry.exports[export_index].ordinal << ", \"name\": \""
                 << escape_json(entry.exports[export_index].name) << "\"}";
        }
        json << "]\n";
        json << "    }";
    }
    json << (inventory.entries.empty() ? "]\n" : "\n  ]\n");
    json << "}\n";
    return json.str();
}

std::wstring dlp_inventory_summary(const DlpInventory &inventory) {
    if (inventory.entries.empty()) return L"No CakeHook plug-ins found.";
    std::size_t parsed = 0;
    for (const DlpInventoryEntry &entry : inventory.entries) {
        if (entry.error.empty()) ++parsed;
    }
    std::wstring summary = std::to_wstring(inventory.entries.size()) +
                           (inventory.entries.size() == 1 ? L" CakeHook plug-in" : L" CakeHook plug-ins") +
                           L" detected (not loaded)";
    if (parsed != inventory.entries.size()) {
        summary += L"; " + std::to_wstring(inventory.entries.size() - parsed) + L" unreadable";
    }
    return summary;
}

} // namespace secure_dcl
