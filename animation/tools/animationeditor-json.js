'use strict';

// AnimationEditor DEF_FULL / DEF_EVENT JSON interchange against ADefs.
//
// The document shapes were resolved from the decompilation evidence in
// .local/addons-analysis/animationeditor-26-v2-2/export/ and confirmed against
// a real app export (.local/consolidation-2026-10-16/sources/codex-animation/
// outputs/dolph-ziggler-1-2k19/adefs-editor/native-1000273/).  A DEF_FULL
// document is one animation definition: { states, groups, editor format,
// version }.  A DEF_EVENT document is one event: { editor format, version,
// flag, value0, value1, value2, value3, args, triggers }.
//
// 64-bit ids are kept as decimal strings in the ADefs model and as BigInt in
// this module; the JSON parser never routes them through Number, and the
// serializer emits BigInt as a raw JSON number.  This is the whole point of
// the module: JSON.parse would silently round ids above 2^53.
//
// API:
//   writeDefFull(model)      -> DEF_FULL text; model must carry exactly one
//                               definition (one document == one definition).
//   writeDefEvent(event, catalog?) -> DEF_EVENT text; event may be app-style
//                               ({args:[{guid,type,value}]}) or repo-style
//                               ({argumentIndices} plus a catalog argument or
//                               event.arguments).
//   injectDefFull(adefs, json, options?) -> { output, codec, replaced, ... }
//   injectDefEvent(adefs, json, options?) -> { output, codec, ... }
// options = { workRoot, oodlePath, helperPath } are only required for oodle
// containers; zlib containers need nothing.  `output` is the new .adefs Buffer.
const adefsFile = require('./adefs-file');
const { parsePayload, serializePayload } = require('./adefs-payload');

const DEFINITION_NAME_KEY = '3746237326';
const DTT_TYPE = 0x5f747464;   // "dtt_" — the byte-swapped _ttd RAT tag
const TOVR_TYPE = 0x72766f74;  // "tovr" — the byte-swapped rvot RAT tag
const VERSION = 1.0;

// JavaScript objects reorder integer-like string keys numerically, which would
// destroy the ADefs KV field order.  Objects that carry a meaningful key order
// (parsed JSON objects and generated KV maps) carry the intended order under
// this symbol; the serializer honours it.
const KEY_ORDER = Symbol('auroraKeyOrder');

// Field-id -> typed-value schemas.  These mirror adefs-payload.js, which is
// the authoritative ADefs grammar; the app's KV parser recognises the same
// ids with the same types.
const STATE_TYPES = { 3746237326: 'string', 2798691563: 'bool', 2834993934: 'bool', 1736598667: 'bool', 1187038911: 'bool', 1623236036: 'bool', 1566908143: 'bool', 1294229291: 'bool' };
const NODE_TYPES = { 3746237326: 'u64', 3196319741: 'string', 2654933132: 'string', 170801908: 'bool', 2027243719: 'u32', 3367119876: 'f32', 429398639: 'f32', 1285033423: 'f32' };
const DTT_TYPES = { 2330168062: 'u32', 1699119341: 'u32', 205488698: 'bool', 1167662337: 'string' };

// ---------------------------------------------------------------------------
// BigInt-safe JSON parser / serializer
// ---------------------------------------------------------------------------

function parseJson(text) {
  if (typeof text !== 'string') throw Error('JSON input must be a string');
  let p = 0;
  const len = text.length;
  function fail(message) { throw Error(`JSON parse error at ${p}: ${message}`); }
  function skipWs() {
    while (p < len) {
      const c = text.charCodeAt(p);
      if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d) p += 1;
      else break;
    }
  }
  function parseString() {
    if (text[p] !== '"') fail('expected a string');
    p += 1;
    let out = '';
    while (p < len) {
      const c = text[p++];
      if (c === '"') return out;
      if (c === '\\') {
        const e = text[p++];
        if (e === '"') out += '"';
        else if (e === '\\') out += '\\';
        else if (e === '/') out += '/';
        else if (e === 'b') out += '\b';
        else if (e === 'f') out += '\f';
        else if (e === 'n') out += '\n';
        else if (e === 'r') out += '\r';
        else if (e === 't') out += '\t';
        else if (e === 'u') {
          const hex = text.slice(p, p + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) fail('invalid unicode escape');
          out += String.fromCharCode(parseInt(hex, 16));
          p += 4;
        } else fail('invalid escape');
      } else if (c.charCodeAt(0) < 0x20) {
        fail('unescaped control character');
      } else {
        out += c;
      }
    }
    fail('unterminated string');
  }
  function parseNumber() {
    const start = p;
    if (text[p] === '-') p += 1;
    if (text[p] === '0') p += 1;
    else if (text[p] >= '1' && text[p] <= '9') { while (p < len && text[p] >= '0' && text[p] <= '9') p += 1; }
    else fail('invalid number');
    let isFloat = false;
    if (text[p] === '.') {
      isFloat = true; p += 1;
      if (!(text[p] >= '0' && text[p] <= '9')) fail('invalid number');
      while (p < len && text[p] >= '0' && text[p] <= '9') p += 1;
    }
    if (text[p] === 'e' || text[p] === 'E') {
      isFloat = true; p += 1;
      if (text[p] === '+' || text[p] === '-') p += 1;
      if (!(text[p] >= '0' && text[p] <= '9')) fail('invalid number');
      while (p < len && text[p] >= '0' && text[p] <= '9') p += 1;
    }
    const literal = text.slice(start, p);
    return isFloat ? Number(literal) : BigInt(literal);
  }
  function parseValue() {
    skipWs();
    const c = text[p];
    if (c === '{') return parseObject();
    if (c === '[') return parseArray();
    if (c === '"') return parseString();
    if (c === 't') { if (text.slice(p, p + 4) === 'true') { p += 4; return true; } fail('invalid literal'); }
    if (c === 'f') { if (text.slice(p, p + 5) === 'false') { p += 5; return false; } fail('invalid literal'); }
    if (c === 'n') { if (text.slice(p, p + 4) === 'null') { p += 4; return null; } fail('invalid literal'); }
    return parseNumber();
  }
  function parseObject() {
    p += 1;
    const out = {};
    const order = [];
    skipWs();
    if (text[p] === '}') { p += 1; Object.defineProperty(out, KEY_ORDER, { value: order, enumerable: false }); return out; }
    while (true) {
      skipWs();
      const key = parseString();
      skipWs();
      if (text[p] !== ':') fail('expected a colon');
      p += 1;
      out[key] = parseValue();
      order.push(key);
      skipWs();
      if (text[p] === ',') { p += 1; continue; }
      if (text[p] === '}') {
        p += 1;
        Object.defineProperty(out, KEY_ORDER, { value: order, enumerable: false });
        return out;
      }
      fail('expected a comma or a closing brace');
    }
  }
  function parseArray() {
    p += 1;
    const out = [];
    skipWs();
    if (text[p] === ']') { p += 1; return out; }
    while (true) {
      out.push(parseValue());
      skipWs();
      if (text[p] === ',') { p += 1; continue; }
      if (text[p] === ']') { p += 1; return out; }
      fail('expected a comma or a closing bracket');
    }
  }
  const value = parseValue();
  skipWs();
  if (p !== len) fail('trailing data');
  return value;
}

function stringifyJson(value, indent = 0) {
  const pad = '    '.repeat(indent);
  const inner = '    '.repeat(indent + 1);
  if (value === null) return 'null';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'bigint') {
    if (value < 0n) throw Error('Negative 64-bit id');
    return value.toString();
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw Error('Non-finite JSON number');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[\n${value.map(item => `${inner}${stringifyJson(item, indent + 1)}`).join(',\n')}\n${pad}]`;
  }
  if (typeof value === 'object') {
    const keys = Array.isArray(value[KEY_ORDER]) ? value[KEY_ORDER] : Object.keys(value);
    if (keys.length === 0) return '{}';
    return `{\n${keys.map(key => `${inner}${JSON.stringify(key)}: ${stringifyJson(value[key], indent + 1)}`).join(',\n')}\n${pad}}`;
  }
  throw Error(`Unsupported JSON value of type ${typeof value}`);
}

// ---------------------------------------------------------------------------
// Typed value conversion
// ---------------------------------------------------------------------------

function u64ToDecimalString(value, label) {
  if (typeof value === 'bigint') {
    if (value < 0n || value > 0xffffffffffffffffn) throw Error(`Out-of-range ${label}`);
    return value.toString();
  }
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const n = BigInt(value);
    if (n > 0xffffffffffffffffn) throw Error(`Out-of-range ${label}`);
    return value;
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) return String(value);
  throw Error(`Invalid 64-bit id ${label}: ${JSON.stringify(value)}`);
}

function integerToNumber(value, label, min, max) {
  let n;
  if (typeof value === 'bigint') n = Number(value);
  else if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^-?\d+$/.test(value)) n = Number(value);
  else throw Error(`Invalid integer ${label}: ${JSON.stringify(value)}`);
  if (!Number.isInteger(n) || n < min || n > max) throw Error(`Out-of-range ${label}: ${n}`);
  return n;
}

function floatToNumber(value, label) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) throw Error(`Invalid float ${label}: ${JSON.stringify(value)}`);
  return n;
}

function typedValueToJson(value, type, label) {
  switch (type) {
    case 'string': if (typeof value !== 'string') throw Error(`Invalid ${label}`); return value;
    case 'bool': if (typeof value !== 'boolean') throw Error(`Invalid ${label}`); return value;
    case 'u64': return BigInt(u64ToDecimalString(value, label));
    case 'u32': return integerToNumber(value, label, 0, 0xffffffff);
    case 'f32': return floatToNumber(value, label);
    default: throw Error(`Unsupported ${label} type ${type}`);
  }
}

function typedValueToModel(value, type, label) {
  switch (type) {
    case 'string': if (typeof value !== 'string') throw Error(`Invalid ${label}`); return value;
    case 'bool': if (typeof value !== 'boolean') throw Error(`Invalid ${label}`); return value;
    case 'u64': return u64ToDecimalString(value, label);
    case 'u32': return integerToNumber(value, label, 0, 0xffffffff);
    case 'f32': return floatToNumber(value, label);
    default: throw Error(`Unsupported ${label} type ${type}`);
  }
}

function kvToJson(values, types, label) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error(`Invalid ${label}`);
  const order = Array.isArray(values.__fieldOrder) ? values.__fieldOrder : Object.keys(values);
  const out = {};
  const emitted = [];
  for (const key of order) {
    if (!Object.hasOwn(values, key)) continue;
    if (!Object.hasOwn(types, key)) throw Error(`Unsupported ${label} key ${key}`);
    out[key] = typedValueToJson(values[key], types[key], `${label}.${key}`);
    emitted.push(key);
  }
  Object.defineProperty(out, KEY_ORDER, { value: emitted, enumerable: false });
  return out;
}

function kvToModel(values, types, label) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error(`Invalid ${label}`);
  const order = Array.isArray(values[KEY_ORDER]) ? values[KEY_ORDER] : Object.keys(values);
  const out = {};
  const seen = [];
  for (const key of order) {
    if (!Object.hasOwn(values, key)) continue;
    if (!Object.hasOwn(types, key)) throw Error(`Unsupported ${label} key ${key}`);
    seen.push(key);
    out[key] = typedValueToModel(values[key], types[key], `${label}.${key}`);
  }
  Object.defineProperty(out, '__fieldOrder', { value: seen, enumerable: false });
  return out;
}

// ---------------------------------------------------------------------------
// Event argument catalogue encoding (app format: value is always a string)
// ---------------------------------------------------------------------------

function f32Bits(value) {
  const b = Buffer.alloc(4);
  b.writeFloatLE(value);
  return b.readUInt32LE(0);
}

function encodeArgValue(type, value) {
  switch (type) {
    case 1: return value ? 'true' : 'false';
    case 2: return String(value);
    case 3: {
      // The app writes "%f" (six decimals).  Keep that shape when it round-trips
      // the exact float; otherwise fall back to nine significant digits so the
      // ADefs payload stays byte-identical.
      const fixed = value.toFixed(6);
      if (f32Bits(Number(fixed)) === f32Bits(value)) return fixed;
      return value.toPrecision(9);
    }
    case 4: return String(value);
    case 5: return String(value);
    default: throw Error(`Unsupported argument type ${type}`);
  }
}

function decodeArgValue(type, text, label) {
  if (typeof text !== 'string') throw Error(`Invalid ${label}: expected a string`);
  switch (type) {
    case 1: {
      if (text === 'true') return true;
      if (text === 'false') return false;
      throw Error(`Invalid ${label}: expected true or false`);
    }
    case 2: {
      if (!/^-?\d+$/.test(text)) throw Error(`Invalid ${label}: expected an integer`);
      return integerToNumber(text, label, -0x80000000, 0x7fffffff);
    }
    case 3: {
      const n = Number(text);
      if (!Number.isFinite(n)) throw Error(`Invalid ${label}: expected a number`);
      return n;
    }
    case 4: return text;
    case 5: return u64ToDecimalString(text, label);
    default: throw Error(`Unsupported argument type ${type}`);
  }
}

function argDescriptorToJson(argument) {
  return {
    guid: BigInt(u64ToDecimalString(argument.guid, 'argument.guid')),
    type: integerToNumber(argument.type, 'argument.type', 1, 5),
    value: encodeArgValue(argument.type, argument.value),
  };
}

function argMatches(descriptor, argument) {
  if (u64ToDecimalString(descriptor.guid, 'arg.guid') !== u64ToDecimalString(argument.guid, 'argument.guid')) return false;
  if (integerToNumber(descriptor.type, 'arg.type', 1, 5) !== argument.type) return false;
  const value = decodeArgValue(argument.type, descriptor.value, 'arg.value');
  switch (argument.type) {
    case 1: return value === argument.value;
    case 2: return value === argument.value;
    case 3: return f32Bits(value) === f32Bits(argument.value);
    case 4: return value === argument.value;
    case 5: return u64ToDecimalString(value, 'arg.value') === u64ToDecimalString(argument.value, 'argument.value');
    default: return false;
  }
}

// Resolve an exported argument descriptor against the target catalogue.  The
// app appends an unknown descriptor (0x140004f90); do the same so an injected
// document never silently drops an argument.
function resolveArgIndex(descriptor, arguments_) {
  for (let i = 0; i < arguments_.length; i++) if (argMatches(descriptor, arguments_[i])) return i;
  const type = integerToNumber(descriptor.type, 'arg.type', 1, 5);
  const value = decodeArgValue(type, descriptor.value, 'arg.value');
  arguments_.push({ guid: u64ToDecimalString(descriptor.guid, 'arg.guid'), type, value });
  return arguments_.length - 1;
}

// ---------------------------------------------------------------------------
// Model -> document
// ---------------------------------------------------------------------------

function stateToJson(state, arguments_) {
  return {
    kv: kvToJson(state.fields, STATE_TYPES, 'state.kv'),
    sync: { global: BigInt(u64ToDecimalString(state.syncGlobal, 'state.syncGlobal')), data: [] },
    dtt: { type: DTT_TYPE, kv: state.dtt.map((kv, i) => kvToJson(kv, DTT_TYPES, `state.dtt[${i}]`)) },
    tovr: { type: TOVR_TYPE, kv: [] },
    node: {
      type: integerToNumber(state.nodeType, 'state.nodeType', 0, 0xffffffff),
      val0: state.nodeFlag === true,
      kv: kvToJson(state.node, NODE_TYPES, 'state.node.kv'),
      children: [],
    },
    desc: { data: [] },
    events: state.events.map(event => eventToJson(event, arguments_)),
  };
}

function eventToJson(event, arguments_) {
  const indices = Array.isArray(event.argumentIndices) ? event.argumentIndices : [];
  const descriptors = event.args && Array.isArray(event.args) ? event.args : null;
  const catalog = Array.isArray(arguments_) ? arguments_ : (Array.isArray(event.arguments) ? event.arguments : null);
  if (!descriptors && !catalog) throw Error('writeDefEvent requires an argument catalogue or app-style args');
  return {
    flag: event.flag === true,
    value0: BigInt(u64ToDecimalString(event.guid !== undefined ? event.guid : event.value0, 'event.guid')),
    value1: integerToNumber(event.value1, 'event.value1', 0, 0xffffffff),
    value2: integerToNumber(event.value2, 'event.value2', 0, 0xffffffff),
    value3: BigInt(u64ToDecimalString(event.value3, 'event.value3')),
    args: descriptors
      ? descriptors.map(descriptor => argDescriptorToJson({
          guid: u64ToDecimalString(descriptor.guid, 'arg.guid'),
          type: integerToNumber(descriptor.type, 'argument.type', 1, 5),
          value: decodeArgValue(integerToNumber(descriptor.type, 'argument.type', 1, 5), descriptor.value, 'arg.value'),
        }))
      : indices.map(index => {
          const argument = catalog[index];
          if (!argument) throw Error(`Argument index ${index} out of range`);
          return argDescriptorToJson(argument);
        }),
    triggers: event.triggers.map(trigger => ({
      hash: BigInt(u64ToDecimalString(trigger.hash, 'trigger.hash')),
      value: floatToNumber(trigger.value, 'trigger.value'),
    })),
  };
}

function validateModel(model) {
  if (!model || model.schema !== 'aurora-adefs-payload/v1' || model.version !== 1
      || !Array.isArray(model.arguments) || !Array.isArray(model.definitions)) {
    throw Error('Expected an Aurora ADefs version-1 payload model');
  }
}

function writeDefFull(model) {
  validateModel(model);
  if (model.definitions.length !== 1) throw Error(`DEF_FULL carries exactly one definition; got ${model.definitions.length}`);
  const document = {
    states: model.definitions[0].states.map(state => stateToJson(state, model.arguments)),
    groups: [],
    'editor format': 'DEF_FULL',
    version: VERSION,
  };
  return `${stringifyJson(document)}\n`;
}

function writeDefEvent(event, arguments_) {
  if (!event || typeof event !== 'object') throw Error('Expected an event object');
  const document = {
    'editor format': 'DEF_EVENT',
    version: VERSION,
    ...eventToJson(event, arguments_),
  };
  return `${stringifyJson(document)}\n`;
}

// ---------------------------------------------------------------------------
// Document -> model
// ---------------------------------------------------------------------------

function definitionName(definition) {
  const first = Array.isArray(definition.states) ? definition.states[0] : null;
  const name = first && first.fields ? first.fields[DEFINITION_NAME_KEY] : null;
  return typeof name === 'string' ? name : '';
}

function eventJsonToPending(event, label) {
  if (!event || typeof event !== 'object') throw Error(`Invalid ${label}`);
  const flag = event.flag;
  if (typeof flag !== 'boolean') throw Error(`Invalid ${label}.flag`);
  const triggers = Array.isArray(event.triggers) ? event.triggers : [];
  const args = Array.isArray(event.args) ? event.args : [];
  return {
    guid: u64ToDecimalString(event.value0, `${label}.value0`),
    value1: integerToNumber(event.value1, `${label}.value1`, 0, 0xffffffff),
    flag,
    value2: integerToNumber(event.value2, `${label}.value2`, 0, 0xffffffff),
    value3: u64ToDecimalString(event.value3, `${label}.value3`),
    triggers: triggers.map((trigger, i) => ({
      hash: u64ToDecimalString(trigger.hash, `${label}.triggers[${i}].hash`),
      value: floatToNumber(trigger.value, `${label}.triggers[${i}].value`),
    })),
    descriptors: args.map((descriptor, i) => {
      if (!descriptor || typeof descriptor !== 'object') throw Error(`Invalid ${label}.args[${i}]`);
      return {
        guid: descriptor.guid,
        type: integerToNumber(descriptor.type, `${label}.args[${i}].type`, 1, 5),
        value: descriptor.value,
      };
    }),
  };
}

// Two pending events are the same choreography when their scalars, triggers and
// argument descriptors all agree.  Used to keep an existing definition's
// argument indices when an equivalent document is re-injected.
function pendingEventsEqual(pending, existing, arguments_) {
  if (pending.guid !== existing.guid || pending.value1 !== existing.value1
      || pending.flag !== existing.flag || pending.value2 !== existing.value2
      || pending.value3 !== existing.value3) return false;
  if (pending.triggers.length !== existing.triggers.length) return false;
  for (let i = 0; i < pending.triggers.length; i++) {
    if (pending.triggers[i].hash !== existing.triggers[i].hash) return false;
    if (pending.triggers[i].value !== existing.triggers[i].value) return false;
  }
  if (pending.descriptors.length !== existing.argumentIndices.length) return false;
  for (let i = 0; i < pending.descriptors.length; i++) {
    const argument = arguments_[existing.argumentIndices[i]];
    if (!argument || !argMatches(pending.descriptors[i], argument)) return false;
  }
  return true;
}

function pendingToModel(pending, arguments_, existing) {
  let argumentIndices;
  if (existing && pendingEventsEqual(pending, existing, arguments_)) {
    argumentIndices = [...existing.argumentIndices];
  } else {
    argumentIndices = pending.descriptors.map(descriptor => resolveArgIndex(descriptor, arguments_));
  }
  return {
    guid: pending.guid,
    value1: pending.value1,
    flag: pending.flag,
    value2: pending.value2,
    value3: pending.value3,
    triggers: pending.triggers,
    argumentIndices,
  };
}

function stateJsonToModel(state, arguments_, label, existingState) {
  if (!state || typeof state !== 'object') throw Error(`Invalid ${label}`);
  const sync = state.sync && typeof state.sync === 'object' ? state.sync : {};
  const dtt = state.dtt && typeof state.dtt === 'object' ? state.dtt : {};
  const tovr = state.tovr && typeof state.tovr === 'object' ? state.tovr : {};
  const node = state.node && typeof state.node === 'object' ? state.node : {};
  const desc = state.desc && typeof state.desc === 'object' ? state.desc : {};
  const syncData = Array.isArray(sync.data) ? sync.data : [];
  const dttKv = Array.isArray(dtt.kv) ? dtt.kv : [];
  const tovrKv = Array.isArray(tovr.kv) ? tovr.kv : [];
  const children = Array.isArray(node.children) ? node.children : [];
  const descData = Array.isArray(desc.data) ? desc.data : [];
  if (syncData.length) throw Error(`Non-empty ${label}.sync.data is outside the ADefs grammar`);
  if (tovrKv.length) throw Error(`Non-empty ${label}.tovr.kv is outside the ADefs grammar`);
  if (children.length) throw Error(`Non-empty ${label}.node.children is outside the ADefs grammar`);
  if (descData.length) throw Error(`Non-empty ${label}.desc.data is outside the ADefs grammar`);
  const nodeType = integerToNumber(node.type, `${label}.node.type`, 0, 0xffffffff);
  if (nodeType !== 1) throw Error(`Unsupported ${label}.node.type ${nodeType}; the ADefs grammar carries only node type 1`);
  if (typeof node.val0 !== 'boolean') throw Error(`Invalid ${label}.node.val0`);
  const existingEvents = existingState && Array.isArray(existingState.events) ? existingState.events : [];
  return {
    fields: kvToModel(state.kv && typeof state.kv === 'object' ? state.kv : {}, STATE_TYPES, `${label}.kv`),
    syncGlobal: u64ToDecimalString(sync.global === undefined ? 0n : sync.global, `${label}.sync.global`),
    dtt: dttKv.map((kv, i) => kvToModel(kv, DTT_TYPES, `${label}.dtt.kv[${i}]`)),
    nodeType,
    nodeFlag: node.val0,
    node: kvToModel(node.kv && typeof node.kv === 'object' ? node.kv : {}, NODE_TYPES, `${label}.node.kv`),
    events: Array.isArray(state.events) ? state.events.map((event, i) => {
      const pending = eventJsonToPending(event, `${label}.events[${i}]`);
      const existing = existingEvents.find(candidate => pendingEventsEqual(pending, candidate, arguments_));
      return pendingToModel(pending, arguments_, existing);
    }) : [],
  };
}

function defFullToDefinition(text, arguments_, existingDefinition) {
  const document = parseJson(text);
  if (!document || typeof document !== 'object' || Array.isArray(document)) throw Error('Invalid definition format');
  if (document['editor format'] !== 'DEF_FULL') throw Error('Invalid definition format');
  if (Number(document.version) !== VERSION) throw Error('Invalid definition format');
  if (!Array.isArray(document.states) || document.states.length < 1) throw Error('DEF_FULL must carry at least one state');
  if (!Array.isArray(document.groups) || document.groups.length) throw Error('Non-empty DEF_FULL groups are outside the ADefs grammar');
  const existingStates = existingDefinition && Array.isArray(existingDefinition.states) ? existingDefinition.states : [];
  const states = document.states.map((state, index) => {
    const kv = state && typeof state === 'object' && state.kv && typeof state.kv === 'object' ? state.kv : {};
    const name = kv[DEFINITION_NAME_KEY];
    const existing = typeof name === 'string' ? existingStates.find(candidate => candidate.fields && candidate.fields[DEFINITION_NAME_KEY] === name) : null;
    return stateJsonToModel(state, arguments_, `state[${index}]`, existing || null);
  });
  return { states };
}

function defFullName(text) {
  const document = parseJson(text);
  const state = Array.isArray(document && document.states) ? document.states[0] : null;
  const kv = state && state.kv;
  const name = kv ? kv[DEFINITION_NAME_KEY] : null;
  return typeof name === 'string' ? name : '';
}

function defEventToModel(text, arguments_) {
  const document = parseJson(text);
  if (!document || typeof document !== 'object' || Array.isArray(document)) throw Error('Invalid event format');
  if (document['editor format'] !== 'DEF_EVENT') throw Error('Invalid event format');
  if (Number(document.version) !== VERSION) throw Error('Invalid event format');
  return pendingToModel(eventJsonToPending(document, 'event'), arguments_, null);
}

// ---------------------------------------------------------------------------
// Injection
// ---------------------------------------------------------------------------

function encodeContainer(payload, codec, options) {
  return adefsFile.encode(payload, codec, options);
}

function decodeContainer(buffer, options) {
  return adefsFile.decode(buffer, options);
}

// Inject a DEF_FULL document into an existing .adefs buffer.  A definition
// with the same first-state name is replaced; otherwise the definition is
// appended.  Unrelated definitions are left untouched.
function injectDefFull(adefsBuffer, json, options = {}) {
  if (!Buffer.isBuffer(adefsBuffer)) throw Error('ADefs input must be a Buffer');
  const decoded = decodeContainer(adefsBuffer, options);
  const model = parsePayload(decoded.payload);
  const name = defFullName(json);
  const existing = model.definitions.find(candidate => definitionName(candidate) === name) || null;
  const definition = defFullToDefinition(json, model.arguments, existing);
  const index = existing ? model.definitions.indexOf(existing) : -1;
  if (index >= 0) model.definitions[index] = definition;
  else model.definitions.push(definition);
  const payload = serializePayload(model);
  const output = encodeContainer(payload, decoded.codec, options);
  return {
    output,
    codec: decoded.codec,
    replaced: index >= 0,
    definitionIndex: index >= 0 ? index : model.definitions.length - 1,
    definitions: model.definitions.length,
    arguments: model.arguments.length,
    payloadBytes: payload.length,
  };
}

// Inject a DEF_EVENT document into an existing .adefs buffer.  The event is
// appended to the targeted state (default: first state of the first
// definition).  The argument descriptors are resolved against the target
// catalogue, matching the app's behaviour.
function injectDefEvent(adefsBuffer, json, options = {}) {
  if (!Buffer.isBuffer(adefsBuffer)) throw Error('ADefs input must be a Buffer');
  const target = options.target || {};
  const decoded = decodeContainer(adefsBuffer, options);
  const model = parsePayload(decoded.payload);
  const event = defEventToModel(json, model.arguments);
  const definitionIndex = integerToNumber(target.definitionIndex ?? 0, 'target.definitionIndex', 0, model.definitions.length - 1);
  const definition = model.definitions[definitionIndex];
  if (!definition) throw Error(`Definition index ${definitionIndex} out of range`);
  const stateIndex = integerToNumber(target.stateIndex ?? 0, 'target.stateIndex', 0, definition.states.length - 1);
  const state = definition.states[stateIndex];
  if (!state) throw Error(`State index ${stateIndex} out of range`);
  state.events.push(event);
  const payload = serializePayload(model);
  const output = encodeContainer(payload, decoded.codec, options);
  return {
    output,
    codec: decoded.codec,
    definitionIndex,
    stateIndex,
    events: state.events.length,
    arguments: model.arguments.length,
    payloadBytes: payload.length,
  };
}

module.exports = {
  STATE_TYPES,
  NODE_TYPES,
  DTT_TYPES,
  DTT_TYPE,
  TOVR_TYPE,
  parseJson,
  stringifyJson,
  writeDefFull,
  writeDefEvent,
  injectDefFull,
  injectDefEvent,
  defFullToDefinition,
  defEventToModel,
  defFullName,
  definitionName,
};
