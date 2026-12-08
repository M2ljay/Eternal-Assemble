// Assemble 1.1.2 (Core's 3.4.11 tour 51): the expanded-view button has an icon Core's palette reader cannot turn into a
// blank square, the list tools are sized and aligned, Core's colours are the Mark IV ones, and every focus follows
// Core's one standard (src/coreFocus.ts, a copy of Core's; src/focusStyle.ts, its inline-style form).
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
const {focusHalo, focusBackground} = style.exports;

test('the expanded-view button: a filled-shape icon, a label, a raised 9 px button', () => {
  const index = read('src/index.tsx');
  const icon = index.slice(index.indexOf('const DiscordWindowIcon'), index.indexOf('const ExpandDiscordBtn'));
  // Core inks a plugin's icons with `svg *{fill}`: nothing in the icon may rely on fill="none" or a stroke.
  assert.doesNotMatch(icon, /fill="none"|stroke=|strokeWidth|<rect/);
  assert.match(icon, /<svg width=\{size\} height=\{size\} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">/);
  assert.match(icon, /<path d=\{DISCORD_WINDOW_FRAME\} fillRule="evenodd" clipRule="evenodd" \/>/);
  assert.match(index, /const DISCORD_WINDOW_FRAME = "M4 3h16[^"]*Z"\n {2}\+ "M3\.1 8\.4v10\.1[^"]*Z";/, 'the frame and its window hole');
  const button = index.slice(index.indexOf('const ExpandDiscordBtn'), index.indexOf('const UserStatusButton'));
  assert.match(button, /aria-label=\{t\("open_discord_full"\)\}/);
  // 1.1.3: the control radius by name, and the short line underneath (test-core-look-113.cjs).
  assert.match(button, /borderRadius: CONTROL_RADIUS,/);
  // 1.1.5 (Option B): translucent gunmetal at rest (test-core-look-115.cjs).
  assert.match(button, /\.\.\.shortHalo\(focused, \{ rest: OPTION_B\.button, widthPx: QAM_LOOK\.toolLinePx \}\),/);
});

test('sort and refresh: compact buttons (1.1.6: 32 px, 16 px icons), at the list\'s right edge', () => {
  const browser = read('src/components/ChannelBrowser.tsx');
  assert.match(browser, /export const TOOL_BUTTON_PX = 32;/);
  assert.match(browser, /export const TOOL_ICON_PX = 16;/);
  assert.match(browser, /borderRadius: tool \? 9 : 6/);
  assert.match(browser, /justifyContent: "flex-end", alignItems: "center", gap: 6, marginBottom: 8/);
  assert.doesNotMatch(browser, /justifyContent: "center", alignItems: "center", gap: 6, marginBottom: 8/);
  assert.doesNotMatch(browser, /inset 0 -\$\{px\(3\)\}px 0 \$\{ACCENT\}, \$\{halo\.boxShadow\}/, 'no second focus mark on the tools');
});

test("focusHalo is Core's standard: line form by default, row for lists, ring for art, white line on a fill", () => {
  assert.equal(coreFocus.exports.CORE_FOCUS.fill, '#4B545D');
  const idle = focusHalo('#E0314A', false);
  assert.equal(idle.boxShadow, 'none'); assert.equal(idle.transform, 'none'); assert.equal(idle.background, undefined);
  const under = focusHalo('#E0314A', true);
  assert.equal(under.background, focusBackground('under'));
  assert.match(under.background, /#4B545D$/); assert.match(under.background, /linear-gradient\(#E0314A, #E0314A\) 50% calc\(100% - 4px\) \/ calc\(100% - 23px\) 3px no-repeat/);
  assert.equal(under.transform, 'none'); assert.equal(under.filter, 'none'); assert.equal(under.boxShadow, 'none');
  const row = focusHalo('#E0314A', true, 1, false, 'row');
  assert.match(row.background, /linear-gradient\(#E0314A, #E0314A\) 6px 50% \/ 3px calc\(100% - 19px\) no-repeat, #4B545D$/);
  const filled = focusHalo('#E0314A', true, 1, true);
  assert.match(filled.background, /linear-gradient\(#FFFFFF, #FFFFFF\)[^,]*no-repeat, #E0314A$/, 'a crimson control keeps its fill and takes a white line');
  assert.equal(focusHalo('#E0314A', true, 1, false, 'tile').boxShadow, '0 0 0 2px #000000, 0 0 0 5px #E0314A');
  const styled = read('src/components/Styled.tsx');
  assert.match(styled, /export function listHalo\(focused: boolean\) \{\n {2}return focusHalo\(CRIMSON, focused, 1, false, "row"\);/);
});

test('no lift, glow or brighten on focus anywhere; tiles take the ring; the user row is a row', () => {
  for (const dir of ['src', 'src/components', 'src/components/buttons']) {
    for (const name of fs.readdirSync(path.join(root, dir)).filter(n => /\.tsx?$/.test(n))) {
      const text = read(path.join(dir, name));
      assert.doesNotMatch(text, /translateY\(-|brightness\(1\.|LIFT_SHADOW\b(?! = )/, `${dir}/${name}`);
    }
  }
  assert.match(read('src/components/ScreenshotPicker.tsx'), /focusHalo\(ACCENT, focused, 1, false, "tile"\)/);
  assert.match(read('src/components/ClipPicker.tsx'), /focusHalo\(ACCENT, focused, 1, false, "tile"\)/);
  const index = read('src/index.tsx');
  assert.match(index, /\.\.\.listHalo\(focused === "name"\),/);
  // 1.1.3: a tab's one marker is the short line inside its box (1.1.6: never a box, test-core-look-116.cjs).
  assert.match(index, /const halo = \{ \.\.\.shortHalo\(false, \{ marked, rest: "transparent", widthPx: QAM_LOOK\.tabLinePx \}\)/);
});

test('Mark IV colours: crimson #E0314A and platinum #D6DCE4; small text at least 12 px', () => {
  const palette = read('src/palette.ts');
  assert.match(palette, /export const CRIMSON = "#E0314A";/);
  assert.match(palette, /export const STEEL = "#D6DCE4";/);
  const walk = dir => fs.readdirSync(path.join(root, dir), {withFileTypes: true}).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []);
  for (const file of walk('src')) {
    const text = read(file).replace(/\/\/[^\n]*/g, '');
    assert.doesNotMatch(text, /#D7263D|#C9D1D9|215,\s*38,\s*61|#FF567D/i, file);
    assert.doesNotMatch(text, /fontSize: (px\()?(10|11)\)?[,} ]/, file);
  }
});
