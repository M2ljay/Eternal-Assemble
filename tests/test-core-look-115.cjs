// Assemble 1.1.5 (Core 3.4.22, Option B, Gemini's Z35 spec): rows straight on the starfield with hairlines, no opaque
// #1A1D21 / #2A2F36 slabs; Core's focus (wide rows: the grey plate and the left bar; compact controls: the plate and the
// short line; primary buttons: #23282E at rest, flat crimson and a white line focused); Core's pill toggles and sliders,
// in the expanded view and in Quick Access.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const compile = (file, jsx) => ts.transpileModule(read(file), {compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, ...(jsx ? {jsx: ts.JsxEmit.React} : {}),
}}).outputText;
const load = (file, modules = {}, jsx = false) => {
  const exports = {};
  vm.runInNewContext(compile(file, jsx), {exports, require: name => modules[name] ?? {}});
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
const palette = load('src/palette.ts');
const styled = load('src/components/Styled.tsx', {'../focusStyle': style, '../coreFocus': coreFocus, '../palette': palette}, true);

// ---- Tokens -------------------------------------------------------------------------------------------------------

test('Option B tokens: hairline, translucent gunmetal 0.36 to 0.56, the side panel veil and rule, grey caps', () => {
  const B = style.OPTION_B;
  assert.equal(B.hairline, 'rgba(255, 255, 255, 0.06)');
  assert.equal(B.sidebar, 'rgba(0, 0, 0, 0.42)');
  assert.equal(B.sidebarRule, 'rgba(255, 255, 255, 0.07)');
  assert.equal(B.sectionGrey, '#6E7782');
  for (const fill of [B.button, B.tile, B.strip]) {
    const m = /^rgba\(35, 40, 46, (0\.\d+)\)$/.exec(fill);
    assert.ok(m, fill);
    assert.ok(Number(m[1]) >= 0.36 && Number(m[1]) <= 0.56, fill);
  }
  assert.equal(B.tile, 'rgba(35, 40, 46, 0.36)');
  assert.equal(B.strip, 'rgba(35, 40, 46, 0.44)');
});

test("the hairline is a 1 px layer at the bottom, inset 10 px each side, so a rounded corner never bends it", () => {
  assert.equal(style.hairlineLayer(), 'linear-gradient(rgba(255, 255, 255, 0.06), rgba(255, 255, 255, 0.06)) 50% 100% / calc(100% - 20px) 1px no-repeat');
  assert.equal(style.hairlineBackground(), `${style.hairlineLayer()}, transparent`);
  assert.equal(style.hairlineBackground('#000'), `${style.hairlineLayer()}, #000`);
});

test("primary buttons rest on #23282E; Discord's green is #3AD28A and crimson stays the one accent", () => {
  assert.equal(style.PRIMARY.rest, '#23282E');
  assert.equal(style.PRIMARY.fill, '#E0314A');
  const focused = style.primaryLook(true, style.PRIMARY.rest);
  assert.equal(focused.background, '#E0314A');
  assert.equal(focused.boxShadow, 'none');
  assert.equal(style.primaryLook(false, style.PRIMARY.rest).background, '#23282E');
  assert.deepEqual({...style.LIVE}, {color: '#3AD28A', fill: 'rgba(58, 210, 138, 0.18)', edge: 'rgba(58, 210, 138, 0.25)'});
  assert.equal(palette.STATUS_OK, '#3AD28A', 'online, speaking, live, in a call');
  assert.equal(palette.CRIMSON, '#E0314A');
});

test('compact controls: the grey plate and one short line focused; at rest translucent gunmetal, never a slab', () => {
  const rest = styled.compactLook(false, false);
  assert.equal(rest.background, 'rgba(35, 40, 46, 0.44)');
  const focused = styled.compactLook(false, true);
  assert.match(focused.background, /#4B545D$/);
  assert.match(focused.background, /linear-gradient\(#E0314A, #E0314A\) 50% calc\(100% - 4px\) \/ 17px 3px no-repeat/);
  assert.doesNotMatch(JSON.stringify([rest, focused]), /#1A1D21|#2A2F36|0 0 0 \dpx/);
});

test('wide rows: a hairline at rest, the grey plate and the left bar in its gutter when focused, no hairline then', () => {
  const rest = styled.rowLook(false, false, 'transparent', true);
  assert.equal(rest.background, style.hairlineBackground('transparent'));
  const focused = styled.rowLook(false, true, 'transparent', true);
  assert.match(focused.background, /linear-gradient\(#E0314A, #E0314A\) 6px 50% \/ 3px calc\(100% - 19px\) no-repeat, #4B545D$/);
  assert.doesNotMatch(focused.background, /255, 255, 255, 0\.06/, 'the hairline hides under focus');
  assert.equal(styled.rowLook(false, false).background, 'transparent', 'side-panel entries take no hairline');
});

// ---- Toggles, sliders, field lines (the controls stylesheet) -------------------------------------------------------

const hashed = name => [name, `_h${name}`];
const css = styled.coreControlsCss(hashed);
const rules = css.split('}').filter(Boolean).map(r => r + '}');
const rule = (pattern) => rules.filter(r => pattern.test(r.slice(0, r.indexOf('{'))));

test("toggles: Steam's own, crimson track and white knob on, #23282E off, a true pill; colours and radius only", () => {
  const scope = 'html .assemble-core-controls.assemble-core-controls';
  for (const r of rules) assert.ok(r.startsWith(scope), r.slice(0, 80));
  const off = rule(/ :is\(\.ToggleRail,\._hToggleRail\)$/);
  assert.equal(off.length, 1);
  assert.match(off[0], /background-color:#23282E!important/);
  assert.match(off[0], /border-radius:9999px!important/);
  const on = rule(/:is\(\.On,\._hOn\) :is\(\.ToggleRail,\._hToggleRail\),/);
  assert.equal(on.length, 1);
  assert.match(on[0], /background-color:#E0314A!important/);
  const knobOn = rule(/:is\(\.On,\._hOn\) :is\(\.ToggleSwitch,\._hToggleSwitch\)$/);
  assert.match(knobOn[0], /background-color:#FFFFFF!important/);
  const knob = rule(/ :is\(\.ToggleSwitch,\._hToggleSwitch\)$/);
  assert.match(knob[0], /border-radius:50%!important/);
  for (const r of rules.filter(r => /Toggle/.test(r.slice(0, r.indexOf('{'))))) {
    assert.doesNotMatch(r, /[{;](width|height|left|transform|translate):/, 'Steam keeps the shape and the travel');
    assert.doesNotMatch(r, /gradient|box-shadow:0 0 0/, 'no gradient, no ring');
  }
});

test('sliders: a 4 px track filled flat crimson up to the value, a 15 px round white knob', () => {
  const track = rule(/ :is\(\.SliderTrack,\._hSliderTrack\)$/);
  assert.equal(track.length, 1);
  assert.match(track[0], /height:4px!important/);
  assert.match(track[0], /border-radius:2px!important/);
  assert.match(track[0], /linear-gradient\(90deg, #E0314A 0%, #E0314A calc\(var\(--normalized-slider-value, 0\) \* 100%\), rgba\(255, 255, 255, 0\.16\) calc\(var\(--normalized-slider-value, 0\) \* 100%\), rgba\(255, 255, 255, 0\.16\) 100%\)/,
    'two hard stops at the value: a flat fill, no blend');
  const knob = rule(/ :is\(\.SliderHandle,\._hSliderHandle\)$/);
  assert.equal(knob.length, 1);
  assert.match(knob[0], /width:15px!important;height:15px!important/);
  assert.match(knob[0], /border-radius:50%!important/);
  assert.match(knob[0], /background-color:#FFFFFF!important/);
  assert.match(knob[0], /box-shadow:none!important/);
  assert.deepEqual({...style.CORE_SLIDER}, {trackPx: 4, fill: '#E0314A', rest: 'rgba(255, 255, 255, 0.16)', knobPx: 15, knob: '#FFFFFF'});
});

test("Steam's field lines and rows of several controls take the hairline, hidden while focused", () => {
  assert.ok(rule(/WithBottomSeparatorStandard.*::after$/).some(r => /background-color:rgba\(255, 255, 255, 0\.06\)!important/.test(r)));
  assert.ok(rule(/WithBottomSeparatorStandard.*:focus-within\)::after$/).some(r => /background-color:transparent!important/.test(r)));
  const line = rule(/ \.assemble-hairline$/);
  assert.equal(line.length, 1);
  assert.ok(line[0].includes(style.hairlineBackground()));
  assert.match(rule(/ \.assemble-hairline:has\(\.gpfocus,:focus-visible\)$/)[0], /background:transparent!important/);
});

test('the stylesheet is in the tree from the first render: no JS pass, no interval, no measuring after mount', () => {
  const source = read('src/components/Styled.tsx');
  const comp = between(source, 'export function CoreControlsStyle()', '\n}\n');
  assert.match(comp, /useMemo\(\(\) => coreControlsCss\(\), \[\]\)/);
  assert.match(comp, /<style ref=\{watch\} data-assemble-core-controls="1">\{css\}<\/style>/);
  assert.doesNotMatch(comp, /setInterval|setTimeout|useEffect|getBoundingClientRect/);
  const header = between(source, 'export function CollapseHeader', 'export function CollapseBody');
  assert.doesNotMatch(header, /setWide|getBoundingClientRect/, 'one look at every width, nothing changes after the first paint');
  const index = read('src/index.tsx');
  assert.match(index, /<div className=\{CORE_CONTROLS_CLASS\} style=\{\{ minWidth: 0, padding: "4px 0 10px" \}\}>\r?\n\s*<CoreControlsStyle \/>/, 'Quick Access: the stylesheet comes first');
  const xv = read('src/components/DiscordExpanded.tsx');
  assert.match(xv, /className=\{`\$\{CORE_PAGE_CLASS\} \$\{CORE_CONTROLS_CLASS\}`\}[^>]*>\r?\n(?:\s*\{\/\*[\s\S]*?\*\/\}\r?\n)?\s*<CoreControlsStyle \/>/, 'expanded view: the stylesheet comes first');
});

test('focus animates only once the user moves it: no transition until the first press inside the page', () => {
  const still = rule(/:not\(\[data-assemble-nav\]\) \*$/);
  assert.equal(still.length, 1);
  assert.match(still[0], /^html \.assemble-core-controls\.assemble-core-controls:not\(\[data-assemble-nav\]\),/);
  assert.match(still[0], /\{transition:none!important\}$/);
  const comp = between(read('src/components/Styled.tsx'), 'export function CoreControlsStyle()', '\n}\n');
  assert.match(comp, /root\.setAttribute\(NAV_ATTRIBUTE, "1"\)/);
  assert.match(read('src/components/Styled.tsx'), /const NAV_EVENTS = \["vgp_onbuttondown", "keydown", "pointerdown"\] as const;/);
  // Run the ref against a fake element: listeners on the parent, the mark after the first press, then no listener.
  const listeners = new Map(), attrs = {};
  const parent = {addEventListener: (t, fn) => listeners.set(t, fn), removeEventListener: t => listeners.delete(t), setAttribute: (k, v) => { attrs[k] = v; }};
  let refFn = null;
  const react = {useMemo: fn => fn(), useCallback: fn => fn, useState: v => [v, () => {}], useContext: () => ({})};
  const mod = {exports: {}};
  vm.runInNewContext(compile('src/components/Styled.tsx', true), {exports: mod.exports,
    React: {createElement: (type, props) => { if (type === 'style') refFn = props.ref; return null; }},
    require: name => name === 'react' ? react : name === '../focusStyle' ? style : name === '../coreFocus' ? coreFocus : name === '../palette' ? palette : name === '../steamCompat' ? {steamClassNames: n => [n]} : {}});
  mod.exports.CoreControlsStyle();
  refFn({parentElement: parent});
  assert.deepEqual([...listeners.keys()], ['vgp_onbuttondown', 'keydown', 'pointerdown']);
  listeners.get('vgp_onbuttondown')();
  assert.equal(attrs['data-assemble-nav'], '1');
  assert.equal(listeners.size, 0);
});

// ---- No slabs ------------------------------------------------------------------------------------------------------

test('no opaque #1A1D21 / #2A2F36 slabs behind rows, cards, sections or buttons', () => {
  const files = ['src/index.tsx', 'src/components/DiscordExpanded.tsx', 'src/components/VoicePanel.tsx', 'src/components/VoiceBalance.tsx',
    'src/components/ClubCompletion.tsx', 'src/components/EventsPanel.tsx', 'src/components/FriendsHub.tsx', 'src/components/ServerHub.tsx',
    'src/components/DMBrowser.tsx', 'src/components/ChannelBrowser.tsx', 'src/components/TextChat.tsx', 'src/components/ChatFullscreen.tsx',
    'src/components/ThreadBrowser.tsx', 'src/components/VoiceChatViews.tsx', 'src/components/buttons/MuteButton.tsx',
    'src/components/buttons/DeafenButton.tsx', 'src/components/buttons/DisconnectButton.tsx', 'src/components/buttons/GoLiveButton.tsx'];
  for (const file of files) {
    const text = read(file);
    assert.doesNotMatch(text, /"#1A1D21"|\bGUNMETAL\b(?!_)|\bRAISED\b|SURFACE_RAISED/, file);
    // #2A2F36 survives only as an avatar's or a server icon's placeholder disc and a tiny BOT tag.
    for (const m of text.matchAll(/background: (?:focused \? )?"#2A2F36"/g)) {
      const line = text.slice(Math.max(0, m.index - 160), text.indexOf('\n', m.index));
      assert.match(line, /borderRadius: "50%"|\.\.\.base|\.\.\.common|BOT|fontWeight: 800/, `${file}: ${line.trim().slice(0, 120)}`);
    }
  }
  const styledSource = read('src/components/Styled.tsx');
  for (const name of ['export function CardBtn', 'export function IconBtn', 'export function RowBtn', 'export function InlineBtn', 'export function MiniBtn', 'export function CollapseHeader', 'export function Card(']) {
    assert.doesNotMatch(between(styledSource, name, '\n}\n'), /GUNMETAL|"#1A1D21"|"#2A2F36"/, name);
  }
});

// ---- Quick Access ----------------------------------------------------------------------------------------------------

test('Quick Access header: the crimson mark, Assemble, a status pill (green for Online), never focusable', () => {
  const index = read('src/index.tsx');
  const title = between(index, 'const AssembleTitle = () => {', '\n};\n');
  assert.match(title, /<FaDiscord aria-hidden="true" style=\{\{ color: "#E0314A"/);
  assert.match(title, /\{PLUGIN_NAME\}/);
  assert.match(title, /background: hexA\(c, 0\.18\)/);
  assert.match(index, /const STATUS_PILL: Record<string, string> = \{ online: LIVE\.color,/);
  assert.doesNotMatch(title, /Focusable|BtnTab|DialogButton|onClick/, 'a title row is not in the focus tree');
  assert.match(index, /titleView: <AssembleTitle \/>,/);
  // The status picker and the expanded-view button stay in the panel, reachable with the D-pad.
  assert.match(index, /<UserStatusButton me=\{state\.me\} onExpand=\{openExpanded\} \/>/);
});

test('tabs: text only, uppercase, over one full-width hairline; one short line on the open or focused tab', () => {
  const index = read('src/index.tsx');
  const tab = between(index, 'const TabBtn', 'const TabRow');
  assert.match(tab, /textTransform: "uppercase"/);
  assert.match(tab, /const halo = shortHalo\(focused, \{ marked: active, rest: "transparent" \}\);/);
  const row = between(index, 'const TAB_ROW_HAIRLINE', 'const WideBtn');
  assert.match(row, /50% 100% \/ 100% 1px no-repeat/);
  assert.match(row, /background: TAB_ROW_HAIRLINE/);
  const body = between(index, 'const ContentBody = () => {', '// Panneau « Config »');
  assert.match(body, /\{ id: "voice", label: t\("tab_voice"\) \}/);
  assert.match(body, /\{ id: "config", label: t\("tab_config"\) \}/);
  assert.match(body, /\{tab\.label\}\r?\n\s*<\/TabBtn>/, 'no icon in a tab');
  assert.doesNotMatch(body, /L1|R1/, 'no shoulder glyphs on a tab row');
});

test('Servers | DMs: a two-part segmented strip (faint track, crimson 22 % on the chosen part), no drop-down', () => {
  const index = read('src/index.tsx');
  const sw = between(index, 'const SEGMENT_TRACK', 'const ContentBody');
  assert.match(sw, /const SEGMENT_TRACK = "rgba\(255, 255, 255, 0\.05\)";/);
  assert.match(sw, /const SEGMENT_ON = hexA\("#E0314A", 0\.22\);/);
  assert.match(sw, /<Focusable flow-children="row" role="tablist"/);
  assert.match(sw, /className=\{SHORT_CLASS\} role="tab" aria-selected=\{on\}/);
  assert.match(sw, /onGamepadFocus=\{\(\) => setFocus\(p\.id\)\}/);
  assert.match(sw, /shortHalo\(focused, \{ rest: on \? SEGMENT_ON : "transparent", widthPx: 22 \}\)/);
  const body = between(index, 'const ContentBody = () => {', '// Panneau « Config »');
  assert.match(body, /<SourceSwitch value=\{srcTab\} onChange=\{setSrcTab\} \/>/);
  assert.doesNotMatch(body, /<Dropdown/);
});

test('in a call, Go Live moved to the strip; screen camera and game audio stay in the Voice tab', () => {
  const index = read('src/index.tsx');
  const body = between(index, 'const ContentBody = () => {', '// Panneau « Config »');
  assert.doesNotMatch(body, /<GoLiveButton/);
  assert.match(body, /<ScreenCameraButton \/>/);
  assert.match(body, /<GameAudioShare \/>/);
  const voice = read('src/components/VoicePanel.tsx');
  assert.match(voice, /const panelStyle = \{ margin: "10px 0 6px", padding: "10px 10px 8px", borderRadius: 10, background: OPTION_B\.strip,\r?\n\s*border: `1px solid \$\{LIVE\.edge\}`/);
  assert.match(voice, /<ControlButton method="go_live" disabled=\{!!pending \|\| liveCooldown\}/);
  assert.match(voice, /<VoiceBalance \/>\r?\n\s*<\/div>/, 'the mix slider sits inside the strip, under the buttons');
});

// ---- Expanded view -------------------------------------------------------------------------------------------------

test('side panel: 242 px, the veil and the rule, ASSEMBLE by Eternal, green Live pills, voice strip and you at the bottom', () => {
  const xv = read('src/components/DiscordExpanded.tsx');
  assert.match(xv, /width: "clamp\(160px, 24vw, 242px\)"/);
  assert.match(xv, /background: OPTION_B\.sidebar, borderRight: `1px solid \$\{OPTION_B\.sidebarRule\}`/);
  assert.match(xv, /<FaDiscord size=\{28\} style=\{\{ color: CRIMSON, flexShrink: 0 \}\} \/>/);
  assert.match(xv, /\{t\("xv_brand"\)\.toUpperCase\(\)\}/);
  assert.match(xv, /\{t\("xv_brand_by"\)\}/);
  assert.match(xv, /label=\{t\("xv_call"\)\} badge=\{callBadge\}/);
  assert.match(xv, /const callBadge = vcId \? <LivePill>/);
  assert.match(xv, /liveEvents \? <LivePill>\{t\("event_live"\)\}<\/LivePill>/);
  const foot = between(xv, '<div className="sc-xv-foot"', '</Focusable>');
  assert.ok(foot.indexOf('<SidebarVoiceStrip') < foot.indexOf('<SidebarUser'), 'the voice strip sits above you');
  assert.match(foot, /label=\{t\("xv_to_panel"\)\}/, 'Back to panel stays');
  const strip = between(xv, 'function SidebarVoiceStrip', 'export type StatusSource');
  assert.match(strip, /background: OPTION_B\.strip, border: `1px solid \$\{LIVE\.edge\}`/);
  assert.match(strip, /<Focusable flow-children="row"/, 'Open, Mic, Deaf and Leave are in the focus tree');
  for (const method of ['toggle_mute', 'toggle_deafen', 'disconnect_vc']) assert.match(strip, new RegExp(`call\\("${method}"\\)`));
  assert.match(strip, /onClick=\{onOpen\}/);
  assert.match(xv, /<SidebarVoiceStrip onOpen=\{\(\) => go\("call"\)\} \/>/);
  assert.match(read('src/index.tsx'), /statusSource=\{\{ get: \(\) => currentDiscordStatus, listeners: statusListeners \}\}/);
});

test('lists: hairline rows (status dot, grey caps), compact buttons on translucent gunmetal', () => {
  const xv = read('src/components/DiscordExpanded.tsx');
  assert.match(xv, /<Focusable flow-children="row" className=\{HAIRLINE_CLASS\} navEntryPreferPosition/, 'conversation rows');
  assert.match(xv, /<Focusable flow-children="row" className=\{HAIRLINE_CLASS\} style=\{\{ display: "flex", alignItems: "center", gap: 6/, 'event rows');
  assert.match(xv, /const dot = dm\.type !== 3 \? PRESENCE_DOT\[dm\.recipients\?\.\[0\]\?\.status \|\| ""\] : undefined;/);
  assert.match(xv, /<SectionCaps style=\{\{ marginTop: 2 \}\}>\{t\("xv_live_now"\)\}<\/SectionCaps>/);
  assert.match(xv, /<CompactBtn label=\{t\("event_join"\)\} onClick=\{join\}>/);
  assert.match(read('src/components/FriendsHub.tsx'), /<Focusable flow-children="row" className=\{HAIRLINE_CLASS\}/);
  assert.match(read('src/components/ServerHub.tsx'), /\.\.\.rowLook\(!!active, focused, "transparent", true\)/);
  const caps = between(read('src/components/Styled.tsx'), 'export function SectionCaps', '\n}\n');
  assert.match(caps, /letterSpacing: "0\.1em", textTransform: "uppercase", color: OPTION_B\.sectionGrey/);
});

test('call view: Mute, Deafen, Go Live, Disconnect in one row; the balance; three columns of tiles, green when speaking', () => {
  const index = read('src/index.tsx');
  const panel = between(index, 'const ExpandedCallPanel = () => {', 'const SEGMENT_TRACK');
  assert.match(panel, /<MuteButton \/><DeafenButton \/><GoLiveButton inRow \/><DisconnectButton \/>/);
  assert.match(panel, /<VoiceBalance \/>/);
  assert.match(panel, /<VoiceChatMembers grid \/>/);
  const views = read('src/components/VoiceChatViews.tsx');
  assert.match(views, /gridTemplateColumns: "repeat\(3, minmax\(0, 1fr\)\)"/);
  assert.match(views, /<Focusable flow-children="row" role="list" data-assemble-call-tiles="1"/, 'Right / Left between people');
  assert.match(views, /return <Focusable flow-children="column" role="listitem"/, 'Down within one person');
  assert.match(views, /background: speaking \? hexA\(ONLINE, 0\.14\) : OPTION_B\.tile,\r?\n\s*border: `1px solid \$\{speaking \? ONLINE : "transparent"\}`/);
  assert.doesNotMatch(views, /0 0 \$\{px\(6\)\}px 1px/, 'no glow on the speaking dot');
});

test('primary buttons: Send, Disconnect, Join the last channel, Log out; #23282E at rest, flat crimson focused', () => {
  const send = between(read('src/components/ChatFullscreen.tsx'), 'export function SendBtn', '\n}\n');
  assert.match(send, /className=\{PRIMARY_CLASS\}/);
  assert.match(send, /\.\.\.primaryLook\(focused, PRIMARY\.rest\),/);
  assert.match(send, /<PrimaryLine on=\{focused\} \/>/);
  const leave = read('src/components/buttons/DisconnectButton.tsx');
  assert.match(leave, /\.\.\.primaryLook\(focused, PRIMARY\.rest\),/);
  assert.match(leave, /className=\{PRIMARY_CLASS\}/);
  assert.match(leave, /<PrimaryLine on=\{focused\} \/>/);
  assert.doesNotMatch(leave, /focusHalo/);
  for (const file of ['src/components/buttons/MuteButton.tsx', 'src/components/buttons/DeafenButton.tsx', 'src/components/buttons/GoLiveButton.tsx']) {
    assert.match(read(file), /\.\.\.shortHalo\(focused, \{ filled: \w+ \? DANGER : undefined, rest: \w+ \? DANGER : SURFACE \}\),/, file);
  }
  assert.equal(styled.SURFACE, 'rgba(35, 40, 46, 0.44)');
});

test('club completion: summary rows over hairlines, the thread list as Option B rows, still nothing sent', () => {
  const club = read('src/components/ClubCompletion.tsx');
  assert.match(club, /background: hairlineBackground\(\) \}\}>/);
  assert.match(club, /club_row_event|club_row_ra|club_row_screenshot/);
  assert.match(club, /<RowBtn active=\{active\} onClick=\{onClick\} minHeight=\{40\}>/);
  assert.doesNotMatch(club, /DialogButton|GUNMETAL/);
  assert.doesNotMatch(club, /send_message|post_screenshot|"\$send|interactions|RestAPI/);
});

test('every new label is in English (other languages fall back to it)', () => {
  const i18n = read('src/i18n.ts');
  const en = i18n.slice(i18n.indexOf('  en: {'), i18n.indexOf('  fr: {'));
  for (const key of ['voice_live', 'voice_live_stop', 'tab_config', 'status_online', 'status_idle', 'status_dnd', 'status_invisible',
    'xv_brand', 'xv_brand_by', 'xv_open', 'xv_live_now', 'xv_upcoming', 'xv_conversations', 'xv_in_call',
    'club_summary', 'club_row_event', 'club_row_ra', 'club_row_screenshot']) {
    assert.match(en, new RegExp(`\\b${key}: "`), key);
  }
});

test('version 1.1.5 with its changelog section first', () => {
  assert.equal(JSON.parse(read('package.json')).version, '1.1.5');
  assert.match(read('CHANGELOG.md'), /^# Changelog\r?\n\r?\n## 1\.1\.5\r?\n/);
});
