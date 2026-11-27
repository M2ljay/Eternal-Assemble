// Server-list store lookups ($get_guilds_vc / $get_text_channels) against fake
// Vencord Webpack shapes. Reproduces the decision of the 1.45 fork (core-look,
// 07fb470) and of the 1.48 merge (81edb6e) next to the store resolver.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../defaults/steamcord_client.js'), 'utf8');
const block = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));

function load(webpack, now, readyAt) {
  const window = { Vencord: { get Webpack() { return webpack(); } } };
  const reports = [];
  vm.runInNewContext(block('// BEGIN DISCORD COMPATIBILITY REGISTRY', '// END DISCORD COMPATIBILITY REGISTRY')
    + block('// BEGIN STORE RESOLVER', '// END STORE RESOLVER'), { window, console, JSON, Date, Number, Object, Math, Error, Set, Map });
  const compat = window.__scCreateCompat(webpack, () => null);
  const resolver = window.__scCreateStoreResolver(webpack, () => compat, m => reports.push(m), () => readyAt?.(), now);
  return { compat, resolver, reports };
}

const GuildStore = { getGuilds: () => ({ 1: { id: '1', name: 'g' } }), getGuild: () => null };
const GuildChannelStore = { getChannels: () => ({ SELECTABLE: [], VOCAL: [{ channel: { id: '9', name: 'v' } }] }), getDefaultChannel() {} };

// The two decisions as shipped (same lines in both versions, only the GCS lookup differs).
const decide = (GS, GCS) => (typeof GS?.getGuilds !== 'function' || typeof GCS?.getChannels !== 'function') ? 'stores_not_ready' : 'ok';
const old145 = wp => decide(wp?.Common?.GuildStore, wp?.findStore('GuildChannelStore'));
const merged148 = (wp, compat) => decide(wp?.Common?.GuildStore, compat.store('GuildChannelStore'));

const shapes = {
  'Discord ready (both routes)': { Common: { GuildStore, GuildChannelStore }, findStore: n => ({ GuildStore, GuildChannelStore })[n] ?? null },
  'still loading': { Common: {}, findStore: () => null },
  'Common empty, findStore finds both (store outside Common, e.g. libdiscore)': { Common: {}, findStore: n => ({ GuildStore, GuildChannelStore })[n] ?? null },
  'findStore throws, Common wired': { Common: { GuildStore, GuildChannelStore }, findStore: () => { throw Error('found no module'); } },
  'getChannels renamed': { Common: { GuildStore }, findStore: n => n === 'GuildChannelStore' ? { getChannelsForGuild() {} } : null },
};

test('1.45 and 1.48 lookups make the same decision for every shape', () => {
  const expected = {
    'Discord ready (both routes)': ['ok', 'ok'],
    'still loading': ['stores_not_ready', 'stores_not_ready'],
    'Common empty, findStore finds both (store outside Common, e.g. libdiscore)': ['stores_not_ready', 'stores_not_ready'],
    // The only difference: 1.45 let findStore's error escape (a raw error in
    // the panel), the 1.48 registry turns it into stores_not_ready.
    'findStore throws, Common wired': ['throws', 'stores_not_ready'],
    'getChannels renamed': ['stores_not_ready', 'stores_not_ready'],
  };
  for (const [name, wp] of Object.entries(shapes)) {
    const { compat } = load(() => wp, () => 0);
    let before;
    try { before = old145(wp); } catch (e) { before = 'throws'; }
    assert.deepEqual([before, merged148(wp, compat)], expected[name], name);
  }
  // Both refuse a GuildStore that only findStore knows: Common is required.
  const wp = shapes['Common empty, findStore finds both (store outside Common, e.g. libdiscore)'];
  assert.equal(old145(wp), 'stores_not_ready');
  assert.equal(merged148(wp, load(() => wp, () => 0).compat), 'stores_not_ready');
});

test('the resolver finds the stores by any route and reports the route once', () => {
  for (const name of ['Discord ready (both routes)', 'Common empty, findStore finds both (store outside Common, e.g. libdiscore)', 'findStore throws, Common wired']) {
    const { resolver, reports } = load(() => shapes[name], () => 0);
    const s = resolver.guildStores();
    assert.equal(s.GS, GuildStore, name);
    assert.equal(s.GCS, GuildChannelStore, name);
    resolver.guildStores();
    assert.equal(reports.filter(r => r.includes('GuildStore via')).length, 1, name);
  }
  // Route order: the 1.48 registry first when it works.
  const { resolver } = load(() => shapes['Discord ready (both routes)'], () => 0);
  resolver.guildStores();
  assert.equal(resolver.routes().GuildStore, 'compat');
  assert.equal(resolver.routes().GuildChannelStore, 'compat');
  const t = load(() => shapes['findStore throws, Common wired'], () => 0).resolver;
  t.guildStores();
  assert.equal(t.routes().GuildStore, 'common');
});

test('method-signature search is the last route', () => {
  const wp = { Common: {}, findStore: () => null, findByProps: (...p) => p.includes('getGuilds') ? GuildStore : p.includes('getChannels') ? GuildChannelStore : null };
  const { resolver } = load(() => wp, () => 0);
  const s = resolver.guildStores();
  assert.equal(s.GS, GuildStore);
  assert.equal(resolver.routes().GuildChannelStore, 'props');
});

test('without GuildChannelStore, channels come from ChannelStore with the same shape', () => {
  const channels = {
    a: { id: 'a', name: 'general', type: 0, position: 2 },
    b: { id: 'b', name: 'Voice', type: 2, position: 1 },
    c: { id: 'c', name: 'Stage', type: 13, position: 3 },
    d: { id: 'd', name: 'hidden', type: 2, position: 0 },
    e: { id: 'e', name: 'cat', type: 4, position: 0 },
  };
  const ChannelStore = { getChannel: () => null, getMutableGuildChannelsForGuild: () => channels };
  const PermissionStore = { can: (perm, ch) => perm === 1n << 10n && ch.id !== 'd', computePermissions() {} };
  const wp = { Common: { GuildStore, ChannelStore, PermissionStore }, findStore: () => null };
  const { resolver } = load(() => wp, () => 0);
  const s = resolver.guildStores();
  assert.equal(s.GCS, null);
  const gc = resolver.guildChannels(s, '1');
  assert.deepEqual(gc.VOCAL.map(e => e.channel.id), ['b', 'c']);
  assert.deepEqual(gc.SELECTABLE.map(e => e.channel.id), ['a']);
});

test('stores still missing a minute after load: discord_internals_changed, with one diagnostic', () => {
  let t = 1000;
  const ChannelStoreLike = { getChannelsForGuild() {}, getGuildChannelCount() {} };
  const wp = { Common: { UserStore: {} }, findStore: n => n === 'GuildChannelStore' ? ChannelStoreLike : null };
  const { resolver, reports } = load(() => wp, () => t, () => 1000);
  assert.throws(() => resolver.guildStores(), /stores_not_ready/);
  t = 1000 + 59000;
  assert.throws(() => resolver.guildStores(), /stores_not_ready/);
  t = 1000 + 61000;
  assert.throws(() => resolver.guildStores(), /discord_internals_changed/);
  assert.throws(() => resolver.guildStores(), /discord_internals_changed/);
  const diag = reports.filter(r => r.includes('still missing'));
  assert.equal(diag.length, 1);
  assert.match(diag[0], /"GuildChannelStore":\{"compat":"no getChannels","findStore":"no getChannels"/);
  assert.match(diag[0], /getChannelsForGuild/);
});

test('without a known load time the minute counts from the first miss, and success resets it', () => {
  let t = 0, ready = false;
  const wp = { get Common() { return ready ? { GuildStore, GuildChannelStore } : {}; }, findStore: () => null };
  const { resolver } = load(() => wp, () => t, () => undefined);
  t = 5000; assert.throws(() => resolver.guildStores(), /stores_not_ready/);
  t = 64000; assert.throws(() => resolver.guildStores(), /stores_not_ready/);
  ready = true; assert.ok(resolver.guildStores().GS);
  ready = false; t = 70000; assert.throws(() => resolver.guildStores(), /stores_not_ready/);
  t = 131000; assert.throws(() => resolver.guildStores(), /discord_internals_changed/);
});

test('both server-list handlers use the resolver, not a Common-only GuildStore', () => {
  for (const name of ['$get_guilds_vc', '$get_text_channels']) {
    const i = src.indexOf(`case "${name}"`);
    const body = src.slice(i, src.indexOf('break;', src.indexOf('result = [];', i)));
    assert.match(body, /window\.__sc_stores\.guildStores\(\)/, name);
    assert.match(body, /window\.__sc_stores\.guildChannels\(stores, guild\.id\)/, name);
    assert.doesNotMatch(body, /Common\??\.GuildStore/, name);
  }
});

test('the diagnostic carries no store data', () => {
  let t = 0;
  const secret = { getGuilds: () => ({ 1: { name: 'Private server' } }) };
  const wp = { Common: { GuildStore: secret }, findStore: () => null };
  const { resolver, reports } = load(() => wp, () => t, () => 0);
  t = 61000;
  assert.throws(() => resolver.guildStores(), /discord_internals_changed/);
  assert.equal(reports.join('\n').includes('Private server'), false);
});
