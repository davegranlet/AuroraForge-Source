#include "hook_site.hpp"

#include <cstdio>
#include <cstring>
#include <sstream>

namespace aurora::cakehook {
namespace {

struct Decoded {
    bool ok = false;
    std::size_t length = 0;
    bool relative_branch = false;
    bool rip_relative = false;
    std::int64_t branch_target_delta = 0;
    const char *mnemonic = "?";
};

bool is_modrm_opcode(std::uint8_t opcode, bool two_byte, std::uint8_t &immediate_size,
                     std::uint8_t &group_immediate_size) {
    immediate_size = 0;
    group_immediate_size = 0;
    if (two_byte) {
        // 0F xx ??? the subset that appears in real prologues.
        switch (opcode) {
        case 0x1E: case 0x05: case 0x0B: case 0x1F: case 0x10: case 0x11:
        case 0x28: case 0x29: case 0x44: case 0x45: case 0x4C: case 0x4D:
        case 0x54: case 0x55: case 0x56: case 0x57: case 0x58: case 0x59:
        case 0x6E: case 0x6F: case 0x7E: case 0x7F: case 0xB6: case 0xB7:
        case 0xBE: case 0xBF: case 0xC2: case 0xC6: case 0xD6: case 0xD7:
        case 0xEF:
            return true;
        default:
            return false;
        }
    }
    switch (opcode) {
    case 0x00: case 0x01: case 0x02: case 0x03: case 0x08: case 0x09: case 0x0A: case 0x0B:
    case 0x10: case 0x11: case 0x12: case 0x13: case 0x18: case 0x19: case 0x1A: case 0x1B:
    case 0x20: case 0x21: case 0x22: case 0x23: case 0x28: case 0x29: case 0x2A: case 0x2B:
    case 0x30: case 0x31: case 0x32: case 0x33: case 0x38: case 0x39: case 0x3A: case 0x3B:
    case 0x84: case 0x85: case 0x86: case 0x87: case 0x88: case 0x89: case 0x8A: case 0x8B:
    case 0x8D: case 0x8F: case 0xD0: case 0xD1: case 0xD2: case 0xD3: case 0xFE: case 0xFF:
        return true;
    case 0x69: case 0x6B: case 0x80: case 0x81: case 0x82: case 0x83:
    case 0xC0: case 0xC1: case 0xC6: case 0xC7: case 0xF6: case 0xF7:
        immediate_size = 0;   // decided from the ModRM.reg field below
        return true;
    default:
        return false;
    }
}

bool decode_modrm(const std::uint8_t *bytes, std::size_t available, std::size_t &length, bool &rip_relative,
                  std::uint8_t &reg_field) {
    if (available < 1) return false;
    const std::uint8_t modrm = bytes[0];
    length = 1;
    reg_field = static_cast<std::uint8_t>((modrm >> 3) & 7);
    const std::uint8_t mod = static_cast<std::uint8_t>(modrm >> 6);
    const std::uint8_t rm = static_cast<std::uint8_t>(modrm & 7);
    rip_relative = false;
    if (mod == 3) return true;
    if (rm == 4) {
        if (available < length + 1) return false;
        const std::uint8_t sib = bytes[length];
        ++length;
        const std::uint8_t base = static_cast<std::uint8_t>(sib & 7);
        if (mod == 0 && base == 5) {
            if (available < length + 4) return false;
            length += 4;
        }
    } else if (mod == 0 && rm == 5) {
        if (available < length + 4) return false;
        length += 4;
        rip_relative = true;
        return true;
    }
    if (mod == 1) {
        if (available < length + 1) return false;
        ++length;
    } else if (mod == 2) {
        if (available < length + 4) return false;
        length += 4;
    }
    return true;
}

Decoded decode_one(const std::uint8_t *bytes, std::size_t available) {
    std::size_t index = 0;
    bool rex_w = false;
    while (index < available) {
        const std::uint8_t prefix = bytes[index];
        if (prefix == 0x66) { ++index; continue; }
        if (prefix == 0x67 || prefix == 0xF0 || prefix == 0xF2 || prefix == 0xF3 || prefix == 0x2E ||
            prefix == 0x36 || prefix == 0x3E || prefix == 0x26 || prefix == 0x64 || prefix == 0x65) {
            ++index; continue;
        }
        if (prefix >= 0x40 && prefix <= 0x4F) { rex_w = (prefix & 8) != 0; ++index; continue; }
        break;
    }

    if (index >= available) return Decoded{};
    const std::uint8_t opcode = bytes[index++];
    Decoded result;
    result.ok = true;
    const std::size_t start_of_opcode = index;   // includes prefixes

    const auto finish = [&](std::size_t total) {
        result.length = total;
        return result;
    };

    // Two-byte opcodes.
    if (opcode == 0x0F) {
        if (index >= available) return Decoded{};
        const std::uint8_t second = bytes[index];
        if (second >= 0x80 && second <= 0x8F) {
            if (index + 5 > available) return Decoded{};
            result.relative_branch = true;
            result.mnemonic = "jcc rel32";
            std::int32_t target;
            std::memcpy(&target, bytes + index + 1, 4);
            result.branch_target_delta = static_cast<std::int64_t>(static_cast<std::int64_t>(index) + 5 + target);
            return finish(index + 5);
        }
        std::uint8_t immediate = 0;
        std::uint8_t group = 0;
        std::uint8_t reg = 0;
        if (!is_modrm_opcode(second, true, immediate, group)) return Decoded{};
        ++index;
        std::size_t modrm_length = 0;
        bool rip = false;
        if (!decode_modrm(bytes + index, available - index, modrm_length, rip, reg)) return Decoded{};
        index += modrm_length;
        result.rip_relative = rip;
        result.mnemonic = second == 0x1E ? "endbr64" : "0f-op";
        return finish(index);
    }

    switch (opcode) {
    case 0x90: result.mnemonic = "nop"; return finish(index);
    case 0xCC: result.mnemonic = "int3"; return finish(index);
    case 0xC3: result.mnemonic = "ret"; return finish(index + 0);
    case 0xC2: if (index + 2 > available) return Decoded{}; result.mnemonic = "ret imm16"; return finish(index + 2);
    case 0x55: result.mnemonic = "push rbp"; return finish(index);
    case 0x5D: result.mnemonic = "pop rbp"; return finish(index);
    case 0x53: case 0x54: case 0x56: case 0x57: case 0x50: case 0x51: case 0x52:
        result.mnemonic = "push reg"; return finish(index);
    case 0x58: case 0x59: case 0x5A: case 0x5B: case 0x5C: case 0x5E: case 0x5F:
        result.mnemonic = "pop reg"; return finish(index);
    case 0x6A: if (index + 1 > available) return Decoded{}; result.mnemonic = "push imm8"; return finish(index + 1);
    case 0x68: if (index + 4 > available) return Decoded{}; result.mnemonic = "push imm32"; return finish(index + 4);
    case 0xE8: case 0xE9: {
        if (index + 4 > available) return Decoded{};
        std::int32_t target;
        std::memcpy(&target, bytes + index, 4);
        result.relative_branch = true;
        result.mnemonic = opcode == 0xE8 ? "call rel32" : "jmp rel32";
        result.branch_target_delta = static_cast<std::int64_t>(index) + 4 + target;
        return finish(index + 4);
    }
    case 0xEB: {
        if (index + 1 > available) return Decoded{};
        const std::int8_t target = static_cast<std::int8_t>(bytes[index]);
        result.relative_branch = true;
        result.mnemonic = "jmp rel8";
        result.branch_target_delta = static_cast<std::int64_t>(index) + 1 + target;
        return finish(index + 1);
    }
    case 0xA8: if (index + 1 > available) return Decoded{}; result.mnemonic = "test al,imm8"; return finish(index + 1);
    case 0xA9: if (index + 4 > available) return Decoded{}; result.mnemonic = "test eax,imm32"; return finish(index + 4);
    case 0xB8: case 0xB9: case 0xBA: case 0xBB: case 0xBC: case 0xBD: case 0xBE: case 0xBF: {
        const std::size_t immediate = rex_w ? 8 : 4;
        if (index + immediate > available) return Decoded{};
        result.mnemonic = "mov reg,imm";
        return finish(index + immediate);
    }
    default: break;
    }

    if (opcode >= 0x70 && opcode <= 0x7F) {
        if (index + 1 > available) return Decoded{};
        const std::int8_t target = static_cast<std::int8_t>(bytes[index]);
        result.relative_branch = true;
        result.mnemonic = "jcc rel8";
        result.branch_target_delta = static_cast<std::int64_t>(index) + 1 + target;
        return finish(index + 1);
    }
    if (opcode >= 0xE0 && opcode <= 0xE3) {
        if (index + 1 > available) return Decoded{};
        const std::int8_t target = static_cast<std::int8_t>(bytes[index]);
        result.relative_branch = true;
        result.mnemonic = "loop rel8";
        result.branch_target_delta = static_cast<std::int64_t>(index) + 1 + target;
        return finish(index + 1);
    }
    if (opcode >= 0xB0 && opcode <= 0xB7) {
        if (index + 1 > available) return Decoded{};
        result.mnemonic = "mov r8,imm8";
        return finish(index + 1);
    }
    if (opcode >= 0x50 && opcode <= 0x5F) {
        result.mnemonic = "push/pop reg";
        return finish(index);
    }

    std::uint8_t immediate = 0;
    std::uint8_t group = 0;
    std::uint8_t reg = 0;
    if (!is_modrm_opcode(opcode, false, immediate, group)) {
        if (start_of_opcode == 0) return Decoded{};
        return Decoded{};
    }
    std::size_t modrm_length = 0;
    bool rip = false;
    if (!decode_modrm(bytes + index, available - index, modrm_length, rip, reg)) return Decoded{};
    index += modrm_length;
    result.rip_relative = rip;

    std::size_t trailing = 0;
    switch (opcode) {
    case 0x69: trailing = 4; break;
    case 0x6B: case 0x80: case 0x82: case 0x83: case 0xC0: case 0xC1: case 0xC6: trailing = 1; break;
    case 0x81: case 0xC7: trailing = 4; break;
    case 0xF6: trailing = reg <= 1 ? 1 : 0; break;
    case 0xF7: trailing = reg <= 1 ? 4 : 0; break;
    default: trailing = 0; break;
    }
    if (index + trailing > available) return Decoded{};
    result.mnemonic = opcode == 0x8D ? "lea" : (opcode == 0xFF ? "group5" : "modrm");
    return finish(index + trailing);
}

} // namespace

const char *describe(Hazard hazard) {
    switch (hazard) {
    case Hazard::None: return "site is safe for the requested overwrite";
    case Hazard::SiteOutOfImage: return "site lies outside the supplied image";
    case Hazard::NotExecutable: return "site is not inside an executable section";
    case Hazard::WindowOutOfRange: return "the overwrite window leaves the image or section";
    case Hazard::CrossesFunctionEnd: return "the overwrite window crosses a function boundary";
    case Hazard::TruncatedInstruction: return "an instruction inside the window is truncated";
    case Hazard::UnknownInstruction: return "an opcode inside the window is outside the supported subset";
    case Hazard::RelativeBranchInsideWindow: return "a relative branch targets the overwritten bytes";
    case Hazard::RipRelativeOperand: return "the window contains a RIP-relative operand (needs a fixup)";
    }
    return "unknown";
}

HookSiteReport pre_screen(const std::uint8_t *image, std::size_t image_size, std::uint64_t image_base,
                          std::uint64_t site, std::size_t steal_length,
                          const std::vector<SectionRange> &sections,
                          const std::vector<FunctionRange> &functions) {
    HookSiteReport report;
    report.site = site;
    report.stolen = steal_length;

    if (image == nullptr || steal_length == 0 || site < image_base) {
        report.hazard = Hazard::SiteOutOfImage;
        return report;
    }
    const std::uint64_t offset = site - image_base;
    if (offset >= image_size) {
        report.hazard = Hazard::SiteOutOfImage;
        return report;
    }
    if (steal_length > image_size - offset) {
        report.hazard = Hazard::WindowOutOfRange;
        return report;
    }

    bool in_executable = sections.empty();
    for (const SectionRange &section : sections) {
        if (site >= section.va && site < section.va + section.virtual_size) {
            in_executable = section.executable;
            break;
        }
    }
    if (!in_executable) {
        report.hazard = Hazard::NotExecutable;
        return report;
    }

    for (const FunctionRange &function : functions) {
        if (site >= function.begin && site < function.end && site + steal_length > function.end) {
            report.hazard = Hazard::CrossesFunctionEnd;
            return report;
        }
    }

    std::size_t consumed = 0;
    while (consumed < steal_length) {
        const Decoded decoded = decode_one(image + offset + consumed, steal_length - consumed);
        if (!decoded.ok) {
            // Distinguish "ran out of bytes" from "opcode not in the subset".
            report.hazard = (steal_length - consumed) < 15 ? Hazard::UnknownInstruction
                                                           : Hazard::TruncatedInstruction;
            return report;
        }
        StolenInstruction instruction;
        instruction.offset = consumed;
        instruction.length = decoded.length;
        instruction.relative_branch = decoded.relative_branch;
        instruction.rip_relative = decoded.rip_relative;
        instruction.mnemonic = decoded.mnemonic;
        if (decoded.relative_branch) {
            const std::int64_t target = decoded.branch_target_delta;
            if (target >= 0 && static_cast<std::size_t>(target) < steal_length) {
                report.hazard = Hazard::RelativeBranchInsideWindow;
                report.instructions.push_back(instruction);
                return report;
            }
        }
        report.instructions.push_back(instruction);
        if (decoded.length == 0) {
            report.hazard = Hazard::UnknownInstruction;
            return report;
        }
        consumed += decoded.length;
    }

    for (const StolenInstruction &instruction : report.instructions) {
        if (instruction.rip_relative) {
            report.hazard = Hazard::RipRelativeOperand;
            return report;
        }
    }
    report.hazard = Hazard::None;
    return report;
}

std::string hook_site_text(const HookSiteReport &report) {
    std::ostringstream out;
    char buffer[128];
    std::snprintf(buffer, sizeof(buffer), "site 0x%llx, %zu byte(s): ",
                  static_cast<unsigned long long>(report.site), report.stolen);
    out << buffer << (report.safe() ? "OK" : "REFUSED") << " - " << describe(report.hazard) << "\n";
    for (const StolenInstruction &instruction : report.instructions) {
        std::snprintf(buffer, sizeof(buffer), "  +0x%02zx  %-2zu  %s%s\n", instruction.offset,
                      instruction.length, instruction.mnemonic.c_str(),
                      instruction.relative_branch ? " (rel)" : (instruction.rip_relative ? " (rip)" : ""));
        out << buffer;
    }
    return out.str();
}

std::string hook_site_json(const HookSiteReport &report) {
    std::ostringstream out;
    out << "{\"site\": " << report.site << ", \"stolen\": " << report.stolen
        << ", \"safe\": " << (report.safe() ? "true" : "false") << ", \"hazard\": \"" << describe(report.hazard)
        << "\", \"instructions\": [";
    for (std::size_t index = 0; index < report.instructions.size(); ++index) {
        if (index != 0) out << ", ";
        out << "{\"offset\": " << report.instructions[index].offset << ", \"length\": "
            << report.instructions[index].length << ", \"relativeBranch\": "
            << (report.instructions[index].relative_branch ? "true" : "false") << ", \"ripRelative\": "
            << (report.instructions[index].rip_relative ? "true" : "false") << "}";
    }
    out << "]}";
    return out.str();
}

} // namespace aurora::cakehook
