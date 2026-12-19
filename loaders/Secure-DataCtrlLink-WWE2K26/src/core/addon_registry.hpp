#pragma once

#include <array>
#include <string_view>

namespace secure_dcl {

struct ApprovedAddon {
    std::string_view product;
    std::string_view filename;
    std::string_view sha256;
};

inline constexpr std::array<ApprovedAddon, 31> kApprovedAddons{{
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "83b27dc3d3c7a9415472aaed595e2c9732c9ac4550630f3e4cc531946bc32543"},
    // Built with the 2026-11-18 profile and optional-index mounting (1.73).
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "accc2bdd9418f870695be8cc4fdecf5ad6434c5db7b1a290eb1ee8cdac282a89"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "15e8718dac91edb28d71d1d062df81767c26753cdbaad289b16c4ad6972ed99e"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "964e5f371d066392313323fe926bf33e733a2fb05ef0a429ef3edbd51c1f9591"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "d4cca52660b3e28f5b3c7444e6f88b50e97caaae4aa05846f2151043866b84e8"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "a3ace5adfa57ff9cb62a26179b8ed0f6a0998b8e30e1eb7cef6065382a8fb7cd"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "874ec86c205ecda60cbce014302fd9b7e2a592ee0d35bb92c81f0782f672eb1b"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "ecbe2d632fe6d7243d028a68cb514e020407763b9e2cfe4b70d56530416ed839"},
    {"Aurora Forge Entrance 60 FPS", "AuroraForge.Entrance60FPS.ftrib",
     "e98e41fdf7be2f4dcad0326390aa513088124cff5d3857714d8e69eee5910d40"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "745083a950640dc7db057f10f2f2792338c1fcfa84e74faadf7b9f71292a2391"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "682635a3e38174e116b4481a6ccd25636d441f342751c8de4759145ff9569089"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "8e4c4644ab5940c03cb81b20cfaf0479ae8f123efd03999a5373f03cfdd7d366"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "ed1253b2260be2f9d4fc143475e6003dc8bb53506e0e52ebc9630dda53640930"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "03612ca244e816125a000c86be729886507338cd302a8da47bc65df9c891713d"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "687031c779b96064391ff844b3fb84d6981524d00f71a87659a418938436850a"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "a1c9ad66575a47db133e56a2d78ab88961329d8c3e3e0b8f56790ddc755648ee"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "afaf6378cd777a18f33d862cb71d9b6b4150f5eb9f9c3c048f8bb7a207f13d5c"},
    {"Aurora Forge MyGM Starting Cash 50M Example",
     "AuroraForge.Example.MyGMStartingCash50M.ftrib",
     "50cdabf7874633850177a33cad3fbf3e876c252c5edc71073db5957f90762f3d"},
    {"Aurora Forge Victory Join Capture", "AuroraForge.VictoryJoinCapture.ftrib",
     "267e399698e84c4a8cd441e9635edf4bf8a0347bba6ce763416dbb43341fb3e6"},
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "8b75352c481bad1d6f8eca4a5ea55e7d635f29099b2428cfde2c960d3cb8dbfa"},
    {"Aurora Forge Custom Music Loader", "AuroraForge.CustomMusicLoader.ftrib",
     "687031c779b96064391ff844b3fb84d6981524d00f71a87659a418938436850a"},
    {"Aurora Forge Quality-of-Life Skip", "AuroraForge.QoLSkip.ftrib",
     "a8b25fb4e0a5c74aef552d08992019f9c12d6eeb708c25f57a7fbd279cf742de"},
    {"Aurora Forge Notice Overlay", "AuroraForge.NoticeOverlay.ftrib",
     "28c588b9e12de910fac3c902d968e976cb408090583805e8190a739c708c4f40"},
    {"Aurora Forge Waves Water Probe v6", "AuroraForge.WavesWaterProbe.ftrib",
     "21f767f95859431488d41991be80b5f7685fa4bbc43ac17f2353da130ac82830"},
    {"Aurora Forge Waves Water Probe", "AuroraForge.WavesWaterProbe.ftrib",
     "67c15d5dd8f878ef7509ee59325945b8607154ab38d90575654cb8b0e98ff44e"},
    {"Aurora Forge Waves Water Probe", "AuroraForge.WavesWaterProbe.ftrib",
     "bf62f737bc86cda17396fa4c269ac5ad538473f156ddb6147f7e0e3cde78965f"},
    {"Aurora Forge Thumbtack Limit", "AuroraForge.ThumbtackLimit.ftrib",
     "5428e3b226fe0421c08099946b039879f0f1fcc56e3e887f83476cebb0fb8312"},
    {"Aurora Forge Alt Attire Limit", "AuroraForge.AltAttireLimit.ftrib",
     "84a936ad7c7917dca4fc2584d767083ae071ba5e16c2a0ff2400d10fb3b544ab"},
    {"Aurora Forge Show Tabs", "AuroraForge.ShowTabs.ftrib",
     "1fd51673d5f9e217273137fd1417b68e07012e6b5d551dbef578d74d32b616bb"},
    // Installed builds that were never registered (observed 2026-11-11). Without
    // these the modding path and the example plugin are rejected outright.
    {"Aurora Forge CAK Mod Loader", "AuroraForge.CAKModLoader.ftrib",
     "83b27dc3d3c7a9415472aaed595e2c9732c9ac4550630f3e4cc531946bc32543"},
    {"Aurora Forge MyGM Starting Cash 50M Example",
     "AuroraForge.Example.MyGMStartingCash50M.ftrib",
     "acfbacdc980bff356f54c0ba100c6d9b0ecf2319427a9cd854f7b6158974bf20"},
}};

const ApprovedAddon *approved_addon_for_filename(std::string_view filename);

// A product keeps one entry per released build, so a filename can have several
// approved hashes. Loading must match the actual file hash, not just the first name.
bool is_approved_addon_filename(std::string_view filename);
const ApprovedAddon *approved_addon_for_hash(std::string_view filename,
                                              std::string_view sha256);

} // namespace secure_dcl
