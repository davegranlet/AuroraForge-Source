#include "tabs_model.hpp"
#include "build_table.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstring>

namespace aurora::showtabs {
namespace {

std::string_view trim(std::string_view value) {
    while (!value.empty() && (value.front() == ' ' || value.front() == '\t'))
        value.remove_prefix(1);
    while (!value.empty() && (value.back() == ' ' || value.back() == '\t' || value.back() == '\r'))
        value.remove_suffix(1);
    return value;
}

bool equals_ci(std::string_view a, std::string_view b) {
    if (a.size() != b.size())
        return false;
    for (std::size_t i = 0; i < a.size(); ++i) {
        if (std::tolower(static_cast<unsigned char>(a[i])) !=
            std::tolower(static_cast<unsigned char>(b[i])))
            return false;
    }
    return true;
}

// The reference parses ids with strtoul(.., 0) and rejects anything >= 0x1000.
bool parse_id(std::string_view text, std::uint32_t &out) {
    text = trim(text);
    if (text.empty())
        return false;
    std::uint64_t value = 0;
    std::size_t i = 0;
    int base = 10;
    if (text.size() > 2 && text[0] == '0' && (text[1] == 'x' || text[1] == 'X')) {
        base = 16;
        i = 2;
        if (i >= text.size())
            return false;
    }
    for (; i < text.size(); ++i) {
        const char c = text[i];
        int digit = -1;
        if (c >= '0' && c <= '9')
            digit = c - '0';
        else if (base == 16 && c >= 'a' && c <= 'f')
            digit = c - 'a' + 10;
        else if (base == 16 && c >= 'A' && c <= 'F')
            digit = c - 'A' + 10;
        if (digit < 0)
            return false;
        value = value * static_cast<std::uint64_t>(base) + static_cast<std::uint64_t>(digit);
        if (value > 0xFFFFFFFFull)
            return false;
    }
    out = static_cast<std::uint32_t>(value);
    return true;
}

int stock_index_for(std::string_view name) {
    for (std::size_t i = 0; i < kStockTabNames.size(); ++i) {
        if (equals_ci(name, kStockTabNames[i]))
            return static_cast<int>(i);
    }
    return -1;
}

void set_member(TabRecord &tab, std::uint32_t id) {
    if (id >= tab_record::kMaxWrestlerId)
        return;
    const std::uint32_t byte = id >> 3;
    const std::uint8_t bit = static_cast<std::uint8_t>(1u << (id & 7));
    if ((tab.members[byte] & bit) == 0) {
        tab.members[byte] |= bit;
        ++tab.member_count;
    }
}

} // namespace

bool TabRecord::contains(std::uint32_t wrestler_id) const {
    if (wrestler_id >= tab_record::kMaxWrestlerId)
        return false;
    return (members[wrestler_id >> 3] >> (wrestler_id & 7)) & 1u;
}

std::string make_label(const std::string &name) {
    std::string upper = name;
    for (char &c : upper) {
        if (c >= 'a' && c <= 'z')
            c = static_cast<char>(c - 0x20);
    }
    // "(MYSTERY " + name + ")" must fit the 0xA0 field including the terminator.
    const std::size_t room = tab_record::kLabelBytes - 1;
    std::string label = "(MYSTERY " + upper + ")";
    if (label.size() > room)
        label.resize(room);
    return label;
}

TabSet parse_tabs(std::string_view text) {
    TabSet set;
    TabRecord *current = nullptr;

    std::size_t cursor = 0;
    while (cursor <= text.size()) {
        const auto end = text.find_first_of("\r\n", cursor);
        auto line = trim(text.substr(cursor, end == std::string_view::npos ? text.size() - cursor
                                                                          : end - cursor));
        cursor = end == std::string_view::npos ? text.size() + 1 : end + 1;
        if (line.empty() || line.front() == '#' || line.front() == ';')
            continue;

        if (line.front() == '[') {
            current = nullptr;
            const auto close = line.find(']');
            const auto name = trim(line.substr(1, close == std::string_view::npos
                                                     ? std::string_view::npos
                                                     : close - 1));
            if (equals_ci(name, "Tab")) {
                if (set.tabs.size() >= tab_record::kCapacity) {
                    set.notes.push_back("more than 9 tabs - the rest are left out");
                    continue;
                }
                TabRecord record;
                record.stock_index = -1;
                set.tabs.push_back(record);
                current = &set.tabs.back();
            }
            continue;
        }

        const auto equals = line.find('=');
        if (equals == std::string_view::npos)
            continue; // the reference silently ignores stray lines
        const auto key = trim(line.substr(0, equals));
        const auto value = trim(line.substr(equals + 1));
        if (current == nullptr)
            continue; // a key before the first [Tab]

        if (equals_ci(key, "Name")) {
            current->name.assign(value.substr(0, tab_record::kNameBytes - 1));
        } else if (equals_ci(key, "Stock")) {
            const int index = stock_index_for(value);
            if (index < 0) {
                set.notes.push_back("unknown Stock=" + std::string(value) + " - it shows nobody");
                current->stock_index = static_cast<std::int32_t>(tab_record::user_tab_marker);
            } else {
                current->stock_index = index;
            }
        } else if (equals_ci(key, "Wrestlers")) {
            std::size_t start = 0;
            while (start <= value.size()) {
                const auto comma = value.find(',', start);
                const auto item = value.substr(
                    start, comma == std::string_view::npos ? std::string_view::npos : comma - start);
                std::uint32_t id = 0;
                if (parse_id(item, id))
                    set_member(*current, id);
                if (comma == std::string_view::npos)
                    break;
                start = comma + 1;
            }
        }
    }

    for (std::size_t i = 0; i < set.tabs.size(); ++i) {
        auto &tab = set.tabs[i];
        if (tab.is_user_tab() && tab.name.empty()) {
            char buffer[16];
            std::snprintf(buffer, sizeof(buffer), "TAB %d", static_cast<int>(i) + 1);
            tab.name = buffer;
        }
        tab.label = make_label(tab.name);
    }
    return set;
}

std::vector<std::uint8_t> encode_tabs(const TabSet &set) {
    std::vector<std::uint8_t> buffer(tab_record::kBufferBytes, 0);
    const std::uint32_t count =
        std::min<std::uint32_t>(static_cast<std::uint32_t>(set.tabs.size()), tab_record::kCapacity);
    for (std::uint32_t i = 0; i < count; ++i) {
        const auto &tab = set.tabs[i];
        std::uint8_t *record = buffer.data() + i * tab_record::kStride;
        std::int32_t stock = tab.stock_index;
        std::memcpy(record + tab_record::kStockIndex, &stock, sizeof(stock));
        std::memcpy(record + tab_record::kName, tab.name.data(),
                    std::min<std::size_t>(tab.name.size(), tab_record::kNameBytes - 1));
        std::memcpy(record + tab_record::kMembers, tab.members.data(), tab_record::kMemberBytes);
        std::memcpy(record + tab_record::kMemberCount, &tab.member_count,
                    sizeof(tab.member_count));
        std::memcpy(record + tab_record::kLabel, tab.label.data(),
                    std::min<std::size_t>(tab.label.size(), tab_record::kLabelBytes - 1));
    }
    std::memcpy(buffer.data() + tab_record::kCountOffset, &count, sizeof(count));
    return buffer;
}

std::uint32_t effective_tab(const TabSet &tabs, std::uint32_t requested, std::uint32_t forced) {
    std::uint32_t index = requested;
    if (forced != 0)
        index = forced - 1;
    if (index >= tabs.tabs.size())
        index = 0;
    return index;
}

bool tab_shows(const TabSet &tabs, std::uint32_t tab_index, std::uint32_t wrestler_id) {
    if (tab_index >= tabs.tabs.size())
        return true; // no tab data: the game's own filter decides
    const auto &tab = tabs.tabs[tab_index];
    if (!tab.is_user_tab())
        return true;
    return tab.contains(wrestler_id);
}

std::string_view tab_label(const TabSet &tabs, std::uint32_t tab_index) {
    if (tab_index >= tabs.tabs.size())
        return {};
    const auto &tab = tabs.tabs[tab_index];
    if (!tab.is_user_tab())
        return {};
    return tab.label;
}

} // namespace aurora::showtabs
