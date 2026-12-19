import io

p = r'docs\private\aug26\CURRENT-STATE.md'
entry = """
## Aurora equivalents shipped for all authoring tools - 2026-11-07 (America/New_York)
[OWNER] "i want an auroraforge version of each" and "do the work in total completeness".
[IMPLEMENTED] animation/tools/jsfb-field-editor.js - generic typed JSFB editor: walks the reachable graph (vectors included), lists every field with offset/width, sets u8/u16/u32/f32/8-byte hash in place, asserts no byte outside the requested fields changed. Fixture: real 95,456-byte Ceiling_Lighting_Dim_Lighting.jsfb (4,463 tables).
[IMPLEMENTED] animation/tools/generate-2k26-propsprofile.js - emits the shipped PROP,pid,x,y,z,rx,ry,rz,state; grammar from a JSON plan using the addon's own 47-prop catalog and state ids (copied to animation/tools/fixtures/props/props.json). Output is parsed and re-encoded by Aurora's profile-text.js.
[IMPLEMENTED] animation/tools/hkt-2k26.js - Havok tag-file inspector (TAG0, SDK 20190200, DATA/TYPE/TNA1/TBDY/INDX sections, class names hkxScene, hkRootLevelContainer::NamedVariant, hkArray, hkRefVariant...) plus a verified scalar patcher. No constructor: building a tag file from typed classes is not implemented.
[IMPLEMENTED] animation/tools/write-particleset-2k26.js - ArenaFX particle-set equivalent: effect hash at byte 120, XYZ at 76/80/84 in a 144-byte Part JSFB, no other byte touched.
[IMPLEMENTED] animation/tools/mcd-2k26.js - MCD container inspector (MCD! v4, MDL! chunk count, heuristic bone/part names) and stock-vs-mod comparer. The vendor ATEXT name-table reading was tested and rejected: the u32 pair after ATEXT yields 1,792-byte strides into float vertex data, not name offsets. No mesh writer.
[VERIFIED] node --test across adefs-type6, jsfb-clone-append, jsfb-field-editor, write-particleset-2k26, generate-2k26-propsprofile, hkt-2k26, mcd-2k26 -> 19 pass, 0 fail.
[DOC] inventory/6th-tools/AURORA-EQUIVALENTS.md records per-tool coverage and the three real limits: no .mcd writer, no .hkt constructor, ArenaFX JSON keys not yet mapped to field ids.
[LIMIT] Nothing staged, installed or launched. Match-type append candidate still awaits an owner-authorized launch.
[NEXT] Map the ArenaFX JSON keys to table/field ids for lights, prop sets and show assets; then decide whether .mcd mesh authoring is in scope.
"""

with io.open(p, 'a', encoding='utf-8', newline='\n') as fh:
    fh.write(entry)
print('appended', len(entry), 'chars')
