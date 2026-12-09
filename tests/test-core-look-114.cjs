// Assemble 1.1.4 (owner rules): the expanded view's black background draws Core's own high-resolution starfield (a
// verbatim copy of Core's generator on a canvas at devicePixelRatio, drifting slowly, held still during a game, while
// hidden or under reduced motion, and only when Core's starfield is not already behind the page); crimson primary
// buttons rest like the other buttons and turn crimson with a solid white line (28 x 3 px, centred, 4 px up, inside
// the box) only when focused. No gradient, no ring.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const ts = require('typescript');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const compile = (file, jsx) => ts.transpileModule(read(file), {compilerOptions: {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  ...(jsx ? {jsx: ts.JsxEmit.React, jsxFactory: 'h'} : {}),
}}).outputText;
const load = (file, modules = {}, globals = {}, jsx = false) => {
  const exports = {};
  vm.runInNewContext(compile(file, jsx), {exports, require: name => modules[name] ?? {}, ...globals});
  return exports;
};

const coreFocus = load('src/coreFocus.ts');
const style = load('src/focusStyle.ts', {'./coreFocus': coreFocus});

// ---- Starfield ----------------------------------------------------------------------------------------------------

test("the generator is Core's, verbatim (only the header lines differ)", () => {
  const copy = read('src/coreStarfield.ts');
  assert.match(copy, /^\/\/ Copied verbatim from Core \(Eternal Core 3\.4\.15, Source\/GamingModeDeckyPlugin\/src\/coreStarfield\.ts\)/);
  assert.match(copy, /export function createStarfield\(count = STARFIELD_MAX_COUNT, profile: StarfieldProfile = "ui"\): Starfield \{\r?\n/);
  assert.match(copy, /export function prepareSurface\(canvas: Surface2d, cssWidth: number, cssHeight: number, dpr: number\): any \{\r?\n/);
  const core = path.join(root, '..', 'm4-identity', 'Source', 'GamingModeDeckyPlugin', 'src', 'coreStarfield.ts');
  if (fs.existsSync(core)) {
    const body = text => { const lf = text.replace(/\r\n/g, '\n'); return lf.slice(lf.indexOf('// Eternal Core:')); };
    assert.equal(body(copy), body(fs.readFileSync(core, 'utf8')), "Assemble's copy matches Core's generator");
  }
});

test('prepareSurface: canvas size = CSS size x devicePixelRatio, the context scaled to CSS pixels', () => {
  const stars = load('src/coreStarfield.ts');
  const transforms = [];
  const canvas = {width: 300, height: 150, getContext: () => ({setTransform: (...m) => transforms.push(m)})};
  stars.prepareSurface(canvas, 1348, 758, 2);
  assert.equal(canvas.width, 2696);
  assert.equal(canvas.height, 1516);
  assert.deepEqual(transforms.at(-1), [2, 0, 0, 2, 0, 0]);
  stars.prepareSurface(canvas, 800, 450, 1.5);
  assert.deepEqual([canvas.width, canvas.height], [1200, 675]);
});

// A fake window and canvas to run CoreStars' effect without a browser.
function harness({dpr = 2, running = false, reduced = false, hidden = false, core = false} = {}) {
  const stars = load('src/coreStarfield.ts');
  const state = {running, reduced, hidden, core, dpr, width: 1000, height: 600};
  const frames = [], timers = new Map(), listeners = {}, docListeners = {};
  let timerId = 0, observer = null, effect = null, draws = 0;
  const context = {
    transforms: [],
    setTransform(...m) { this.transforms.push(m); },
    clearRect() {}, beginPath() {}, arc() { draws++; }, fill() {}, fillStyle: '',
  };
  const doc = {
    get visibilityState() { return state.hidden ? 'hidden' : 'visible'; },
    addEventListener: (type, fn) => { docListeners[type] = fn; },
    removeEventListener: type => { delete docListeners[type]; },
  };
  const view = {
    get devicePixelRatio() { return state.dpr; },
    performance: {now: () => 0},
    matchMedia: query => ({matches: query.includes('reduce') && state.reduced}),
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; },
    cancelAnimationFrame: () => {},
    setTimeout: (fn) => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: type => { delete listeners[type]; },
    ResizeObserver: class { constructor(fn) { observer = fn; } observe() {} disconnect() {} },
  };
  const canvas = {
    width: 300, height: 150, style: {}, ownerDocument: Object.assign(doc, {defaultView: view}),
    get clientWidth() { return state.width; }, get clientHeight() { return state.height; },
    getContext: () => context,
  };
  const react = {useRef: () => ({current: canvas}), useEffect: fn => { effect = fn; }};
  const window = {get SteamUIStore() { return {MainRunningAppID: state.running ? 480 : 0}; }};
  const mod = load('src/components/CoreStars.tsx', {react, '../coreStarfield': stars}, {window, h: () => null}, true);
  mod.CoreStars({coreBehind: () => state.core});
  const cleanup = effect();
  let clock = 0;
  const frame = () => { const fns = frames.splice(0); clock += 1000 / 30; fns.forEach(fn => fn(clock)); };
  const slow = () => { const fns = [...timers.values()]; timers.clear(); fns.forEach(fn => fn()); };
  return {state, stars, canvas, context, frame, slow, cleanup, frames, timers,
    resize: () => observer(), draws: () => draws, depth: () => stars.sharedStarfield().depth()};
}

test('CoreStars draws at devicePixelRatio and drifts slowly while nothing holds it', () => {
  const h = harness({dpr: 2});
  h.frame(); h.frame();
  assert.equal(h.canvas.width, 2000);
  assert.equal(h.canvas.height, 1200);
  assert.deepEqual(h.context.transforms.at(-1), [2, 0, 0, 2, 0, 0]);
  assert.equal(h.canvas.style.display, 'block');
  const before = h.depth();
  h.frame(); h.frame();
  assert.ok(h.depth() > before, 'the field moves on');
  assert.ok(h.depth() - before < 0.01, 'slowly (UI profile)');
  assert.ok(h.draws() > 0);
  h.cleanup();
});

test('CoreStars is re-measured on resize', () => {
  const h = harness({dpr: 1});
  h.frame();
  assert.equal(h.canvas.width, 1000);
  h.state.width = 700; h.state.height = 400; h.state.dpr = 1.5;
  h.resize(); h.frame();
  assert.deepEqual([h.canvas.width, h.canvas.height], [1050, 600]);
  assert.deepEqual(h.context.transforms.at(-1), [1.5, 0, 0, 1.5, 0, 0]);
  h.cleanup();
});

for (const [name, opts] of [['a game runs', {running: true}], ['reduced motion', {reduced: true}]]) {
  test(`CoreStars holds still while ${name} (stars shown, no drift, checked twice a second)`, () => {
    const h = harness(opts);
    h.frame();
    const depth = h.depth(), drawn = h.draws();
    assert.ok(drawn > 0, 'the still field is drawn');
    assert.equal(h.frames.length, 0, 'no animation frames while still');
    h.slow(); h.slow();
    assert.equal(h.depth(), depth);
    assert.equal(h.draws(), drawn, 'not redrawn while nothing changed');
    h.cleanup();
  });
}

test('CoreStars draws nothing while the page is hidden, and resumes when shown', () => {
  const h = harness({hidden: true});
  h.frame(); h.slow();
  assert.equal(h.draws(), 0);
  h.state.hidden = false;
  h.slow(); h.frame();
  assert.ok(h.draws() > 0);
  h.cleanup();
});

test("CoreStars hides and stops when Core's starfield is behind the page", () => {
  const h = harness({core: true});
  h.frame(); h.slow();
  assert.equal(h.canvas.style.display, 'none');
  assert.equal(h.draws(), 0);
  h.state.core = false;
  h.slow(); h.frame();
  assert.equal(h.canvas.style.display, 'block');
  assert.ok(h.draws() > 0);
  h.cleanup();
});

test('the expanded view: the canvas replaces the still tiled dots, shown only without Core behind', () => {
  const source = read('src/components/DiscordExpanded.tsx');
  assert.doesNotMatch(source, /STILL_STARS|const STAR =|background-image|background-size/);
  // 1.1.8 (Core 3.4.25 AF6): no stylesheet hides the canvas on Core's host mark alone (that rule left the frame black on
  // the 3.4.24 tour, and it was a relational selector); the canvas asks whether Core's own canvas is really drawn.
  assert.match(source, /\}\}>\r?\n\s*<CoreStars coreBehind=\{coreStarfieldBehind\} \/>\r?\n/);
  assert.match(source, /export const coreStarfieldBehind = coreStarfieldBehindOf\(CORE_PAGE_CLASS\);/);
  assert.doesNotMatch(source, /CORE_PAGE_CSS/);
  assert.doesNotMatch(source, new RegExp(':' + 'has\\('));
  // 1.1.5: the page also carries the controls stylesheet's class (test-core-look-115.cjs).
  assert.match(source, /className=\{`\$\{CORE_PAGE_CLASS\} \$\{CORE_CONTROLS_CLASS\}`\} style=\{\{[^}]*position: "relative", zIndex: 1,/, 'the page sits above the canvas');
  const stars = read('src/components/CoreStars.tsx');
  assert.match(stars, /prepareSurface\(element, width, height, Number\(view\.devicePixelRatio\) \|\| 1\)/);
  assert.match(stars, /field\.advanceTo\(time\);\r?\n/);
  assert.doesNotMatch(stars, /url\(|repeat|gradient/);
});

// ---- Primary buttons ----------------------------------------------------------------------------------------------

test('the primary look: rest as given, focused flat crimson; the line 28 x 3 px, centred, 4 px up, solid white', () => {
  assert.deepEqual({...style.PRIMARY.short}, {widthPx: 28, heightPx: 3, bottomPx: 4});
  const rest = style.primaryLook(false, '#1A1D21', '#EA5A68');
  assert.equal(rest.background, '#1A1D21');
  assert.equal(rest.color, '#EA5A68');
  assert.equal(rest.boxShadow, 'none');
  assert.equal(rest.position, 'relative');
  const focused = style.primaryLook(true, '#1A1D21', '#EA5A68');
  assert.equal(focused.background, '#E0314A');
  assert.equal(focused.color, '#FFFFFF');
  assert.equal(focused.boxShadow, 'none');
  assert.equal(focused.outline, 'none');
  const line = style.PRIMARY_LINE_STYLE;
  assert.deepEqual({position: line.position, left: line.left, bottom: line.bottom, width: line.width, height: line.height, marginLeft: line.marginLeft, background: line.background},
    {position: 'absolute', left: '50%', bottom: 4, width: 28, height: 3, marginLeft: -14, background: '#FFFFFF'});
  assert.doesNotMatch(JSON.stringify([rest, focused, line]), /gradient|0 0 0 \d/);
});

test('every crimson primary button rests like the others and takes the primary focus', () => {
  const voice = read('src/components/VoicePanel.tsx');
  assert.doesNotMatch(voice, /index === 0 \? CRIMSON : RAISED/);
  // 1.1.5 (Option B): the primary rests on button gunmetal #23282E, older channels are hairline rows.
  assert.match(voice, /\.\.\.\(primary \? primaryLook\(focused, PRIMARY\.rest\) : \{ background: hairlineBackground\(\), \.\.\.lift\(focused, null, "row"\) \}\)/);
  assert.match(voice, /\{primary && focused && <span aria-hidden="true" data-assemble-primary-line="1" style=\{PRIMARY_LINE_STYLE\} \/>\}\r?\n/);

  const index = read('src/index.tsx');
  assert.doesNotMatch(index, /rgba\(224,49,74,0\.6\)|btn\("yes", "#E0314A"/);
  assert.match(index, /primaryLook\(on, PRIMARY\.rest, CRIMSON_TEXT\)/);
  assert.match(index, /btn\("out", true, \{ width: "100%" \}\)\}>\r?\n\s*<IcLogout \/> \{t\("logout_discord"\)\}\r?\n\s*<PrimaryLine on=\{focused === "out"\} \/>/);
  assert.match(index, /<PrimaryLine on=\{focused === "yes"\} \/>/);

  const styled = read('src/components/Styled.tsx');
  assert.doesNotMatch(styled, /hexA\(ACCENT, 0\.45\)/);
  assert.match(styled, /const primary = tone === "accent" && !on;\r?\n/);
  assert.match(styled, /\.\.\.\(primary \? primaryLook\(focused, rest\) : shortHalo\(/);
  assert.match(styled, /`html \$\{PRIMARY_SELECTOR\}:is\(\.gpfocus,:focus-visible\)\{background:\$\{PRIMARY\.fill\}!important;/);

  const chat = read('src/components/TextChat.tsx');
  assert.match(chat, /\? primaryLook\(focused, PRIMARY\.rest, CRIMSON_TEXT\)\r?\n/);
  assert.doesNotMatch(chat, /background: color \? c :/);

  for (const file of ['src/components/VoicePanel.tsx', 'src/index.tsx', 'src/components/Styled.tsx', 'src/components/TextChat.tsx']) {
    const source = read(file);
    const primaries = source.split(/primary \? PRIMARY_CLASS : undefined/).length - 1;
    assert.ok(primaries >= 1, `${file}: primary buttons carry PRIMARY_CLASS`);
  }
});

test('the 1.1.4 changelog section stays', () => {
  // 1.1.5 is the current version (test-core-look-115.cjs); 1.1.4's notes keep their section.
  assert.match(read('CHANGELOG.md'), /\r?\n## 1\.1\.4\r?\n/);
});

// ---- 1.1.8: Core's Starfield counts only when it is drawn (Core 3.4.25 AF6, tour 3.4.24 capture 73) ----------------

function starDom({host = '1', canvas = true, display = 'block', visibility = 'visible', opacity = '1', width = 1294, height = 606} = {}) {
  const view = {getComputedStyle: () => ({display, visibility, opacity})};
  const doc = {defaultView: view};
  const coreCanvas = canvas ? {ownerDocument: doc, getBoundingClientRect: () => ({width, height})} : null;
  const page = {
    getAttribute: name => (name === 'data-core-ui-host' ? host : null),
    querySelector: sel => (sel === ':scope > canvas[data-core-ui-stars]' ? coreCanvas : null),
  };
  const frame = {querySelector: sel => (sel === ':scope > .assemble-core-page' ? page : null)};
  return {parentElement: frame};
}

test("Core's Starfield counts only when its canvas is drawn in the page, not on the host mark alone", () => {
  const mod = load('src/components/CoreStars.tsx', {react: {useRef: () => ({}), useEffect: () => {}}, '../coreStarfield': {}}, {h: () => null}, true);
  const live = el => mod.coreStarfieldLive(el, 'assemble-core-page');
  assert.equal(live(starDom()), true, 'marked and drawn');
  // The 3.4.24 tour: marked data-core-ui-host="1", no Core canvas drawn: the frame was plain black.
  assert.equal(live(starDom({canvas: false})), false, 'marked, no canvas');
  assert.equal(live(starDom({display: 'none'})), false, 'marked, canvas hidden');
  assert.equal(live(starDom({visibility: 'hidden'})), false);
  assert.equal(live(starDom({opacity: '0'})), false);
  assert.equal(live(starDom({width: 0, height: 0})), false, 'marked, canvas without a size');
  assert.equal(live(starDom({host: 'nested'})), false, 'nested hosts are cleared by Core');
  assert.equal(live({parentElement: null}), false);
});

test('the check behind the answer runs at most twice a second per canvas', () => {
  const mod = load('src/components/CoreStars.tsx', {react: {useRef: () => ({}), useEffect: () => {}}, '../coreStarfield': {}}, {h: () => null}, true);
  let now = 0, reads = 0;
  const dom = starDom();
  const counted = {parentElement: {querySelector: sel => { reads++; return dom.parentElement.querySelector(sel); }}};
  const behind = mod.coreStarfieldBehindOf('assemble-core-page', () => now);
  assert.equal(behind(counted), true);
  now = 499; behind(counted);
  assert.equal(reads, 1);
  now = 500; behind(counted);
  assert.equal(reads, 2);
});

test('the frame canvas carries the mark Core\'s UI Tour counts as stars', () => {
  const stars = read('src/components/CoreStars.tsx');
  assert.match(stars, /data-assemble-stars="1" data-core-stars="assemble-page"/);
});
