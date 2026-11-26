// Game ↔ Chat balance (Windows) in the Quick Access voice panel.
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
function load(file, extra = {}) {
  const context = {exports: {}, require: () => ({}), ...extra};
  vm.runInNewContext(compile(file), context);
  return context.exports;
}
const model = load('src/voicePanelModel.ts');
const palette = load('src/palette.ts');

function fixture({windows = true, status} = {}) {
  let cursor = 0;
  const slots = [], calls = [], effects = [], timers = [];
  const depsChanged = (a, b) => !a || !b || a.length !== b.length || a.some((v, i) => !Object.is(v, b[i]));
  const react = {
    useState: initial => { const i = cursor++; if (!(i in slots)) slots[i] = initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }]; },
    useRef: initial => { const i = cursor++; if (!(i in slots)) slots[i] = {current: initial}; return slots[i]; },
    useCallback: (fn, deps) => { const i = cursor++; if (!(i in slots) || depsChanged(slots[i].deps, deps)) slots[i] = {fn, deps};
      return slots[i].fn; },
    useEffect: (fn, deps) => { const i = cursor++; const prev = slots[i];
      if (!prev || depsChanged(prev.deps, deps)) { slots[i] = {deps}; effects.push(fn); } },
  };
  const api = {call: async (...args) => { calls.push(args);
    if (args[0] === 'get_voice_balance') return status;
    if (args[0] === 'set_voice_balance') return {ok: true, ...status, mix: args[1]};
  }};
  const context = {exports: {}, Fragment: 'fragment',
    setTimeout: (fn, ms) => { timers.push({fn, ms}); return timers.length; },
    clearTimeout: id => { if (timers[id - 1]) timers[id - 1].fn = null; },
    setInterval: () => 1, clearInterval: () => {},
    h: (type, props, ...children) => typeof type === 'function'
      ? type({...(props || {}), children}) : {type, props: props || {}, children},
    require: name => {
      if (name === '@decky/ui') return {SliderField: 'slider'};
      if (name === '@decky/api') return api;
      if (name === 'react') return react;
      if (name.includes('host')) return {useHost: () => ({onWindows: windows})};
      if (name.includes('i18n')) return {t: (key, vars) => vars ? key + JSON.stringify(vars) : key};
      if (name.includes('voicePanelModel')) return model;
      if (name.includes('palette')) return palette;
      throw Error(name);
    }};
  vm.runInNewContext(compile('src/components/VoiceBalance.tsx', true), context);
  const render = () => { cursor = 0; return context.exports.VoiceBalance({}); };
  const runEffects = () => effects.splice(0).forEach(fn => fn());
  const nodes = node => !node || typeof node !== 'object' ? [] : [node, ...node.children.flat(Infinity).flatMap(nodes)];
  const text = node => !node ? '' : typeof node !== 'object' ? String(node) : node.children.flat(Infinity).map(text).join('');
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const fire = () => timers.splice(0).forEach(t => t.fn && t.fn());
  return {render, runEffects, nodes, text, calls, flush, fire};
}

test('levels: centre is both at 100 %, each side lowers the other', () => {
  assert.deepEqual({...model.balanceLevels(50)}, {game: 100, chat: 100});
  assert.deepEqual({...model.balanceLevels(70)}, {game: 60, chat: 100});
  assert.deepEqual({...model.balanceLevels(30)}, {game: 100, chat: 60});
  assert.deepEqual({...model.balanceLevels(100)}, {game: 0, chat: 100});
  assert.equal(model.clampBalance('x'), 50);
  assert.equal(model.clampBalance(130), 100);
  assert.equal(model.balanceReasonKey('no-output'), 'voice_balance_unavailable_no_output');
  assert.equal(model.balanceReasonKey('com-unavailable'), 'voice_balance_unavailable_com_unavailable');
  assert.equal(model.balanceReasonKey('whatever'), 'voice_balance_unavailable');
});

test('nothing on Linux, where Steamcord keeps its own Chat Mix', () => {
  const f = fixture({windows: false, status: {available: true, mix: 50}});
  assert.equal(f.render(), null);
  assert.equal(f.calls.length, 0);
});

test('Windows without usable audio sessions: one line with the reason, no slider', async () => {
  const f = fixture({status: {available: false, reason: 'no-output', mix: 50}});
  assert.equal(f.render(), null, 'nothing until the backend answers');
  f.runEffects(); await f.flush();
  const tree = f.render();
  assert.ok(!f.nodes(tree).some(n => n.type === 'slider'));
  assert.equal(f.text(tree), 'voice_balance_unavailable_no_output');
});

test('slider starts at the saved balance and sends changes once, debounced', async () => {
  const f = fixture({status: {available: true, mix: 70, active: true, game_found: true}});
  f.render(); f.runEffects(); await f.flush();
  let slider = f.nodes(f.render()).find(n => n.type === 'slider');
  assert.equal(slider.props.value, 70);
  assert.equal(slider.props.min, 0);
  assert.equal(slider.props.max, 100);
  assert.equal(slider.props.label, 'voice_balance_title');
  assert.ok(f.text(slider.props.description).includes('{"game":60,"chat":100}'));
  assert.ok(!f.calls.some(c => c[0] === 'set_voice_balance'), 'reading never writes');
  slider.props.onChange(40); slider.props.onChange(25);
  f.fire();
  assert.deepEqual(f.calls.filter(c => c[0] === 'set_voice_balance'), [['set_voice_balance', 25]]);
  slider = f.nodes(f.render()).find(n => n.type === 'slider');
  assert.equal(slider.props.value, 25);
});

test('moved slider without game audio says so; centred it does not', async () => {
  const f = fixture({status: {available: true, mix: 80, active: false, game_found: false}});
  f.render(); f.runEffects(); await f.flush();
  assert.ok(f.text(f.render()).includes('voice_balance_no_game'));
  f.nodes(f.render()).find(n => n.type === 'slider').props.onChange(50);
  assert.ok(!f.text(f.render()).includes('voice_balance_no_game'));
});

test('the panel uses only the Core palette', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/VoiceBalance.tsx'), 'utf8');
  assert.deepEqual(src.match(/#[0-9a-fA-F]{3,6}\b/g), null, 'colours come from src/palette.ts');
  assert.ok(!/gold/i.test(src));
});
