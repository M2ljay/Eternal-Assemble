const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.join(__dirname, '..');
function compile(file, jsx) {
  const options = {module: ts.ModuleKind.CommonJS};
  if (jsx) Object.assign(options, {jsx: ts.JsxEmit.React, jsxFactory: 'h', jsxFragmentFactory: 'Fragment'});
  return ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {compilerOptions: options}).outputText;
}
function loadModel() {
  const context = {exports: {}, require: () => ({})};
  vm.runInNewContext(compile('src/voicePanelModel.ts'), context);
  return context.exports;
}
const model = loadModel();
// Core's focus standard (src/coreFocus.ts, a copy of Core's) and its inline-style form (src/focusStyle.ts).
function loadFocusStyle() {
  const coreFocus = {exports: {}};
  vm.runInNewContext(compile('src/coreFocus.ts'), {exports: coreFocus.exports, require: () => ({})});
  const context = {exports: {}, require: name => { if (name.includes('coreFocus')) return coreFocus.exports; throw Error(name); }};
  vm.runInNewContext(compile('src/focusStyle.ts'), context);
  return context.exports;
}
const focusStyle = loadFocusStyle();

// Renders function components inline, in tree order, with slot-indexed hooks
// so a re-render reuses state, refs and memoized callbacks.
function fixture(state, {responses = {}, deferred = false} = {}) {
  let cursor = 0, resolve;
  const slots = [], calls = [], effects = [], memoized = new Set(), listeners = new Map(), renders = [];
  const promise = deferred ? new Promise(r => { resolve = r; }) : Promise.resolve();
  const depsChanged = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = {current: initial}; return slots[i]; },
    useCallback: (fn, deps) => { const i = cursor++; if (!(i in slots) || depsChanged(slots[i].deps, deps)) slots[i] = {fn, deps};
      return slots[i].fn; },
    useEffect: (fn, deps) => { const i = cursor++; const prev = slots[i];
      if (!prev || depsChanged(prev.deps, deps)) { slots[i] = {deps}; effects.push(fn); } },
    // Records the props each memoized component gets, to check what React.memo would skip.
    memo: fn => { memoized.add(fn); return props => { renders.push({name: fn.name, props}); return fn(props); }; },
  };
  const api = {
    call: async (...args) => { calls.push(args); await promise; if (state.fail) throw Error('fixture');
      return typeof responses[args[0]] === 'function' ? responses[args[0]](...args.slice(1)) : responses[args[0]]; },
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: name => listeners.delete(name),
  };
  const timers = [];
  const context = {exports: {}, Fragment: 'fragment', setTimeout: fn => { timers.push(fn); return timers.length; },
    h: (type, props, ...children) => typeof type === 'function'
      ? type({...(props || {}), children}) : {type, props: props || {}, children},
    require: name => {
      if (name === '@decky/ui') return {DialogButton: 'button', Focusable: 'group', SliderField: 'slider'};
      if (name === '@decky/api') return api;
      if (name === 'react') return react;
      if (name.includes('useSteamcordState')) return {useSteamcordState: () => state};
      if (name.includes('i18n')) return {t: (key, vars) => vars ? key + JSON.stringify(vars) : key};
      if (name.includes('voicePanelModel')) return model;
      if (name.includes('VoiceBalance')) return {VoiceBalance: () => null};
      if (name.includes('focusStyle')) return focusStyle;
      if (name.includes('goLive')) return {askKeepGameAudio: async () => { calls.push(['askKeepGameAudio']); }, GO_LIVE_COOLDOWN_MS: {start: 2500, stop: 6000}};
      if (name.startsWith('react-icons')) return new Proxy({}, {get: (_, key) => String(key)});
      throw Error(name);
    }};
  vm.runInNewContext(compile('src/components/VoicePanel.tsx', true), context);
  const render = props => { cursor = 0; return context.exports.VoicePanel(props || {}); };
  const runEffects = () => effects.splice(0).forEach(fn => fn());
  const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...node.children.flat(Infinity).flatMap(nodes)];
  const text = node => !node ? '' : typeof node !== 'object' ? String(node) : node.children.flat(Infinity).map(text).join('');
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  return {render, runEffects, nodes, text, calls, memoized, listeners, renders, flush, timers, resolve: () => resolve?.()};
}

const call = (users, extra = {}) => ({me: {id: '1', is_muted: false, is_deafened: false, ...extra.me},
  vc: {channel_id: '500', channel_name: 'Lobby', guild_name: 'Aincrad', users, ...extra.vc}});
const user = (id, name, flags = {}) => ({id, username: name, self_muted: false, server_muted: false,
  self_deafened: false, server_deafened: false, is_speaking: false, ...flags});

// ── Model ──

test('no channel gives the empty model', () => {
  assert.equal(model.deriveVoicePanel({me: {id: '1'}}).inCall, false);
  assert.equal(model.deriveVoicePanel(undefined).members.length, 0);
});

test('members keep split self and server flags, self first, stable order while speaking', () => {
  const m = model.deriveVoicePanel(call([user('3', 'zed', {is_speaking: true}), user('2', 'Amy', {server_muted: true}),
    user('1', 'me', {server_deafened: true}), user('2', 'Amy')]));
  assert.deepEqual(Array.from(m.members, x => x.id), ['1', '2', '3'], 'self first, then name, duplicates dropped');
  assert.equal(m.members[1].serverMuted, true);
  assert.equal(m.members[1].selfMuted, false);
  assert.equal(m.serverDeafened, true, 'own server deafen comes from the own row');
  assert.equal(m.privateCall, false);
  const quiet = model.deriveVoicePanel(call([user('3', 'zed'), user('2', 'Amy'), user('1', 'me')]));
  assert.deepEqual(Array.from(quiet.members, x => x.id), Array.from(m.members, x => x.id));
});

test('own mute and deafen buttons read the media engine flags', () => {
  const m = model.deriveVoicePanel(call([user('1', 'me', {server_muted: true})], {me: {is_muted: true}}));
  assert.equal(m.selfMuted, true);
  assert.equal(m.serverMuted, true);
  assert.equal(m.selfDeafened, false);
});

test('older backends without split flags count as self mute, never as server mute', () => {
  const m = model.deriveVoicePanel(call([{id: '2', username: 'old', is_muted: true, is_deafened: true}]));
  assert.equal(m.members[0].selfMuted, true);
  assert.equal(m.members[0].serverMuted, false);
  assert.equal(m.members[0].selfDeafened, true);
});

test('private call has no server and prefers display names', () => {
  const m = model.deriveVoicePanel({me: {id: '1'}, vc: {channel_id: '9', users: [{id: '2', username: 'u', global_name: 'Angel'}]}});
  assert.equal(m.privateCall, true);
  assert.equal(m.members[0].name, 'Angel');
});

test('member status: deafened before muted, server before self, speaking last', () => {
  const base = {speaking: true, selfMuted: false, serverMuted: false, selfDeafened: false, serverDeafened: false};
  assert.equal(model.memberStatus({...base, selfMuted: true, serverDeafened: true}), 'server_deafened');
  assert.equal(model.memberStatus({...base, selfDeafened: true, serverMuted: true}), 'deafened');
  assert.equal(model.memberStatus({...base, serverMuted: true, selfMuted: true}), 'server_muted');
  assert.equal(model.memberStatus({...base, selfMuted: true}), 'muted');
  assert.equal(model.memberStatus(base), 'speaking');
  assert.equal(model.memberStatus({...base, speaking: false}), 'idle');
});

test('join targets drop the current channel, bad ids and duplicates, and are capped', () => {
  const rows = [{channel_id: '1'}, {channel_id: '2'}, {channel_id: 'x'}, {channel_id: '1'}, {channel_id: '3'}, {channel_id: '4'}];
  assert.deepEqual(Array.from(model.joinTargets(rows, '2'), r => r.channel_id), ['1', '3', '4']);
  assert.deepEqual(Array.from(model.joinTargets(rows, null, 2), r => r.channel_id), ['1', '2']);
  assert.equal(model.joinTargets({channels: rows}, null).length, 0);
});

// ── Panel ──

test('voice controls only exist in a confirmed active channel unless the idle card is asked for', () => {
  assert.equal(fixture({me: {}}).render(), null);
});

test('voice strip keeps explicit labels and confirmed Discord state while command is pending', async () => {
  const state = {vc: {channel_id: 'fixture', channel_name: 'A long channel name'}, me: {is_muted: false}};
  const f = fixture(state, {deferred: true});
  const buttons = f.nodes(f.render()).filter(n => n.type === 'button');
  assert.deepEqual(buttons.map(n => n.props['aria-label']), ['voice_mute', 'voice_deafen', 'voice_live', 'voice_leave']);
  const command = buttons[0].props.onClick();
  buttons[0].props.onClick();
  assert.deepEqual(f.calls, [['toggle_mute']]);
  assert.equal(state.me.is_muted, false);
  assert.ok(f.nodes(f.render()).filter(n => n.type === 'button').every(n => n.props.disabled));
  f.resolve(); await command; await f.flush();
  state.me.is_muted = true;
  const mute = f.nodes(f.render()).find(n => n.type === 'button');
  assert.equal(mute.props['aria-label'], 'voice_unmute');
  assert.equal(mute.props['aria-pressed'], true);
});

test('failed action reports error without claiming the call changed', async () => {
  const state = {vc: {channel_id: 'fixture'}, me: {}, fail: true};
  const f = fixture(state);
  f.nodes(f.render()).find(n => n.type === 'button').props.onClick();
  await f.flush();
  assert.ok(f.nodes(f.render()).some(n => n.props.role === 'alert'));
  assert.equal(state.vc.channel_id, 'fixture');
});

test('channel, server and every member with self and server state are visible at a glance', () => {
  const f = fixture(call([user('1', 'me'), user('2', 'Kirito', {is_speaking: true}), user('3', 'Asuna', {server_muted: true}),
    user('4', 'Klein', {self_deafened: true})]));
  const tree = f.render();
  const all = f.text(tree);
  assert.ok(all.includes('Lobby') && all.includes('Aincrad'));
  assert.ok(all.includes('voice_members_count{"count":4}'));
  const rows = f.nodes(tree).filter(n => n.type === 'li');
  assert.deepEqual(rows.map(r => f.text(r).split(' · ')[0].replace(/voice_status_.*/, '')), ['me', 'Asuna', 'Kirito', 'Klein']);
  assert.ok(f.text(rows[1]).includes('voice_status_server_muted'));
  assert.ok(f.text(rows[3]).includes('voice_status_deafened'));
  assert.ok(!f.text(rows[2]).includes('voice_status_speaking'), 'speaking is the dot, not a label');
  assert.equal(f.nodes(rows[0]).filter(n => n.type === 'button').length, 0, 'own row is not a control');
  assert.equal(f.nodes(rows[1]).filter(n => n.type === 'button').length, 1);
});

test('a server mute on yourself is explained, not offered as a toggle', () => {
  const f = fixture(call([user('1', 'me', {server_muted: true})]));
  const tree = f.render();
  assert.ok(f.nodes(tree).some(n => n.props.role === 'status' && f.text(n) === 'voice_server_muted_note'));
  assert.equal(f.nodes(tree).find(n => n.type === 'button').props['aria-label'], 'voice_mute');
});

test('speaking flicker re-renders only the speaking row, without adding or removing nodes', () => {
  const state = call([user('1', 'me'), user('2', 'Kirito'), user('3', 'Asuna')]);
  const f = fixture(state);
  const rowOf = (tree, i) => f.nodes(tree).filter(n => n.type === 'li')[i];
  const first = f.render();
  const before = f.renders.splice(0);
  state.vc.users[1].is_speaking = true;
  const second = f.render();
  const after = f.renders.splice(0);
  assert.equal(f.memoized.size, 3, 'panel, control buttons and member rows are memoized');
  const changed = after.filter((r, i) => r.name !== 'VoicePanel' && Object.keys(r.props).some(k => k !== 'children'
    && !Object.is(r.props[k], before[i].props[k])));
  assert.deepEqual(changed.map(r => r.props.id), ['2'], 'React.memo skips every other button and row');
  assert.deepEqual(Object.keys(changed[0].props).filter(k => k !== 'children'
    && !Object.is(changed[0].props[k], before.find(r => r.props.id === '2').props[k])).sort(), ['speaking', 'status']);
  assert.equal(f.nodes(rowOf(first, 1)).length, f.nodes(rowOf(second, 1)).length, 'no node added or removed');
});

test('selecting a member opens their volume, read from and written to the voice engine', async () => {
  const f = fixture(call([user('1', 'me'), user('2', 'Kirito')]), {responses: {get_user_volume: 140}});
  f.render(); f.runEffects();
  f.nodes(f.render()).filter(n => n.type === 'li')[1].children.flat(Infinity).find(n => n.type === 'button').props.onClick();
  let slider = f.nodes(f.render()).find(n => n.type === 'slider');
  assert.ok(slider, 'volume slider shown');
  assert.equal(slider.props.disabled, true, 'disabled until the engine answers');
  f.runEffects(); await f.flush();
  slider = f.nodes(f.render()).find(n => n.type === 'slider');
  assert.equal(slider.props.value, 140);
  assert.deepEqual(f.calls.find(c => c[0] === 'get_user_volume'), ['get_user_volume', '2', 'default']);
  slider.props.onChange(60);
  assert.deepEqual(f.calls.at(-1), ['set_user_volume', '2', 60, 'default']);
  assert.equal(f.nodes(f.render()).find(n => n.type === 'slider').props.value, 60);
  f.nodes(f.render()).filter(n => n.type === 'li')[1].children.flat(Infinity).find(n => n.type === 'button').props.onClick();
  assert.ok(!f.nodes(f.render()).some(n => n.type === 'slider'), 'second press closes it');
});

test('not in a channel: clear message and recent channels to join, newest first', async () => {
  const state = {me: {id: '1'}, vc: null};
  const f = fixture(state, {responses: {get_recent_voice_channels: {ok: true, channels: [
    {channel_id: '10', guild_id: '7', channel_name: 'Lobby', guild_name: 'Aincrad'},
    {channel_id: '11', guild_id: '7', channel_name: 'Raid', guild_name: 'Aincrad'}]}, join_recent_voice_channel: {ok: true}}});
  let tree = f.render({idle: true});
  assert.ok(f.text(tree).includes('voice_not_in_channel'));
  assert.ok(f.text(tree).includes('voice_pick_channel'), 'hint before recents load');
  f.runEffects(); await f.flush();
  assert.ok(f.listeners.has('voice_recents_changed'));
  tree = f.render({idle: true});
  const joins = f.nodes(tree).filter(n => n.type === 'button');
  assert.deepEqual(joins.map(n => n.props['aria-label']), ['voice_join_last, Lobby · Aincrad', 'Raid, Aincrad']);
  joins[0].props.onClick(); await f.flush();
  assert.deepEqual(f.calls.at(-1), ['join_recent_voice_channel', '10']);
  assert.ok(!f.nodes(f.render({idle: true})).some(n => n.props.role === 'alert'));
});

test('a refused join is reported', async () => {
  const f = fixture({me: {id: '1'}}, {responses: {get_recent_voice_channels: {ok: true, channels: [
    {channel_id: '10', guild_id: '7', channel_name: 'Lobby', guild_name: 'Aincrad'}]},
    join_recent_voice_channel: {ok: false, error: 'voice_recent_unknown'}}});
  f.render({idle: true}); f.runEffects(); await f.flush();
  f.nodes(f.render({idle: true})).find(n => n.type === 'button').props.onClick(); await f.flush();
  const alert = f.nodes(f.render({idle: true})).find(n => n.props.role === 'alert');
  assert.equal(f.text(alert), 'voice_join_failed');
});

// Assemble 1.1.5 (Gemini's Z35 spec): the live voice strip has Mic, Deaf, Live and End; Live starts or stops Go Live
// with the call view's cooldown, and stopping asks about game audio as the call view's button does.
test('Live in the strip starts Go Live, then stops it and asks about game audio; held off by the cooldown', async () => {
  const state = call([user('1', 'me')]);
  const f = fixture(state);
  const live = () => f.nodes(f.render()).filter(n => n.type === 'button').find(n => /voice_live/.test(n.props['aria-label']));
  assert.equal(live().props['aria-label'], 'voice_live');
  assert.equal(live().props['aria-pressed'], false);
  live().props.onClick();
  await f.flush();
  assert.deepEqual(f.calls.at(-1), ['go_live']);
  assert.equal(live().props.disabled, true, 'cooldown after starting');
  assert.equal(f.timers.length, 1);
  f.timers.shift()();
  state.me.is_live = true;
  assert.equal(live().props['aria-label'], 'voice_live_stop');
  assert.equal(live().props['aria-pressed'], true);
  live().props.onClick();
  await f.flush();
  assert.deepEqual(f.calls.slice(-2), [['stop_go_live'], ['askKeepGameAudio']]);
});

test('the strip: translucent gunmetal edged in green, members below it on the starfield, no opaque slab', () => {
  const f = fixture(call([user('1', 'me'), user('2', 'Kirito', {is_speaking: true})]));
  const tree = f.render();
  const strip = f.nodes(tree).find(n => n.type === 'div' && n.props.style?.background === 'rgba(35, 40, 46, 0.44)');
  assert.ok(strip, 'the strip card');
  assert.equal(strip.props.style.border, '1px solid rgba(58, 210, 138, 0.25)');
  assert.equal(f.nodes(strip).filter(n => n.type === 'li').length, 0, 'members are not inside the card');
  assert.deepEqual(f.nodes(strip).filter(n => n.type === 'button').map(n => n.props['aria-label']), ['voice_mute', 'voice_deafen', 'voice_live', 'voice_leave']);
  const rows = f.nodes(tree).filter(n => n.type === 'li');
  assert.equal(rows.length, 2);
  const row = f.nodes(rows[1]).find(n => n.type === 'button');
  assert.match(row.props.style.background, /^linear-gradient\(rgba\(255, 255, 255, 0\.06\)/, 'a hairline row');
  const dot = f.nodes(rows[1]).find(n => n.type === 'span' && n.props['aria-hidden'] === 'true' && n.props.style?.width === 10);
  assert.equal(dot.props.style.background, '#3AD28A', "speaking is Discord's green");
  assert.doesNotMatch(JSON.stringify(tree, (k, v) => (k === 'children' && Array.isArray(v) ? v : v)), /#1A1D21|#2A2F36/);
});
