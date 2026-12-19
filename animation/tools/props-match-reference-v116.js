'use strict';

// Version-specific labels derived from the v116 match crosswalk and the
// v116 PropsPositions.jsfb fixture. Numeric IDs remain authoritative; these
// labels must not be treated as universal across game builds.
const MATCH_OPTIONS = {
  28: ['LADDER', 'ONE ON ONE'], 29: ['LADDER', 'TWO ON TWO'],
  30: ['LADDER', 'TRIPLE THREAT'], 31: ['LADDER', 'FATAL 4-WAY'],
  41: ['TABLE', 'ONE ON ONE'], 42: ['TABLE', 'TWO ON TWO'],
  43: ['TABLE', 'TRIPLE THREAT'], 44: ['TABLE', 'FATAL 4-WAY'],
  45: ['TABLES, LADDERS, AND CHAIRS', 'ONE ON ONE'],
  46: ['TABLES, LADDERS, AND CHAIRS', 'TWO ON TWO'],
  47: ['TABLES, LADDERS, AND CHAIRS', 'TRIPLE THREAT'],
  48: ['TABLES, LADDERS, AND CHAIRS', 'FATAL 4-WAY'],
  49: ['LADDER', '6-WAY'], 58: ['LADDER', '8-WAY'],
  64: ['TABLES, LADDERS, AND CHAIRS', 'THREE ON THREE'],
  66: ['TABLE', 'THREE ON THREE'], 71: ['LADDER', '5-WAY'],
  72: ['TABLE', '5-WAY'], 73: ['TABLES, LADDERS, AND CHAIRS', '5-WAY'],
  79: ['LADDER', 'TRIPLE THREAT TORNADO TAG'],
  80: ['LADDER', 'THREE ON THREE'],
  81: ['TABLE', 'TRIPLE THREAT TORNADO TAG'],
  82: ['TABLES, LADDERS, AND CHAIRS', 'TRIPLE THREAT TORNADO TAG'],
  85: ['TABLE', '6-WAY'], 87: ['LADDER', '4-WAY TORNADO TAG'],
  88: ['LADDER', 'FOUR ON FOUR'], 113: ['CASKET', 'ONE ON ONE'],
  129: ['AMBULANCE', 'ONE ON ONE'], 147: ['DUMPSTER', 'ONE ON ONE'],
  152: ['MOTION MAYHEM', 'ONE ON ONE'],
  153: ['MOTION MAYHEM', 'TRIPLE THREAT'],
  154: ['MOTION MAYHEM', 'FATAL 4-WAY']
};

const PROPS_SET_BY_HASH = {
  '0x5E08DD42AFF15B15': 'PropsSet_Gameplay_LadderMatch_0.jsfb',
  '0x3477EEA8D2B041A9': 'PropsSet_Gameplay_TableMatch_0.jsfb',
  '0x20D28C1416F08DB0': 'PropsSet_Gameplay_TLCMatch_0.jsfb',
  '0xB50FCF74B5854E9A': 'PropsSet_Gameplay_Casket.jsfb',
  '0x35A340201EA51D76': 'PropsSet_Ambulance.jsfb',
  '0x79BA4A0DB6F3371D': 'PropsSet_Gameplay_Dumpster.jsfb',
  '0x2EC142FA35D799B2': 'PropsSet_Gameplay_PartyMode.jsfb'
};

const MATCH_OPTIONS_V116 = Object.entries(MATCH_OPTIONS).map(([id, labels]) => ({
  id: Number(id),
  label: labels.join(' / ')
})).sort((a, b) => a.id - b.id);

function annotateMatchRows(rows) {
  return rows.map((row) => ({
    ...row,
    v116MatchOption: MATCH_OPTIONS[row.matchId] ? MATCH_OPTIONS[row.matchId].join(' / ') : null,
    v116PropsSetName: PROPS_SET_BY_HASH[row.propsSetHash] || null
  }));
}

module.exports = {
  version: 'v116 reference only',
  sourceHashes: {
    matchTypeData: '247326966E1C7BEF4FEDBA104E3A5FFD4D6D1D64EBCCECFD1AF4E80071BDEB19',
    gameTypeData: '1EFCA504F01B5F7CC62F4128DA790AA65A8D0242A862A2E1DD8AC7AC21852DFB',
    propsPositions: '4F7387CD2C30B7882480B430FC8E5419D0074E0F175ABAC8D9BB20EC07856B12',
    propsSets: {
      'PropsSet_Gameplay_LadderMatch_0.jsfb': '3076473E334657EF49347E150A2AF3192C7FD51D608A10081269661B13348E9C',
      'PropsSet_Gameplay_TableMatch_0.jsfb': 'A8CC471A55D43D78B342466DA3554F42EA3E2CD7902C6E7B225903772C4115FA',
      'PropsSet_Gameplay_TLCMatch_0.jsfb': '3D4F42BB62DD54CC6F123BBA5BB4E632EA67D93558241FB02522654C19766BA0',
      'PropsSet_Gameplay_Casket.jsfb': 'BA2AA08B1CC10F6CEE04647C26946B007934853780441D1795C5A695A95E5360',
      'PropsSet_Ambulance.jsfb': 'D664360E679DFCA8BCC58298C5A0523BA4BAAD30421C7F1CD69B48B858C03772',
      'PropsSet_Gameplay_Dumpster.jsfb': 'D1845DEE5EFDAB77F3F99DCBE97ED6D3F524C8F1B26313A6592A184A5798E9CD',
      'PropsSet_Gameplay_PartyMode.jsfb': '0E299DDF93F683FF6DE1246C563A3DED4F55A908D3D00FB790601BA5FC29993F'
    }
  },
  MATCH_OPTIONS,
  MATCH_OPTIONS_V116,
  PROPS_SET_BY_HASH,
  annotateMatchRows
};
