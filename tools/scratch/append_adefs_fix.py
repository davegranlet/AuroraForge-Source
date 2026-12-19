import io

p = r'docs\private\aug26\CURRENT-STATE.md'
entry = """
## ADefs type-6 parser gap fixed + inventory 5 of 6 - 2026-11-07 (America/New_York)
[EVIDENCE] 6th inventory report 5 (clips-editor-and-entrance-mods.md) reported that Aurora's adefs-payload.js rejects stock 2K26 files while accepting the modified ones. Reproduced: node animation/tools/adefs-tool.js inspect-modern on D:\\forge-files\\tmp-full-v116-extract-fast\\Animation\\CaeAdvanced\\1100193.adefs failed with "Unsupported argument type 6 at 372"; the Restored Entrance Props V2 copy parsed.
[EVIDENCE] Root cause is not corruption: the stock file has exactly one argument of type 6, and adefs-payload.js already supports it behind options.type6Width4 (u32, 4 bytes). The mod rewrites that one argument from type 6 to type 2 (i32), which is why mod copies parsed and stock copies did not. With type6Width4:true the stock file parses: 1585 arguments, 10 definitions, 35 events.
[IMPLEMENTED] animation/tools/adefs-file.js gained parseAny(): strict parse first, and only on the exact "Unsupported argument type 6" error retry with type6Width4 and record type6Width4:true in the inspect report. Read-only fallback; no writer change. Fixture: animation/tools/fixtures/adefs/stock-type6-payload.bin (26,601 B decompressed stock payload). Test: animation/tools/adefs-type6.test.js.
[VERIFIED] node --test animation/tools/adefs-type6.test.js animation/tools/jsfb-clone-append.test.js -> 5 pass, 0 fail. CLI re-run on the stock file now returns type6Width4:true with 1585 arguments / 10 definitions / 35 events.
[EVIDENCE] Other report-5 findings: Clips Editor v3.45 is a Qt5 clips-only GUI (no BakeMe, no CAK, no jsfb, no SDB strings) needing an external oo2core DLL; Restored Entrance Motions ships a CutsceneNoRegistry with 2265/2298 rows byte-identical, 58 motion ids removed and 1 added (856) - not additive registration; Restored Entrance Props V2 replaces four stock adefs and adds genuinely new prop 6061 (absent from stock).
[NEXT] Complete the final inventory report (prop_profile_generator / Hidden Arenas / Attire Parts Removal). Match-type append candidate remains ready for an owner-authorized launch; nothing staged.
"""

with io.open(p, 'a', encoding='utf-8', newline='\n') as fh:
    fh.write(entry)
print('appended', len(entry), 'chars')
