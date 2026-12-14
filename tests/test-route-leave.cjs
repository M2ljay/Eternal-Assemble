// 3.4.24 P0 #5: the expanded view (div.assemble-core-frame) must not stay over
// another page once Steam navigates away from the one it opened over.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const ts = require('typescript');
const root = path.join(__dirname, '..');
const load = (file) => {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const context = {exports: {}, require: () => ({}), setInterval, clearInterval};
  vm.runInNewContext(ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText, context);
  return context.exports;
};
const {watchRouteLeave, normalizeRoute} = load('src/routeLeave.ts');

function harness(start) {
  let current = start, tick = null, cleared = 0, listener = null, unlistened = 0;
  const left = [];
  const opts = {
    read: () => current,
    setInterval: (fn) => { tick = fn; return 7; },
    clearInterval: (id) => { assert.equal(id, 7); cleared++; },
    history: {listen: (cb) => { listener = cb; return () => { unlistened++; }; }},
  };
  const stop = watchRouteLeave((p) => left.push(p), opts);
  return {
    go(p) { current = p; }, tick: () => tick && tick(), fire: () => listener && listener(),
    left, stop, get cleared() { return cleared; }, get unlistened() { return unlistened; },
  };
}

test('a route change closes the view once and stops watching', () => {
  const h = harness('/library/home');
  h.tick(); assert.deepEqual(h.left, []);
  h.go('/the-collector/console/ps2'); h.fire();
  assert.deepEqual(h.left, ['/the-collector/console/ps2']);
  assert.equal(h.cleared, 1); assert.equal(h.unlistened, 1);
  h.go('/store'); h.fire(); h.tick();
  assert.deepEqual(h.left, ['/the-collector/console/ps2']);
});

test('polling catches a change when Steam history has no listen()', () => {
  let current = '/library/home', tick;
  const left = [];
  watchRouteLeave((p) => left.push(p), {read: () => current, history: {}, setInterval: (fn) => { tick = fn; return 1; }, clearInterval() {}});
  tick(); assert.deepEqual(left, []);
  current = '/store'; tick();
  assert.deepEqual(left, ['/store']);
});

test('the /discord opener route is not the page the view opened over', () => {
  const h = harness('/discord');
  h.tick(); assert.deepEqual(h.left, []);
  h.go('/library/app/730'); h.tick(); assert.deepEqual(h.left, []);
  h.go('/discord'); h.tick(); assert.deepEqual(h.left, []);
  h.go('/library/app/730'); h.tick(); assert.deepEqual(h.left, []);
  h.go('/store'); h.tick(); assert.deepEqual(h.left, ['/store']);
});

test('an unreadable route never closes the view, and a trailing slash or query is the same page', () => {
  const h = harness(undefined);
  h.tick(); h.go('/library/home'); h.tick();
  h.go(undefined); h.tick(); h.go('/library/home/'); h.tick(); h.go('/library/home?x=1'); h.tick();
  assert.deepEqual(h.left, []);
  assert.equal(normalizeRoute('/'), '/');
  assert.equal(normalizeRoute(''), undefined);
});

test('a throwing reader or history is ignored', () => {
  let tick; const left = [];
  watchRouteLeave((p) => left.push(p), {read: () => { throw new Error('gone'); }, history: {listen() { throw new Error('x'); }},
    setInterval: (fn) => { tick = fn; return 1; }, clearInterval() {}});
  tick(); assert.deepEqual(left, []);
});

test('closing the view by hand stops the watch', () => {
  const h = harness('/library/home');
  h.stop(); h.stop();
  assert.equal(h.cleared, 1);
  h.go('/store'); h.tick(); h.fire();
  assert.deepEqual(h.left, []);
});

test('openExpandedView wires the watch to modal.Close and stops it when the view closes', () => {
  const src = fs.readFileSync(path.join(root, 'src/index.tsx'), 'utf8');
  const open = src.slice(src.indexOf('const openExpandedView'), src.indexOf('// Play Retro Games Club'));
  assert.match(open, /stopRouteWatch = watchRouteLeave\(\(\) => \{ try \{ modal\.Close\(\); \} catch \{\} \}/);
  assert.match(open, /onClosed=\{\(\) => \{ unwatch\(\); stopRouteWatch\(\);/);
});

test('version 1.1.9 with its changelog section first, shipping with Core 3.5.5', () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '1.1.9');
  assert.match(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'), /^# Changelog\r?\n\r?\n## 1\.1\.9\r?\n\r?\nShips with Core 3\.5\.5 \(Mark V\)\./);
});
