'use strict';
const fs = require('node:fs');
const path = require('node:path');
const tools = path.resolve(__dirname, '../../tools');
const { decode } = require(path.join(tools, 'yanm-keyframes'));
const { positionFrames } = require(path.join(tools, 'decode-2k19-entrance-source'));
const { parseFile, clipNameId } = require(path.join(tools, 'clips-layout'));
const { parseClipsRecord } = require(path.join(tools, 'clips-codec/parse-clips-record'));
const { readTrackDescriptors } = require(path.join(tools, 'clips-codec/read-track-descriptors'));
const { resolve2k19ExtractPath } = require('../../tools/resolve-2k19-extract-path');
const root = path.dirname(path.dirname(resolve2k19ExtractPath('_work/6100/00_0CE8FE35827FD8DE.unpacked.0fop')));
function child(id, prefix) {
  const dir = path.join(root, id, 'children');
  const files = fs.readdirSync(dir).filter((file) => file.startsWith(prefix) && file.endsWith('.bin'));
  if (files.length !== 1) throw new Error('Ambiguous source child');
  return decode(fs.readFileSync(path.join(dir, files[0])))[0];
}
const source = child('6100', '2_');
const control = child('273', '3_');
const names = ['base', 'bone01', 'bone11', 'bone12', 'bone13', 'bone14', 'bone15', 'bone16', 'bone17', 'bone18', 'bone03', 'bone04', 'bone05', 'bone06', 'bone07', 'bone08', 'bone09', 'bone10', 'bone02', 'bone19', 'bone20', 'bone21', 'bone22', 'bone23', 'bone24', 'bone25', 'bone26', 'bone27'];
const duration = source.tracks[0].frameCount;
const round = (value) => Math.round(value * 1e6) / 1e6;
const round3 = (value) => value.map(round);
const tracks = [];
for (let index = 0; index < 27; index += 1) {
  const frames = positionFrames(source.tracks[index].secondary, source.tracks[index].quantizationCandidates, duration);
  const xs = frames.map((value) => value[0]);
  const ys = frames.map((value) => value[1]);
  const zs = frames.map((value) => value[2]);
  tracks.push({
    index,
    name: names[index],
    hash: String(source.tracks[index].hash),
    frames: frames.length,
    first: round3(frames[0]),
    last: round3(frames[frames.length - 1]),
    min: [round(Math.min(...xs)), round(Math.min(...ys)), round(Math.min(...zs))],
    max: [round(Math.max(...xs)), round(Math.max(...ys)), round(Math.max(...zs))],
    range: [round(Math.max(...xs) - Math.min(...xs)), round(Math.max(...ys) - Math.min(...ys)), round(Math.max(...zs) - Math.min(...zs))]
  });
}
const templatePath = path.resolve(tools, '../../umbrella-app/app/skeletons/14000-base/BakeMe/Animation/Victory/100.clips');
const layout = parseFile(templatePath, { includeRaw: false });
const ids = names.map(clipNameId);
const matches = layout.records.filter((record) => record.trackIdentifiers.length === ids.length && record.trackIdentifiers.every((id, index) => id === ids[index]));
if (matches.length !== 1) throw new Error('Ringmat target identity is not unique');
const parsed = parseClipsRecord(templatePath, matches[0].index);
const staticDescriptors = readTrackDescriptors(parsed, 27);
tracks.push({
  index: 27,
  name: names[27],
  staticRest: staticDescriptors.slice(0, 3).map((descriptor) => round(descriptor.rest))
});
const report = {
  source: '6100 child 2 (2K19 ringmat)',
  control: '273 child 3 (measured mapping)',
  target: 'umbrella-app/app/skeletons/14000-base/BakeMe/Animation/Victory/100.clips',
  durationFrames: duration,
  frames: duration + 1,
  trackCount: 28,
  note: 'Coordinates are ringmat rig-space position tracks. They are not arena world coordinates until the arena/ring placement transform is applied.',
  tracks
};
const output = path.join(__dirname, 'source-pose-audit/ringmat-coordinates.json');
fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
console.log(output);
console.log(JSON.stringify(report, null, 2));
