// Assemble 1.1.8 (Core 3.4.25 AF1): no relational selector in any stylesheet Assemble injects. Core's 3.4.24 tour
// measured them costing Steam's Library long tasks (466 ms/s); Core and the other family plugins replaced theirs with
// marks they write themselves. Here: the hairline rows and the Quick Access tab row key off gpfocuswithin, the class
// Steam itself writes on a Focusable holding the focus (tour 3.4.24 core-ui-snapshot: `amTabs Panel Focusable
// gpfocuswithin`, another plugin's Focusable in Quick Access), and the settings gaps off data-sc-ctl / data-sc-note,
// which settingsGaps.ts writes.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const load = (file, modules = {}) => {
  const exports = {};
  const js = ts.transpileModule(read(file), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}}).outputText;
  vm.runInNewContext(js, {exports, require: name => modules[name] ?? {}});
  return exports;
};
const RELATIONAL = new RegExp(':' + 'has\\(');

test('no source file under src/ holds a relational selector, comments included', () => {
  const walk = dir => fs.readdirSync(dir).flatMap(n => {
    const p = path.join(dir, n);
    return fs.statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|css)$/.test(n) ? [p] : [];
  });
  const files = walk(path.join(root, 'src'));
  assert.ok(files.length > 30);
  assert.deepEqual(files.filter(f => RELATIONAL.test(fs.readFileSync(f, 'utf8'))).map(f => path.relative(root, f)), []);
});

test("the Quick Access tab row hands the open tab's line over on Steam's gpfocuswithin", () => {
  const coreFocus = load('src/coreFocus.ts');
  const style = load('src/focusStyle.ts', {'./coreFocus': coreFocus});
  const css = style.qamLookCss('html .assemble-core-controls.assemble-core-controls');
  assert.doesNotMatch(css, RELATIONAL);
  assert.match(css, /(\.assemble-qam-tabs){4}:is\(\.gpfocuswithin,:focus-within\) (\.assemble-qam-tab){4}\[data-assemble-on="1"\]:not\(\.gpfocus\):not\(:focus-visible\)\{background:transparent!important\}/);
  // The row is a Focusable, which is what earns it Steam's gpfocuswithin.
  assert.match(read('src/index.tsx'), /const TabRow = \(\{ children \}: any\) => \(\r?\n\s*<Focusable\r?\n\s*flow-children="row"\r?\n\s*className=\{QAM_TABS\}/);
});

test('hairline rows hide their line on gpfocuswithin, and every hairline row is a Focusable', () => {
  assert.match(read('src/components/Styled.tsx'), /`\$\{S\} \.\$\{HAIRLINE_CLASS\}:is\(\.gpfocuswithin,:focus-within\)\{\$\{imp\(\{ background: "transparent" \}\)\}\}`/);
  for (const file of ['src/components/DiscordExpanded.tsx', 'src/components/TextChat.tsx', 'src/components/FriendsHub.tsx']) {
    const src = read(file);
    const uses = src.match(/<[A-Za-z]+[^>]*className=\{HAIRLINE_CLASS\}/g) ?? [];
    assert.ok(uses.length > 0, file);
    for (const u of uses) assert.match(u, /^<Focusable /, `${file}: ${u.slice(0, 60)}`);
  }
});

class El {
  constructor(tag, attrs = {}, kids = []) { this.tagName = tag.toUpperCase(); this.attrs = {...attrs}; this.children = kids; this.writes = 0; }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  setAttribute(n, v) { this.attrs[n] = String(v); this.writes++; }
  removeAttribute(n) { delete this.attrs[n]; this.writes++; }
  all() { return this.children.flatMap(c => [c, ...c.all()]); }
  querySelector(sel) {
    return this.all().find(e => e.tagName === 'BUTTON' || e.tagName === 'INPUT' || String(e.attrs.class ?? '').split(' ').includes('Focusable')) ?? null;
  }
}

test('settings rows: controls and notes are marked by Assemble, and the gaps key off the marks', () => {
  const gaps = load('src/settingsGaps.ts');
  assert.doesNotMatch(gaps.SETTINGS_GAPS, RELATIONAL);
  assert.equal(gaps.SETTINGS_GAPS.replace(/\r\n/g, '\n'), '.sc-settings > [data-sc-ctl] + [data-sc-ctl],\n.sc-settings > [data-sc-ctl] + [data-sc-note] + [data-sc-ctl] { margin-top: 8px; }');
  const toggle = new El('div', {}, [new El('div', {class: 'Panel Focusable'})]);
  const note = new El('div', {}, [new El('div', {style: 'font-size: 11px; opacity: 0.6;'})]);
  const label = new El('div', {}, [new El('div', {style: 'font-size: 12px;'})]);
  const field = new El('div', {}, [new El('input')]);
  const rule = new El('hr');
  const settings = new El('div', {class: 'sc-settings'}, [toggle, note, label, field, rule]);
  gaps.markSettingsRows(settings);
  const marks = settings.children.map(e => [e.getAttribute('data-sc-ctl'), e.getAttribute('data-sc-note')]);
  assert.deepEqual(marks, [['1', null], [null, '1'], [null, null], ['1', null], [null, null]]);
  // A second pass with nothing changed writes nothing.
  const before = settings.children.map(e => e.writes);
  gaps.markSettingsRows(settings);
  assert.deepEqual(settings.children.map(e => e.writes), before);
  // A row that gains a control is re-marked.
  label.children.push(new El('button'));
  gaps.markSettingsRows(settings);
  assert.equal(label.getAttribute('data-sc-ctl'), '1');
});

test('settings marks: before the first paint, then only when rows change (childList, never attributes)', () => {
  const index = read('src/index.tsx');
  const root = index.slice(index.indexOf('const SettingsRoot'), index.indexOf('// #86'));
  assert.match(root, /useLayoutEffect\(/);
  assert.match(root, /markSettingsRows\(root as any\);/);
  assert.match(root, /observer\.observe\(root, \{ childList: true, subtree: true \}\);/);
  assert.match(root, /return \(\) => observer\.disconnect\(\);/);
  assert.doesNotMatch(root, /attributes|setInterval|requestAnimationFrame|getBoundingClientRect|getComputedStyle/);
  assert.match(index, /<SettingsRoot>\r?\n\s*<TabRow>/);
});
