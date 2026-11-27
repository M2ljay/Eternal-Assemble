// Retro games from The Collector as Rich Presence (docs/ROM-PRESENCE.md):
// the frontend reader of the shared record, and the Discord page's $rpc.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const APP = 3000000123;
const rec = (over = {}) => ({ app_id: APP, rom_id: 7, name: 'The Legend of Zelda: Ocarina of Time',
  platform: 'Nintendo 64', started_at: 5000, cover_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg', ...over });

function loadReader() {
  const src = fs.readFileSync(path.join(__dirname, '../src/romPresence.ts'), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(js, { module: mod, exports: mod.exports });
  return mod.exports;
}

test('reader returns only the record for the running app', () => {
  const { readRomPresence, NOW_PLAYING_GLOBAL } = loadReader();
  const w = { [NOW_PLAYING_GLOBAL]: { v: 1, source: 'collector', records: { [APP]: rec() } } };
  assert.deepEqual({ ...readRomPresence(APP, w) }, { app_id: APP, name: 'The Legend of Zelda: Ocarina of Time',
    platform: 'Nintendo 64', started_at: 5000, cover_url: 'https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg' });
  assert.equal(readRomPresence(APP + 1, w), null);
  assert.equal(readRomPresence(null, w), null);
  assert.equal(readRomPresence(APP, {}), null, 'The Collector missing');
  assert.equal(readRomPresence(APP, { [NOW_PLAYING_GLOBAL]: { v: 2, records: { [APP]: rec() } } }), null);
  assert.equal(readRomPresence(APP, { [NOW_PLAYING_GLOBAL]: { v: 1, records: { [APP]: rec({ app_id: 1 }) } } }), null);
  const throwing = { get [NOW_PLAYING_GLOBAL]() { throw new Error('boom'); } };
  assert.equal(readRomPresence(APP, throwing), null);
});

test('change subscription follows the shared event and unsubscribes', () => {
  const { onRomPresenceChange, NOW_PLAYING_EVENT } = loadReader();
  const listeners = new Map();
  const w = { addEventListener: (n, f) => listeners.set(n, f), removeEventListener: (n, f) => { if (listeners.get(n) === f) listeners.delete(n); } };
  let calls = 0;
  const stop = onRomPresenceChange(() => { calls++; throw new Error('ignored'); }, w);
  listeners.get(NOW_PLAYING_EVENT)();
  assert.equal(calls, 1);
  stop();
  assert.equal(listeners.size, 0);
});

const source = fs.readFileSync(path.join(__dirname, '../defaults/steamcord_client.js'), 'utf8');

function dispatcher({ detectable = [], assets = null } = {}) {
  const updates = [], assetCalls = [];
  const common = { RestAPI: { get: async () => ({ ok: true, body: detectable }) } };
  if (assets) common.ApplicationAssetUtils = { fetchAssetIds: async (appId, urls) => { assetCalls.push([appId, urls]); return assets; } };
  const ctx = { window: {}, Date: { now: () => 99 }, console: { log() {}, error() {} },
    FluxDispatcher: { dispatch: (v) => updates.push(v) }, Vencord: { Webpack: { Common: common } } };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(source.slice(source.indexOf('window.rpcNormName ='), source.indexOf('// ── Mapping message')), ctx);
  const s = source.indexOf('    window.rpcCloudName ='), e = source.indexOf('    const scReactClick =', s);
  vm.runInContext(source.slice(s, e), ctx);
  const a = source.indexOf('case "$rpc": {'), b = source.indexOf('case "$get_dm_channels": {', a);
  vm.runInContext('dispatch=async(data)=>{switch(data.type){' + source.slice(a, b) + '}}', ctx);
  return { send: (data) => ctx.dispatch({ type: '$rpc', started_at: 5000, procs: [], ...data }), updates, assetCalls };
}

test('a Collector ROM shows its title, console and elapsed time instead of the shortcut', async () => {
  const f = dispatcher({ detectable: [{ id: '900', name: 'RetroArch', executables: [{ name: 'retroarch.exe' }] }] });
  await f.send({ game: 'Zelda OoT (N64)', rom: rec(), procs: ['retroarch.exe'] });
  const act = f.updates.at(-1).activity;
  assert.equal(act.name, 'The Legend of Zelda: Ocarina of Time');
  assert.equal(act.details, 'Nintendo 64');
  assert.equal(act.application_id, '0', 'the emulator process never replaces the ROM');
  assert.equal(act.timestamps.start, 5000);
  assert.equal(act.assets, undefined, 'no Discord application: no image');
  await f.send({ game: 'Zelda OoT (N64)', rom: rec() });
  assert.equal(f.updates.length, 1, 'unchanged ROM is not redispatched');
  await f.send({ game: null, rom: null });
  assert.equal(f.updates.at(-1).activity, null);
});

test('cover goes through Discord external assets only when the game resolves', async () => {
  const f = dispatcher({ detectable: [{ id: '777', name: 'The Legend of Zelda: Ocarina of Time', executables: [] }],
    assets: ['mp:external/abc/https/images.igdb.com/x.jpg'] });
  await f.send({ game: 'Zelda OoT (N64)', rom: rec() });
  const act = f.updates.at(-1).activity;
  assert.equal(act.application_id, '777');
  assert.deepEqual({ ...act.assets }, { large_image: 'mp:external/abc/https/images.igdb.com/x.jpg', large_text: 'Nintendo 64' });
  assert.deepEqual(JSON.parse(JSON.stringify(f.assetCalls)), [['777', ['https://images.igdb.com/igdb/image/upload/t_cover_big/co3nnx.jpg']]]);
});

test('manual title still wins and a ROM without a valid name falls back to Steam', async () => {
  const f = dispatcher();
  await f.send({ game: 'Zelda OoT (N64)', rom: rec(), override: 'My title' });
  assert.equal(f.updates.at(-1).activity.name, 'My title');
  const g = dispatcher();
  await g.send({ game: 'Zelda OoT (N64)', rom: rec({ name: 'bad\u0007' }) });
  assert.equal(g.updates.at(-1).activity.name, 'Zelda OoT (N64)');
  assert.equal(g.updates.at(-1).activity.details, undefined);
});
