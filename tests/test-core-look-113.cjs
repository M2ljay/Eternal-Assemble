// Assemble 1.1.3 (Core's 3.4.15 queue, items 13 and 23): the expanded Discord view gets the rounded look, its page
// title follows the tab rule, and compact controls take a short crimson line underneath (never a left bar).
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const compile = file => ts.transpileModule(read(file), {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText;
const coreFocus = {exports: {}};
vm.runInNewContext(compile('src/coreFocus.ts'), {exports: coreFocus.exports, require: () => ({})});
const style = {exports: {}};
vm.runInNewContext(compile('src/focusStyle.ts'), {exports: style.exports, require: () => coreFocus.exports});
const {shortHalo, shortBackground, shortLineLayers, selectedRowBackground, SHORT_LINE, CONTROL_RADIUS, SHORT_CLASS} = style.exports;

test('the short line: 28 by 3 px, centred, 4 px up from the bottom, rounded ends', () => {
  assert.deepEqual({...SHORT_LINE}, {widthPx: 28, heightPx: 3, bottomPx: 4});
  assert.equal(CONTROL_RADIUS, 9);
  const [left, right, bar] = shortLineLayers();
  assert.match(bar, /^linear-gradient\(#E0314A, #E0314A\) 50% calc\(100% - 4px\) \/ 25px 3px no-repeat$/);
  assert.match(left, /circle at calc\(50% - 12.5px\) calc\(100% - 5.5px\), #E0314A 1.5px/);
  assert.match(right, /circle at calc\(50% \+ 12.5px\) calc\(100% - 5.5px\), #E0314A 1.5px/);
  assert.match(shortBackground(), /, #4B545D$/);
  assert.match(shortLineLayers('#E0314A', 14)[2], /\/ 11px 3px no-repeat$/);
});

test('shortHalo: one line at most, whatever the state', () => {
  const idle = shortHalo(false, {rest: '#2A2F36'});
  assert.equal(idle.background, '#2A2F36');
  assert.equal(idle.boxShadow, 'none');
  const focused = shortHalo(true, {rest: '#2A2F36'});
  assert.equal(focused.background, shortBackground('#4B545D', '#E0314A'));
  assert.equal(focused.color, '#FFFFFF');
  const open = shortHalo(false, {marked: true, rest: 'transparent'});
  assert.equal(open.background, shortBackground('transparent', '#E0314A'));
  const openFocused = shortHalo(true, {marked: true, rest: 'transparent'});
  assert.equal(openFocused.background, focused.background, 'focused and open: the plate and its one line');
  const filled = shortHalo(true, {filled: '#E0314A'});
  assert.equal(filled.background, shortBackground('#E0314A', '#FFFFFF'), 'a crimson control keeps its fill and takes a white line');
  for (const s of [idle, focused, open, filled]) {
    assert.equal(s.transform, 'none'); assert.equal(s.filter, 'none');
    assert.doesNotMatch(String(s.background ?? ''), /6px 50% \/ 3px/, 'never the left bar');
  }
});

test('compact controls in Quick Access take the short line and carry the class that keeps it', () => {
  const index = read('src/index.tsx');
  const expand = index.slice(index.indexOf('const ExpandDiscordBtn'), index.indexOf('const UserStatusButton'));
  assert.match(expand, /<BtnTab noFocusRing className=\{`\$\{QAM_TOOL\} \$\{SHORT_CLASS\}`\}/);
  assert.match(expand, /onGamepadFocus=\{\(\) => setFocused\(true\)\}/);
  assert.doesNotMatch(expand, /focusHalo|listHalo/);
  const tab = index.slice(index.indexOf('const TabBtn'), index.indexOf('const TabRow'));
  // 1.1.6: a tab is text only, focused too: it carries QAM_TAB, never SHORT_CLASS (whose focus is the grey plate).
  assert.match(tab, /className=\{QAM_TAB\}/);
  assert.doesNotMatch(tab, /SHORT_CLASS/);
  assert.doesNotMatch(tab, /inset 0 -/, 'no second, full-width open-tab line');
  const tabRow = index.slice(index.indexOf('const TabRow'), index.indexOf('const WideBtn'));
  assert.doesNotMatch(tabRow, /borderBottom/);
  const statuses = index.slice(index.indexOf('STATUSES.map((s) =>'), index.indexOf('// ── « En jeu »'));
  assert.match(statuses, /shortHalo\(isF, \{ marked: selected/);
  assert.doesNotMatch(statuses, /inset 0 -/);
  const browser = read('src/components/ChannelBrowser.tsx');
  assert.match(browser.slice(browser.indexOf('export function TinyIconBtn')), /const halo = shortHalo\(focused/);
  const voice = read('src/components/VoicePanel.tsx');
  assert.match(voice, /\.\.\.shortHalo\(focused, \{ filled: active \? CRIMSON : undefined/);
  assert.match(voice, /const panelStyle = \{ margin: "10px 0 6px", padding: "10px 10px 8px", borderRadius: 10,/, 'the voice strip is rounded (1.1.5: translucent, test-core-look-115.cjs)');
  assert.doesNotMatch(voice, /borderLeft: `3px solid/, 'no square stripes on rounded rows');
});

test("the class's stylesheet outranks another stylesheet's row focus on a compact control", () => {
  const styled = read('src/components/Styled.tsx');
  assert.equal(SHORT_CLASS, 'assemble-short');
  assert.match(styled, /const SHORT_SELECTOR = \("\." \+ SHORT_CLASS\)\.repeat\(5\);/);
  assert.match(styled, /`html \$\{SHORT_SELECTOR\}:is\(\.gpfocus,:focus-visible\)\{background:\$\{shortBackground\(\)\}!important;/);
  // Injected wherever the compact controls live: the Quick Access user row and the expanded view.
  assert.match(read('src/index.tsx'), /const coreFieldLook = useCoreFieldLook\(\);\n {2}return \(\n {4}<div ref=\{coreFieldLook\}>/);
  assert.match(read('src/components/DiscordExpanded.tsx'), /coreFieldLook\(el\);/);
});

test('expanded view: rounded rows and side entries, bar in the gutter, short title line, no divider', () => {
  const styled = read('src/components/Styled.tsx');
  const rowLook = styled.slice(styled.indexOf('export function rowLook'));
  assert.match(rowLook, /borderRadius: CONTROL_RADIUS,/);
  assert.match(rowLook, /export function rowLook\(active: boolean, focused: boolean, rest: string = "transparent", hairline = false\)/);
  assert.match(rowLook, /background: selectedRowBackground\(rest\)/);
  assert.doesNotMatch(rowLook.slice(0, 400), /inset 4px 0 0/);
  assert.match(styled, /borderRadius: px\(radius \?\? CONTROL_RADIUS\),/, 'RowBtn rounded');
  assert.match(selectedRowBackground('#2A2F36'), /linear-gradient\(#E0314A, #E0314A\) 6px 50% \/ 3px calc\(100% - 19px\) no-repeat, #2A2F36$/);
  const xv = read('src/components/DiscordExpanded.tsx');
  const side = xv.slice(xv.indexOf('function SidebarItem'), xv.indexOf('function Tile'));
  assert.match(side, /padding: "11px 12px 11px 18px", margin: "0 10px 5px"/, 'text clear of the bar, entries inset');
  assert.match(xv, /minHeight: 60, boxSizing: "border-box", borderRadius: CONTROL_RADIUS \}\}/, 'DM rows rounded, no gunmetal box');
  const call = xv.slice(xv.indexOf('function CallSquare'), xv.indexOf('function EventRow'));
  assert.match(call, /className=\{SHORT_CLASS\}/);
  assert.match(call, /borderRadius: CONTROL_RADIUS,/);
  assert.match(call, /shortHalo\(focused, \{ rest: OPTION_B\.button, widthPx: 20 \}\)/);
  // 1.1.5 (Gemini's Z35 spec): the side panel's 1 px rule is back, Option B's rgba(255, 255, 255, 0.07) (test-core-look-115.cjs).
  assert.match(xv, /borderRight: `1px solid \$\{OPTION_B\.sidebarRule\}`/);
  assert.doesNotMatch(xv, /inset 0 -3px 0 \$\{CRIMSON\}/, 'no full-width title underline');
  assert.doesNotMatch(xv, /borderBottom: `1px solid \$\{GUNMETAL\}`/);
  assert.match(xv, /<span aria-hidden="true" style=\{\{ position: "absolute", left: 0, bottom: 2, width: 28, height: 3, borderRadius: 2, background: CRIMSON \}\} \/>/);
});

test('no large gunmetal boxes in the expanded view: items on the starfield, only the focused one on the grey plate', () => {
  const xv = read('src/components/DiscordExpanded.tsx');
  assert.match(xv, /return <OnStarfield\.Provider value=\{true\}>/);
  assert.match(xv, /<\/OnStarfield\.Provider>;/);
  assert.doesNotMatch(xv, /\bGUNMETAL\b(?!_)/);
  const styled = read('src/components/Styled.tsx');
  assert.match(read('src/components/onStarfield.ts'), /export const OnStarfield = createContext\(false\);/);
  // 1.1.5 (Option B): no gunmetal box anywhere, Quick Access included; a hairline under rows (test-core-look-115.cjs).
  assert.match(styled, /const rest = embedded \? "transparent" : hairlineBackground\(\);/, 'RowBtn');
  assert.match(styled, /background: active \? hexA\(c, 0\.14\) : hairlineBackground\(\),/, 'Card');
  assert.match(styled, /background: open \? selectedRowBackground\("transparent"\) : hairlineBackground\(\),/, 'CollapseHeader');
  assert.match(read('src/components/ServerHub.tsx'), /\.\.\.compactLook\(!!on, focused\)/);
  assert.match(read('src/components/FriendsHub.tsx'), /grow \? rowLook\(!!on, focused\) : compactLook\(!!on, focused\)/);
  assert.doesNotMatch(read('src/components/ClubCompletion.tsx'), /background: GUNMETAL \}/);
});
