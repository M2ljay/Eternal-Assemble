// Assemble 1.1.6 (Core 3.4.23, Vonn's TV photo of 3.4.22): the Quick Access title fits ("Assem..." with the Online pill
// beside it), and the remaining light blue-grey slabs are gone: the tabs, Servers | DMs, the list tools, the server
// rows, the account row and the expanded-view button. Their look is written by the controls stylesheet with !important
// (qamLookCss), so a stylesheet painting Steam's DialogButton can no longer win over their inline backgrounds.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const compile = file => ts.transpileModule(read(file), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}}).outputText;
const load = (file, modules = {}) => {
  const exports = {};
  vm.runInNewContext(compile(file), {exports, require: name => modules[name] ?? {}});
  return exports;
};
const between = (text, from, to) => {
  const start = text.indexOf(from);
  assert.ok(start >= 0, `missing ${from}`);
  const end = to ? text.indexOf(to, start + from.length) : text.length;
  return text.slice(start, end < 0 ? text.length : end);
};

const coreFocus = load('src/coreFocus.ts');
const style = load('src/focusStyle.ts', {'./coreFocus': coreFocus});
const SCOPE = 'html .assemble-core-controls.assemble-core-controls';
const css = style.qamLookCss(SCOPE);
const rules = css.split('}').filter(Boolean).map(r => r + '}');
const selectorOf = r => r.slice(0, r.indexOf('{'));
const find = (pattern) => rules.filter(r => pattern.test(selectorOf(r)));
const one = (pattern) => {
  const found = find(pattern);
  assert.equal(found.length, 1, `${pattern}: ${found.length} rules`);
  return found[0];
};
// Specificity (ids, classes + attributes + pseudo-classes, types) of a selector made only of html, classes, attributes,
// :is/:has (their most specific argument) and :not (its argument).
const specificity = (sel) => {
  let s = sel, cls = 0, types = 0;
  for (;;) {
    const m = /:(is|has|not)\(([^()]*)\)/.exec(s);
    if (!m) break;
    const args = m[2].split(',').map(a => specificity(a.trim()));
    const best = args.sort((a, b) => b[1] - a[1] || b[2] - a[2])[0];
    cls += best[1]; types += best[2];
    s = s.slice(0, m.index) + s.slice(m.index + m[0].length);
  }
  cls += (s.match(/\.[\w-]+/g) || []).length + (s.match(/\[[^\]]+\]/g) || []).length + (s.match(/:[\w-]+/g) || []).length;
  types += (s.match(/(^|\s)html\b/g) || []).length;
  return [0, cls, types];
};
const outranks = (a, b) => a[1] > b[1] || (a[1] === b[1] && a[2] > b[2]);

// ---- Title ----------------------------------------------------------------------------------------------------------

test('the Quick Access title is the mark and "Assemble" only: no status pill to squeeze it', () => {
  const index = read('src/index.tsx');
  const title = between(index, 'const AssembleTitle = () => (', '\n);\n');
  assert.match(title, /\{PLUGIN_NAME\}/);
  assert.doesNotMatch(title, /status|pill|Online|useSteamcordState|LIVE/i);
  assert.doesNotMatch(index, /data-assemble-status-pill|STATUS_PILL/);
  // The status stays readable just below: the dot on the name row, in its status colour.
  const user = between(index, 'const UserStatusButton', '// ── « En jeu »');
  assert.match(user, /background: cur\.color/);
});

// ---- The stylesheet: one look, above any DialogButton rule ------------------------------------------------------------

test('every rule is scoped, repeats its class four times and is !important; no ring, no glow', () => {
  for (const r of rules) {
    assert.ok(r.startsWith(SCOPE + ' '), r.slice(0, 90));
    assert.match(selectorOf(r), /(\.assemble-qam-[\w-]+){4}/);
    for (const decl of r.slice(r.indexOf('{') + 1, -1).split(/;(?![^(]*\))/)) assert.match(decl, /!important$/, decl);
    assert.doesNotMatch(r, /box-shadow:(?!none)|outline:(?!none)|brightness|translateY/);
  }
  // Steam's and Core's DialogButton rules are a few classes deep; ours start at six classes and html.
  for (const r of rules) assert.ok(outranks(specificity(selectorOf(r)), [0, 5, 1]), selectorOf(r));
});

test('focus outranks rest and the chosen state for every control', () => {
  for (const name of ['assemble-qam-tab', 'assemble-qam-segment', 'assemble-qam-tool', 'assemble-qam-bare', 'assemble-qam-row']) {
    const all = find(new RegExp(`(\\.${name}){4}(?![\\w-])`)).filter(r => !/:has\(/.test(selectorOf(r)));
    const focus = all.filter(r => /:is\(\.gpfocus,:focus-visible\)$/.test(selectorOf(r)));
    assert.equal(focus.length, 1, name);
    for (const r of all.filter(r => r !== focus[0])) {
      assert.ok(outranks(specificity(selectorOf(focus[0])), specificity(selectorOf(r))), `${name}: ${selectorOf(r)}`);
      assert.ok(rules.indexOf(focus[0]) > rules.indexOf(r), `${name}: focus comes after`);
    }
  }
});

test('tabs: text only at rest and focused; one crimson 28 x 3 line on the open or the focused tab', () => {
  const line = style.shortBackground('transparent', '#E0314A', 28);
  assert.equal(style.QAM_LOOK.tabLinePx, 28);
  const rest = one(/ (\.assemble-qam-tab){4}$/);
  assert.match(rest, /background:transparent!important/);
  const open = one(/assemble-qam-tab\[data-assemble-on="1"\]$/);
  assert.ok(open.includes(`background:${line}!important`));
  const focused = one(/(\.assemble-qam-tab){5}:is\(\.gpfocus,:focus-visible\)$/);
  assert.ok(focused.includes(`background:${line}!important`), 'the focused tab: the line, no plate');
  assert.doesNotMatch(focused, /#4B545D/);
  assert.match(line, /linear-gradient\(#E0314A, #E0314A\) 50% calc\(100% - 4px\) \/ 25px 3px no-repeat, transparent$/, '28 px with its round caps, 3 px tall');
  // While the row has the focus, the open tab gives its line to the focused one: never two lines.
  const handOver = one(/^.* (\.assemble-qam-tabs){4}:has\(:is\(\.gpfocus,:focus-visible\)\) (\.assemble-qam-tab){4}\[data-assemble-on="1"\]:not\(\.gpfocus\):not\(:focus-visible\)$/);
  assert.match(handOver, /background:transparent!important/);
  for (const r of find(/assemble-qam-tab(?!s)/)) assert.doesNotMatch(r, /#4B545D|rgba\(35, 40, 46/, 'no slab on a tab');
});

test('the tab component: QAM_TAB, never the plate, the same one-line rule inline', () => {
  const index = read('src/index.tsx');
  const tab = between(index, 'const TabBtn', 'const TabRow');
  assert.match(tab, /<BtnTab noFocusRing className=\{QAM_TAB\} data-assemble-on=\{active \? "1" : undefined\}/);
  assert.match(tab, /const marked = focused \|\| \(active && !rowFocused\);/);
  assert.match(tab, /shortHalo\(false, \{ marked, rest: "transparent", widthPx: QAM_LOOK\.tabLinePx \}\)/);
  assert.doesNotMatch(tab, /SHORT_CLASS|shortHalo\(focused/);
  const row = between(index, 'const TabRow', 'const WideBtn');
  assert.match(row, /className=\{QAM_TABS\}/);
  assert.match(row, /flow-children="row"/, 'one vertical stop, left and right move between the tabs');
  const body = between(index, 'const ContentBody = () => {', '// Panneau « Config »');
  assert.match(body, /rowFocused=\{TOP_TAB_IDS\.includes\(tabFocus as string\)\}/);
});

test('Servers | DMs: a subtle track, the chosen part tinted crimson, Core\'s compact focus', () => {
  assert.equal(style.QAM_LOOK.segmentTrack, 'rgba(255, 255, 255, 0.04)');
  assert.equal(style.QAM_LOOK.segmentOn, 'rgba(224, 49, 74, 0.16)');
  assert.match(one(/(\.assemble-qam-segments){4}$/), /background:rgba\(255, 255, 255, 0\.04\)!important/);
  assert.match(one(/(\.assemble-qam-segment){4}$/), /background:transparent!important/);
  assert.match(one(/(\.assemble-qam-segment){4}\[data-assemble-on="1"\]$/), /background:rgba\(224, 49, 74, 0\.16\)!important/);
  const focused = one(/(\.assemble-qam-segment){5}:is\(\.gpfocus,:focus-visible\)$/);
  assert.ok(focused.includes(`background:${style.shortBackground('#4B545D', '#E0314A', 22)}!important`));
  const index = read('src/index.tsx');
  const sw = between(index, 'const SEGMENT_TRACK', 'const TOP_TAB_IDS');
  assert.match(sw, /role="tablist" className=\{QAM_SEGMENTS\}/);
  assert.match(sw, /className=\{`\$\{QAM_SEGMENT\} \$\{SHORT_CLASS\}`\} role="tab" aria-selected=\{on\} data-assemble-on=\{on \? "1" : undefined\}/);
  assert.match(sw, /const SEGMENT_ON = QAM_LOOK\.segmentOn;/);
  assert.doesNotMatch(sw, /0\.22|0\.05\)/, 'the 1.1.5 slabs are gone');
});

test('list tools and the expanded-view button: compact gunmetal, Core\'s compact focus (the plate and the short line)', () => {
  assert.match(one(/(\.assemble-qam-tool){4}$/), /background:rgba\(35, 40, 46, 0\.44\)!important/);
  const focused = one(/(\.assemble-qam-tool){5}:is\(\.gpfocus,:focus-visible\)$/);
  assert.ok(focused.includes(`background:${style.shortBackground('#4B545D', '#E0314A', 18)}!important`));
  assert.match(one(/(\.assemble-qam-bare){4}$/), /background:transparent!important/);
  const browser = read('src/components/ChannelBrowser.tsx');
  const tiny = between(browser, 'export function TinyIconBtn', '\n}\n');
  assert.match(tiny, /<Btn noFocusRing className=\{`\$\{QAM_TOOL\} \$\{SHORT_CLASS\}`\}/);
  assert.match(browser, /export const TOOL_BUTTON_PX = 32;/);
  const index = read('src/index.tsx');
  const expand = between(index, 'const ExpandDiscordBtn', 'const UserStatusButton');
  assert.match(expand, /const s = px\(44\);/);
  assert.match(expand, /className=\{`\$\{QAM_TOOL\} \$\{SHORT_CLASS\}`\}/);
  const styled = read('src/components/Styled.tsx');
  assert.match(between(styled, 'export function MiniBtn', '\n}\n'), /className=\{`\$\{compact \? QAM_BARE : QAM_TOOL\} \$\{SHORT_CLASS\}`\}/);
});

test('rows: straight on the starfield over a hairline; focused, #4B545D with the 3 px crimson bar in the left gutter', () => {
  const rest = one(/(\.assemble-qam-row){4}$/);
  assert.ok(rest.includes(`background:${style.hairlineBackground()}!important`));
  assert.match(one(/(\.assemble-qam-row){4}\.assemble-qam-row-flat$/), /background:transparent!important/);
  assert.ok(one(/(\.assemble-qam-row){4}\[data-assemble-on="1"\]$/).includes(`background:${style.selectedRowBackground('transparent')}!important`));
  const focused = one(/(\.assemble-qam-row){5}:is\(\.gpfocus,:focus-visible\)$/);
  assert.match(focused, /linear-gradient\(#E0314A, #E0314A\) 6px 50% \/ 3px calc\(100% - 19px\) no-repeat, #4B545D!important/);
  assert.doesNotMatch(focused, /255, 255, 255, 0\.06/, 'the hairline hides under focus');
  const styled = read('src/components/Styled.tsx');
  const row = between(styled, 'export function RowBtn', '\n}\n');
  assert.match(row, /className=\{embedded \? `\$\{QAM_ROW\} \$\{QAM_ROW_FLAT\}` : QAM_ROW\}/);
  assert.match(row, /data-assemble-on=\{active \? "1" : undefined\}/);
});

test('the account row: compact (44 px), a flat row with Core\'s row focus, reachable with the D-pad', () => {
  const index = read('src/index.tsx');
  const user = between(index, 'const UserStatusButton', '// ── « En jeu »');
  assert.match(user, /<BtnTab noFocusRing className=\{`\$\{QAM_ROW\} \$\{QAM_ROW_FLAT\}`\}/);
  assert.match(user, /minHeight: px\(44\)/);
  assert.match(user, /onGamepadFocus=\{\(\) => setFocused\("name"\)\}/);
  assert.match(user, /\.\.\.listHalo\(focused === "name"\),/);
  assert.match(user, /<Focusable flow-children="row"/, 'right from the name reaches the expanded-view button');
  assert.match(user, /className=\{`\$\{QAM_TOOL\} \$\{SHORT_CLASS\}`\} data-assemble-on=\{selected \? "1" : undefined\}/, 'the status picker');
});

test('the stylesheet is part of the controls stylesheet, in the tree from the first render', () => {
  const styled = read('src/components/Styled.tsx');
  const sheet = between(styled, 'export function coreControlsCss', '\n}\n');
  assert.match(sheet, /qamLookCss\(S\),\r?\n\s*\]\.join\(""\);/);
  // Focus animates only once the user moves it: the stylesheet's no-transition rule covers these controls too.
  assert.match(sheet, /:not\(\[\$\{NAV_ATTRIBUTE\}\]\) \*\{\$\{imp\(\{ transition: "none" \}\)\}\}/);
  assert.doesNotMatch(css, /transition|animation/, 'no animation of its own');
});

test("green stays Discord's: nothing in the Quick Access look uses it", () => {
  assert.doesNotMatch(css, /3AD28A|58, 210, 138/i);
});

test('version 1.1.6 with its changelog section first, shipping with Core 3.4.23', () => {
  assert.equal(JSON.parse(read('package.json')).version, '1.1.6');
  assert.match(read('CHANGELOG.md'), /^# Changelog\r?\n\r?\n## 1\.1\.6\r?\n\r?\nShips with Core 3\.4\.23\./);
});
