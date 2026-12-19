# RECON — `tribute-jiggleforce-required-files`

Date: 2026-11-10 (America/New_York). Tier **T0** (content / format pack). Worker W14.
Input is **read-only**; nothing under the input root was written, moved or deleted.

## 1. Inventory

| Property | Value |
|---|---|
| Input root | `D:\Addons-Torip\decompile\TRIBUTE JiggleForce Required Files\` |
| Nested root | `…\TRIBUTE JiggleForce Required Files\BakeMe\` |
| Files | 268 `.mcd` |
| Total size | 1,956,384,276 bytes |
| Layout | `BakeMe/Characters/<character>/<attire>/*.mcd` (attire folders) and `BakeMe/Characters/<character>/BaseModel/*.mcd` |
| Characters | 1031, 1034, 1036, 1039, 1048, 1051, 1058, 1059, 1101, 1103, 1105, 1114, 1115, 1116, 1119, 1128, 1158, 1163, 1164, 1174, 1181, 1211, 1212, 1214, 1215, 1216, 1217, 1218, 1229, 1231, 1233, 124, 1248, 126, 1307, 1308, 1316, 1323, 1329, 1337, 1350, 1365, 1366, 1381, 1382, 1383, 1399, 1400, 1427, 1428, 1439, 1450, 1452, 1461, 1462, 1467, 1468, 147, 1478, 1479, 1489, 1490, 1496, 1501, 1506, 1511, 1517, 1520, 1527, 1528, 234, 290, 291, 355, 383, 386, 387, 428, 444, 448, 451, 454, 487, 489, 556, 565, 584, 585, 591, 611, 612, 620, 621, 622, 629, 649, 665, 667, 698, 711, 734, 753, 754, 762, 790, 791, 792, 797, 798, 803, 814, 815, 816, 832, 838, 839, 842, 843, 850, 927, 938, 961, 969, 974, 991, 994, 996 |
| Size range | 1,208,628 B (1399_Chyna debut) .. 22,016,164 B (621_Asuka_2019) |
| Other file types | none (`.mtls`, `.ycl`, `.dds`, `.jmtl` are not in this pack) |

Every file begins `MCD!` and carries version 4. No compression or encryption is visible at the
container level; the files are plain model containers.

## 2. Files hashed and used as evidence

| File | Size | SHA-256 |
|---|---|---|
| pack `1031_Nikkita_Lyons/1031_Default_Attire/1031_Attire.mcd` | 8,578,212 | `733986E0D9C8362262CD44EF1A9D41AD84B79ED6F9D3F414586473641DBC5763` |
| stock `1031_Nikkita_Lyons/1031_Default_Attire/1031_Attire.mcd` | 8,578,212 | `CBF3D66286FEB5890FCD99A8D32BB3C010FB47B056D29B1A4D3E5842D1B659F6` |
| pack `1034_Tiffany_Stratton/1034_Default_Attire/1034_Attire.mcd` | 7,860,532 | `968424FF07086CEC752792B70E11730D6D735D6DA8AA80576566E1CA6A491962` |
| stock `1034_Tiffany_Stratton/1034_Default_Attire/1034_Attire.mcd` | 7,860,532 | `4FAABFA6F842530F919BBE7C38B629488EBD029F50326580D49F0D3F673BA23E` |
| pack `1215_Bull_Nakano/BaseModel/baseModel.mcd` | 6,451,824 | `D2B6432A93E17F74F5B7E00A967AAE44D7CF57D015712C60E389DDD1E788EE1D` |
| stock `1215_Bull_Nakano/BaseModel/baseModel.mcd` | 6,451,824 | `6239088CBF7F45E445CC78361F762B4AD2BA517F50CBDA563FBCDCBD3A34AEF1` |
| pack `1399_Chyna/BaseModel/baseModel.mcd` | — | `6EE7275BB6C962F522CA2A03661CC2CA2B9890646CC4F89F33AF7B1ED9C3833A` |
| stock `1399_Chyna/BaseModel/baseModel.mcd` | — | `7825E4ABFE9C1C97CEC58F90A0436FC51FD45B6D8AAE4CFCD08C1680A1FCEC86` |
| pack `1036_Maxxine_Dupri/1036_Default_Attire/1036_Attire.mcd` | — | `74BEA5D81C465401EA20C84DC95A25C4F2280575852CAECB49EEA9090AB2667C` |
| stock `1036_Maxxine_Dupri/1036_Default_Attire/1036_Attire.mcd` | — | `049153F18E7D4C425D628AA505A19D03F48960A498861B9DC8CEAE5CC116EC88` |
| repo prop `9416_DM_Sword.mcd` (negative control) | — | `991E40D6C1334E8E5101200B3D7F6EC85D8CA4ED2FDABFB7111EAFB4A926BAEA` |

Stock files were read from the existing native reference extraction
(`D:\games\2k26-extracts-2\aurora-full-extract-v116-20260903-221507\Root`), read-only.

## 3. Method

All analysis was static and offline. No game was launched; no input file was opened for write.

1. **Container walk** — `mcd-2k26.js inspect` plus a custom envelope/tag scanner
   (`.local/addons-analysis/tribute-jiggleforce-required-files/explore1.js`,
   `struct1.js`). Established the `MCD!` v4 header and the section tags.
2. **Name table** — parsed the `TEXT` section (`textparse.js`): 361 names on 1031, sorted by
   authoring order; the nine Jig bones are present at indices 247, 248, 249, 250, 281, 282, 283,
   298, 312.
3. **Sim stream** — scanned for the 0.8 blend signature (`find08.js`, `scantable.js`). Found nine
   65-byte records with indices 0..8, each bound to a distinct Jig bone via a 1-based name index.
   Verified on five characters (male and female, attire and baseModel) and on the stock files.
4. **Delta** — byte-diffed pack against stock (`cmp2.js`, `cmp3.js`, `cmpdump.js`): 7,783 bytes
   differ on 1031 (0.091%), all inside `MBfD`. Then counted `u16` Jig-bone references inside the
   `MBfD` payload (`mbfscan.js`).
5. **Validator** — `src/mcd_pack_validate.js`, exercised on a real pack file and on a prop model.

## 4. What the pack is not

- It is **not** a plugin, a loader or a config pack. It contains no code, no INI and no
  entitlement data.
- It is **not** a new format. It is a stock `.mcd` container with a re-weighted chest mesh.
- It is **not** read by the JiggleForce plug-in at runtime (`addons/tribute-jiggleforce-v1-2/RECON.md`
  §6). The pack and the plug-in are content/runtime halves of one capability.

## 5. Evidence layout (not committed)

```
.local/addons-analysis/tribute-jiggleforce-required-files/
  explore1.js  struct1.js  diff1.js  cmp2.js  cmp3.js  cmpdump.js
  search1.js  search2.js  search3.js  dumpf.js  recscan.js
  textparse.js  boneparse.js  boneparse2.js  u16scan.js
  find08.js  scantable.js  mbfscan.js  jigtable.js
```
