// Core's plugin kit in Assemble (src/kitAccess.ts, src/KitParts.tsx): version 1 only, nothing throws, settings switches
// drawn with the kit when it is there, and no Steam blue left in the sources.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const root = path.resolve(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8").replace(/\r\n/g, "\n");
function load(name) {
  const js = ts.transpileModule(read(name), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  new Function("module", "exports", "require", js)(mod, mod.exports, require);
  return mod.exports;
}
const kitAccess = load("src/kitAccess.ts");
const Toggle = () => null;
const kit = (extra = {}) => ({ version: 1, has: (f) => ["toggle", "toast"].includes(f), components: { Toggle }, css: ".eternal-kit{}", toast: () => true, ...extra });

test("only version 1 with has() is the kit; anything else is no kit, never a throw", () => {
  const k = kit();
  assert.equal(kitAccess.eternalKit({ __eternalKit: k }), k);
  assert.equal(kitAccess.eternalKit({ __eternalKit: { ...k, version: 2 } }), null);
  assert.equal(kitAccess.eternalKit({}), null);
  assert.equal(kitAccess.eternalKit({ get __eternalKit() { throw new Error("no"); } }), null);
});

test("a feature counts only with its component; the stylesheet only when safe", () => {
  assert.equal(kitAccess.kitOffers(kit(), "toggle", "Toggle"), true);
  assert.equal(kitAccess.kitOffers(kit(), "row", "Row"), false);
  assert.equal(kitAccess.kitCss(kit()), ".eternal-kit{}");
  assert.equal(kitAccess.kitCss(kit({ css: "a:has(b){}" })), "");
  assert.equal(kitAccess.kitCss(kit({ css: '[class*="x"]{}' })), "");
});

test("toasts go through Core's toaster as Assemble", () => {
  const calls = [];
  assert.equal(kitAccess.kitToast("Body", "Title", kit({ toast: (o, s) => { calls.push([o, s]); return true; } })), true);
  assert.deepEqual(calls, [[{ title: "Title", body: "Body", kind: "core" }, "Assemble"]]);
  assert.equal(kitAccess.kitToast("Body", "Title", null), false);
});

test("every settings switch in index.tsx is a KitToggleRow, and the settings root carries the kit stylesheet", () => {
  const index = read("src/index.tsx");
  assert.doesNotMatch(index, /<ToggleField\b/);
  assert.equal((index.match(/<KitToggleRow\b/g) || []).length, 13);
  assert.match(index, /<style>\{SETTINGS_GAPS\}<\/style><KitStyle \/>\{children\}/);
  const parts = read("src/KitParts.tsx");
  assert.match(parts, /kitOffers\(kit, "toggle", "Toggle"\)/);
  assert.match(parts, /<ToggleField[\s\S]*bottomSeparator=\{props\.bottomSeparator\}/);
});

test("no Steam blue in Assemble's sources", () => {
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const file of walk(path.join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f))) {
    assert.doesNotMatch(fs.readFileSync(file, "utf8"), /#1a9fff|rgb\(26, ?159, ?255\)/i, file);
  }
});
