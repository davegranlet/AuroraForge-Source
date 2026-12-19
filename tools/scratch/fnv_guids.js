const fs = require('fs');
const M = 0xffffffffffffffffn;
function fnv1a64(s) {
  let h = 0xcbf29ce484222325n;
  for (const ch of Buffer.from(s, 'utf8')) { h ^= BigInt(ch); h = BigInt.asUintN(64, h * 0x100000001b3n); }
  return h;
}
// observed trigger hash + event guids
const targets = new Set([
  '7c384b6218f2983e',
  'c1a4e2a7a8e20d58','11f8d45ceb37eb15','42289d16738a40a9','0c02a7653fadf79a','6b02dd7a10f6d702',
  '1a02cb1ed0df1eb9','e3bace4d5c28ca8a','e9aea14bd20d0795','c42090fc5c626eb9','e04b3a1991d07b56',
  'ec38f22b8a950f73','ef198e306f767cd9','cbde42f1de96f55e','20beafe758d8203f','76a1415b80ba05cc',
  '389de80088430565','a4084bef24cebbe8','e0b7daf36ba0f760','6d80ad9b005af65d','e7f34dc3628915f0',
  '9664984ea06dd2e3','fc76d2fdd3aaa211','f94c4af9a5586dfb','218563a42d88a5c9','41176284bd9c1244',
  '40a815123e9ccbea','91ba95060e80ec58','6ce821a1c619fe33','ca8b7dca8b8f604c','c529d01b717901a1',
  'a7a5f9f9fdfdb768','8c181a349cff3f96','8b5fecb4335300ca','77a9d9f4b62da684','4a30cf263875053b',
  '8d81f163ee397c08','9b1646cdc11fc26c','4790ce402274fdd4','35895dd04cfd55c9','64b785a818bbe481',
  'acd5e7200f37a213','cd96bfa1fcc1ed93','b4cd2c79bf8450d9','74d46977152f06d7','38f79a58b8c17925'
].map(x => x.replace(/^0+/, '').padStart(16, '0')));

const words = ['pyro','Pyro','PYRO','fire','Fire','smoke','Smoke','fog','Fog','laser','Laser','spark','Spark','firework','Firework','fireworks','Fireworks','particle','Particle','effect','Effect','fx','FX','event','Event','trigger','Trigger','music','Music','movie','Movie','light','Light','camera','Camera','ramp','Ramp','stage','Stage','ring','Ring','corner','Corner','entrance','Entrance','victory','Victory','impact','Impact','stun','Stun','flame','Flame','ember','Ember','lava','Lava','torch','Torch','candle','Candle','sweat','Sweat','blood','Blood','confetti','Confetti','teleport','Teleport','laserdown','emitter','Emitter','spawn','Spawn','play','Play','start','Start','stop','Stop','on','On','off','Off','set','Set','enable','Enable','disable','Disable'];
const prefixes = ['','Play','play','Set','set','ENT_','ENT','Entrance','entrance','Evt','EVT','Event','event','FX_','Fx','Particle','particle','Pyro','pyro','Trigger','trigger','Spawn','spawn','Cue','cue'];
const suffixes = ['','Event','event','Evt','evt','Trigger','trigger','Cue','cue','FX','Fx','Effect','effect','01','1','_01','_1'];
let matches = [];
const seen = new Set();
for (const w of words) for (const p of prefixes) for (const s of suffixes) {
  for (const variant of [p + w + s, (p + w + s).toLowerCase(), (p + w + s).toUpperCase()]) {
    if (seen.has(variant)) continue; seen.add(variant);
    const h = fnv1a64(variant).toString(16).padStart(16, '0');
    if (targets.has(h)) matches.push([variant, h]);
  }
}
console.log('tested', seen.size, 'strings; matches:', matches.length);
for (const m of matches) console.log('  ', m);
