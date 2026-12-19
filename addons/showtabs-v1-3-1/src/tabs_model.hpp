#pragma once
// Aurora Forge — Show Tabs: the tab model.
//
// Parses the tab description file and encodes the in-memory tab list in the
// layout the game side expects. The format and the record layout were reversed
// from the reference binary (SPEC.md §5, §6); this is a reimplementation of the
// documented behaviour, not a transcription of its code.

#include <array>
#include <cstdint>
#include <string>
#include <string_view>
#include <vector>

namespace aurora::showtabs {

struct TabRecord {
    // <0 means a user tab; 0..10 selects one of kStockTabNames.
    std::int32_t stock_index{-1};
    std::string name;
    std::array<std::uint8_t, 0x200> members{};
    std::uint32_t member_count{0};
    std::string label; // "(MYSTERY <NAME>)"

    bool is_user_tab() const { return stock_index < 0; }
    bool contains(std::uint32_t wrestler_id) const;
};

struct TabSet {
    std::vector<TabRecord> tabs;
    std::vector<std::string> notes; // human-readable parse notes

    bool empty() const { return tabs.empty(); }
};

// Parses the tab description file.
//
// Line oriented. Leading spaces/tabs are ignored; trailing whitespace is
// stripped. '#' and ';' start a comment. "[Tab]" (case-insensitive) starts a
// record. Keys are case-insensitive:
//   Name      the tab's on-screen name
//   Stock     one of the stock tab names; makes this slot the game's own tab
//   Wrestlers comma-separated roster ids; ids >= 0x1000 are ignored, duplicates
//             count once
// At most nine records are kept; extras are dropped with a note. A record with
// neither a name nor a stock tab is named "TAB <n>".
TabSet parse_tabs(std::string_view text);

// Encodes the set in the exact 0x1C6C-byte layout (nine records + count).
std::vector<std::uint8_t> encode_tabs(const TabSet &tabs);

// Resolves which tab the game is asking about, given the requested index and an
// optional forced index (the reference uses a thread-local override while it
// calls back into the game). Returns the effective tab index, clamped to the
// available tabs.
std::uint32_t effective_tab(const TabSet &tabs, std::uint32_t requested, std::uint32_t forced);

// Membership test as the roster filter performs it: a stock tab always answers
// true (the game's own filter decides); a user tab answers true only for ids it
// lists.
bool tab_shows(const TabSet &tabs, std::uint32_t tab_index, std::uint32_t wrestler_id);

// On-screen label for a user tab, or empty for a stock tab.
std::string_view tab_label(const TabSet &tabs, std::uint32_t tab_index);

// Uppercases a-z only, as the reference's label builder does, and truncates to
// the label field width.
std::string make_label(const std::string &name);

} // namespace aurora::showtabs
