// Play Retro Games Club completions (docs/CLUB-COMPLETION.md): thread
// matching, the Discord page's store-only snapshot, the window bridge, and
// the composer's slash-command guard. Nothing here starts Discord.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const plain = (v) => JSON.parse(JSON.stringify(v));

function load(file, requireMap = {}) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(js, { module: mod, exports: mod.exports, require: (n) => requireMap[n] ?? {}, globalThis: {} });
  return mod.exports;
}
const club = load('src/clubCompletion.ts');
const bridgeMod = load('src/clubBridge.ts', { './clubCompletion': club });

const CLUB = '1237837907679772672';
const guild = (over = {}) => ({
  id: CLUB, name: "Joeyverse (Joey's Retro Handhelds)",
  channels: [
    { id: 'w', name: '🎮-game-of-the-week', type: 15, parent_id: 'cat1', category: 'Play Retro Games Club' },
    { id: 'm', name: 'game-of-the-month', type: 15, parent_id: 'cat1', category: 'Play Retro Games Club' },
    { id: 'r', name: 'romhack-of-the-month', type: 15, parent_id: 'cat1', category: 'Play Retro Games Club' },
    { id: 's', name: 'game-of-the-season', type: 0, parent_id: 'cat1', category: 'Play Retro Games Club' },
    { id: 'x', name: 'christmas-special', type: 0, parent_id: 'cat1', category: 'Play Retro Games Club' },
    { id: 'g', name: 'general', type: 0, parent_id: null, category: null },
  ],
  threads: [
    { id: 't1', name: 'Mega Man (NES)', parent_id: 'w', archived: false },
    { id: 't2', name: 'Mega Man 2', parent_id: 'w', archived: true },
    { id: 't3', name: 'Donkey Kong Country - SNES', parent_id: 'm', archived: false },
    { id: 't4', name: 'Super Metroid: GBA Edition (Romhack)', parent_id: 'r', archived: false },
    { id: 't5', name: 'Super Metroid', parent_id: 'm', archived: true },
    { id: 't6', name: 'Paper Mario', parent_id: 's', archived: false },
  ],
  ...over,
});
const snap = (...guilds) => ({ guilds });

test('titles match loosely: punctuation, brackets, consoles and "(Romhack)" do not count', () => {
  const { titleScore, MATCH_MIN } = club;
  assert.equal(titleScore('Mega Man', 'Mega Man'), 1);
  assert.equal(titleScore('Mega Man (NES)', 'Mega Man'), 1);
  assert.ok(titleScore('mega-man nes', 'Mega Man') >= 0.9);
  assert.equal(titleScore('Super Metroid: GBA Edition (Romhack)', 'Super Metroid: GBA Edition'), 1);
  assert.ok(titleScore('Pokemon Recordkeepers', 'Pokémon Recordkeepers') >= 0.9, 'accents');
  assert.ok(titleScore('Sin and Punishment Star Successor', 'Sin & Punishment: Star Successor') >= 0.9);
  assert.ok(titleScore('Spyro - Year of the Dragon', 'Spyro: Year of the Dragon') >= 0.9);
  assert.ok(titleScore('GOTW: Mega Man', 'Mega Man') >= 0.9, 'event words are noise');
});

test('a sequel or a different game never matches', () => {
  const { titleScore, MATCH_MIN } = club;
  assert.equal(titleScore('Mega Man 2', 'Mega Man'), 0);
  assert.equal(titleScore('Mega Man', 'Mega Man X'), 0);
  assert.equal(titleScore('Final Fantasy VI', 'Final Fantasy IV'), 0);
  assert.ok(titleScore('Super Metroid', 'Super Metroid: GBA Edition') < MATCH_MIN, 'the original is not the hack');
  assert.equal(titleScore('Paper Mario', 'Donkey Kong Country'), 0);
  assert.equal(titleScore('', 'Mega Man'), 0);
});

test('the club server is found by id, then by name', () => {
  const { pickClubGuild } = club;
  assert.equal(pickClubGuild(snap(guild())).id, CLUB);
  const renamed = guild({ id: '999', name: "Joey's Retro Handhelds" });
  assert.equal(pickClubGuild(snap({ id: '1', name: 'Other', channels: [], threads: [] }, renamed)).id, '999');
  assert.equal(pickClubGuild(snap({ id: '1', name: 'Other', channels: [], threads: [] })), null);
  assert.equal(pickClubGuild(null), null);
  // Two club-like names: the one with event channels wins.
  const fan = { id: '5', name: 'Joeyverse fans', channels: [{ id: 'a', name: 'chat', type: 0 }], threads: [] };
  assert.equal(pickClubGuild(snap(fan, guild({ id: '6' }))).id, '6');
});

test('event channels come from channel and category names', () => {
  const { eventChannels } = club;
  const g = guild();
  assert.deepEqual(eventChannels(g, 'gotw').map((c) => c.id), ['w']);
  assert.deepEqual(eventChannels(g, 'gotm').map((c) => c.id), ['m'], 'the romhack channel is not "of the month" for gotm');
  assert.deepEqual(eventChannels(g, 'rhotm').map((c) => c.id), ['r']);
  assert.deepEqual(eventChannels(g, 'gots').map((c) => c.id), ['s']);
  assert.deepEqual(eventChannels(g, 'special').map((c) => c.id), ['x']);
  const byCategory = guild({ channels: [{ id: 'k', name: 'mega-man', type: 0, category: 'Game of the Week' }], threads: [] });
  assert.deepEqual(eventChannels(byCategory, 'gotw').map((c) => c.id), ['k']);
});

test('plan: the game thread in the event channel', () => {
  const { planClubOpen } = club;
  const p = plain(planClubOpen(snap(guild()), { event: 'gotw', title: 'Mega Man' }));
  assert.equal(p.kind, 'thread');
  assert.equal(p.thread.id, 't1');
  assert.equal(p.channel.id, 'w');
  const hack = plain(planClubOpen(snap(guild()), { event: 'rhotm', title: 'Super Metroid: GBA Edition' }));
  assert.equal(hack.thread.id, 't4');
  // Outside the event channel, still unique: found.
  const elsewhere = plain(planClubOpen(snap(guild()), { event: 'gotw', title: 'Paper Mario' }));
  assert.equal(elsewhere.kind, 'thread');
  assert.equal(elsewhere.thread.id, 't6');
});

test('plan: no match opens the event channel and says so', () => {
  const { planClubOpen } = club;
  const p = plain(planClubOpen(snap(guild()), { event: 'gotm', title: 'Spyro: Year of the Dragon' }));
  assert.equal(p.kind, 'channel');
  assert.equal(p.channel.id, 'm');
  assert.equal(p.why, 'thread_not_found');
  assert.deepEqual(p.candidates, []);
});

test('plan: two equal matches open the channel with both as choices', () => {
  const { planClubOpen } = club;
  const g = guild({ threads: [
    { id: 'a', name: 'Mega Man', parent_id: 'w', archived: false },
    { id: 'b', name: 'Mega Man (NES)', parent_id: 'w', archived: false },
  ] });
  const p = plain(planClubOpen(snap(g), { event: 'gotw', title: 'Mega Man' }));
  assert.equal(p.kind, 'channel');
  assert.equal(p.why, 'thread_ambiguous');
  assert.deepEqual(p.candidates.map((c) => c.id).sort(), ['a', 'b']);
  // An active thread beats an archived one with the same name.
  const g2 = guild({ threads: [
    { id: 'old', name: 'Mega Man', parent_id: 'w', archived: true },
    { id: 'new', name: 'Mega Man', parent_id: 'w', archived: false },
  ] });
  const again = plain(planClubOpen(snap(g2), { event: 'gotw', title: 'Mega Man' }));
  assert.equal(again.kind, 'thread', 'a game picked again: the new thread');
  assert.equal(again.thread.id, 'new');
});

test('plan: not in the server, or nothing to open', () => {
  const { planClubOpen } = club;
  assert.equal(planClubOpen(snap(), { event: 'gotw', title: 'Mega Man' }).kind, 'none');
  assert.equal(planClubOpen(snap(), { event: 'gotw', title: 'Mega Man' }).why, 'not_in_club_server');
  const bare = guild({ channels: [{ id: 'g', name: 'general', type: 0 }], threads: [] });
  const p = planClubOpen(snap(bare), { event: 'gotw', title: 'Mega Man' });
  assert.equal(p.kind, 'none');
  assert.equal(p.why, 'thread_not_found');
});

test('requests from other plugins are checked', () => {
  const { cleanClubRequest } = club;
  assert.deepEqual(plain(cleanClubRequest({ event: 'gotw', title: ' Mega Man ', raUsername: 'Vonn_1' })), { ok: true, value: { event: 'gotw', title: 'Mega Man', raUsername: 'Vonn_1' } });
  assert.equal(cleanClubRequest({ event: 'gotw', title: 'Mega Man', raUsername: '' }).value.raUsername, undefined);
  for (const bad of [null, 'x', {}, { event: 'gotx', title: 'a' }, { event: 'gotw', title: '' }, { event: 'gotw', title: 'x'.repeat(201) },
    { event: 'gotw', title: 'a', raUsername: 'a b' }, { event: 'gotw', title: 'a', raUsername: 5 }]) {
    assert.equal(cleanClubRequest(bad).ok, false, JSON.stringify(bad));
  }
  assert.equal(club.discordLink(CLUB, '42'), `https://discord.com/channels/${CLUB}/42`);
  assert.equal(club.discordLink('x', '42'), 'https://discord.com/app');
});

// ── The Discord page: $club_locate reads stores only ─────────────────────────
const client = fs.readFileSync(path.join(__dirname, '../defaults/steamcord_client.js'), 'utf8');
function slice(from, to) {
  const a = client.indexOf(from); const b = client.indexOf(to, a + 1);
  assert.ok(a >= 0 && b > a, `missing block: ${from}`);
  return client.slice(a, b);
}

async function locate(data, { guilds, channels, threads, categories = {} }) {
  const requests = [];
  const deny = (m) => async (...a) => { requests.push([m, a]); throw new Error('no request expected'); };
  const RestAPI = { get: deny('get'), post: deny('post'), patch: deny('patch'), put: deny('put'), del: deny('del') };
  const ChannelStore = {
    getChannel: (id) => categories[id] ? { id, name: categories[id] } : null,
    getAllThreadsForParent: (id) => threads[id] || [],
    getMutableGuildChannelsForGuild: () => ({}),
  };
  const stores = {
    GuildStore: { getGuilds: () => guilds, getGuild: (id) => guilds[id] },
    GuildChannelStore: { getChannels: (gid) => ({ SELECTABLE: (channels[gid] || []).map((channel) => ({ channel })) }) },
    ChannelStore,
  };
  const window = {};
  const Vencord = { Webpack: { Common: { RestAPI, ChannelStore }, findStore: (n) => stores[n] } };
  window.Vencord = Vencord;
  const ctx = { window, Vencord, data, console, fetch: deny('fetch') };
  vm.createContext(ctx);
  vm.runInContext(slice('// BEGIN DISCORD COMPATIBILITY REGISTRY', '// END STORE RESOLVER'), ctx);
  vm.runInContext(slice('window.__sc_threadArchived =', '// BEGIN CLUB SNAPSHOT'), ctx);
  vm.runInContext(slice('// BEGIN CLUB SNAPSHOT', '// END CLUB SNAPSHOT'), ctx);
  const body = slice('case "$club_locate":', 'case "$create_thread":');
  const out = await vm.runInContext(`var result;\n(async () => { switch ("$club_locate") { ${body} } return result; })()`, ctx);
  return { out: plain(out), requests };
}

test('$club_locate: only the asked servers, their channels and known threads, no request', async () => {
  const guilds = { [CLUB]: { id: CLUB, name: "Joeyverse (Joey's Retro Handhelds)" }, 7: { id: '7', name: 'Private' }, 8: { id: '8', name: "JOEY’S RETRO HANDHELDS backup" } };
  const channels = { [CLUB]: [
    { id: 'w', name: 'game-of-the-week', type: 15, parent_id: 'cat' },
    { id: 'v', name: 'voice', type: 2 },
    { id: 'c', name: 'Club', type: 4 },
  ], 8: [] };
  const threads = { w: [
    { id: 't1', name: 'Mega Man', parent_id: 'w' },
    { id: 't2', name: 'Old', parent_id: 'w', threadMetadata: { archived: true } },
  ] };
  const { out, requests } = await locate({ guild_ids: [CLUB, '../x'], guild_names: ["joey's retro handhelds"] },
    { guilds, channels, threads, categories: { cat: 'Play Retro Games Club' } });
  assert.deepEqual(requests, [], 'no REST call, no fetch');
  assert.deepEqual(out.guilds.map((g) => g.id).sort(), [CLUB, '8'].sort(), 'the private server is never read');
  const g = out.guilds.find((x) => x.id === CLUB);
  assert.deepEqual(g.channels, [{ id: 'w', name: 'game-of-the-week', type: 15, parent_id: 'cat', category: 'Play Retro Games Club' }]);
  assert.deepEqual(g.threads, [
    { id: 't1', name: 'Mega Man', parent_id: 'w', archived: false },
    { id: 't2', name: 'Old', parent_id: 'w', archived: true },
  ]);
});

test('$club_locate with nothing asked returns nothing', async () => {
  const { out } = await locate({}, { guilds: { 1: { id: '1', name: 'A' } }, channels: {}, threads: {} });
  assert.deepEqual(out, { guilds: [] });
});

// ── The window bridge ────────────────────────────────────────────────────────
class FakeEvent { constructor(type) { this.type = type; } }
function fakeWindow() {
  const fired = [];
  return { fired, Event: FakeEvent, dispatchEvent: (e) => fired.push(e.type) };
}
function deps(over = {}) {
  const shown = [];
  return {
    shown,
    getState: async () => ({ discord_enabled: true, loaded: true, logged_in: true }),
    locate: async () => snap(guild()),
    show: (plan, req) => shown.push([plan.kind, plan.kind === 'thread' ? plan.thread.id : plan.channel.id, req.title]),
    t: (key, vars) => key + (vars ? JSON.stringify(vars) : ''),
    errCode: (e) => String(e && e.message || e),
    ...over,
  };
}

test('the bridge is versioned, announced on every registration, and removed only by its owner', () => {
  const { registerAssembleBridge, ASSEMBLE_GLOBAL, ASSEMBLE_READY_EVENT } = bridgeMod;
  const w = fakeWindow();
  const off1 = registerAssembleBridge(w, deps());
  assert.equal(w[ASSEMBLE_GLOBAL].version, 1);
  assert.equal(typeof w[ASSEMBLE_GLOBAL].openClubCompletion, 'function');
  const off2 = registerAssembleBridge(w, deps());
  assert.deepEqual(w.fired, [ASSEMBLE_READY_EVENT, ASSEMBLE_READY_EVENT]);
  off1();
  assert.ok(w[ASSEMBLE_GLOBAL], 'an older registration does not remove the newer one');
  off2();
  assert.equal(w[ASSEMBLE_GLOBAL], undefined);
});

test('openClubCompletion opens the thread', async () => {
  const d = deps();
  const r = plain(await bridgeMod.openClubCompletion({ event: 'gotw', title: 'Mega Man', raUsername: 'Vonn' }, d));
  assert.deepEqual(r, { success: true, opened: 'thread' });
  assert.deepEqual(d.shown, [['thread', 't1', 'Mega Man']]);
});

test('openClubCompletion falls back to the channel', async () => {
  const d = deps();
  const r = plain(await bridgeMod.openClubCompletion({ event: 'gotm', title: 'Katamari Damacy' }, d));
  assert.deepEqual(r, { success: true, opened: 'channel', detail: 'thread_not_found' });
  assert.deepEqual(d.shown, [['channel', 'm', 'Katamari Damacy']]);
});

test('openClubCompletion failures each have a reason and a message, and open nothing', async () => {
  const cases = [
    [{}, { event: 'nope', title: 'x' }, 'bad_request'],
    [{ getState: async () => { throw new Error('down'); } }, null, 'discord_not_running'],
    [{ getState: async () => ({ discord_enabled: false, loaded: false }) }, null, 'discord_not_running'],
    [{ getState: async () => ({ discord_enabled: true, waiting_game_mode: true, loaded: true, logged_in: true }) }, null, 'discord_not_running'],
    [{ getState: async () => ({ discord_enabled: true, loaded: true, logged_in: false }) }, null, 'not_signed_in'],
    [{ locate: async () => { throw new Error('discord_reconnecting'); } }, null, 'discord_not_running'],
    [{ locate: async () => { throw new Error('stores_not_ready'); } }, null, 'discord_starting'],
    [{ locate: async () => { throw new Error('discord_internals_changed'); } }, null, 'discord_internals_changed'],
    [{ locate: async () => snap() }, null, 'not_in_club_server'],
    [{ locate: async () => snap(guild({ channels: [], threads: [] })) }, null, 'thread_not_found'],
    [{ show: () => { throw new Error('busy'); } }, null, 'open_failed'],
  ];
  for (const [over, req, reason] of cases) {
    const d = deps(over);
    const r = plain(await bridgeMod.openClubCompletion(req || { event: 'gotw', title: 'Mega Man' }, d));
    assert.equal(r.success, false, reason);
    assert.equal(r.reason, reason);
    assert.ok(r.message.startsWith('club_err_' + reason), r.message);
    if (reason !== 'open_failed') assert.deepEqual(d.shown, [], reason + ' must not open anything');
  }
});

test('every failure reason has an English message', () => {
  const i18n = fs.readFileSync(path.join(__dirname, '../src/i18n.ts'), 'utf8');
  const en = i18n.slice(i18n.indexOf('  en: {'), i18n.indexOf('  fr: {'));
  for (const reason of ['bad_request', 'discord_not_running', 'discord_starting', 'discord_internals_changed', 'not_signed_in',
    'not_in_club_server', 'thread_not_found', 'open_failed']) {
    assert.ok(en.includes(`club_err_${reason}:`), reason);
  }
});

// ── Composer: a slash command is never posted by accident ────────────────────
test('slash commands are recognised so the composer can warn', () => {
  const chat = fs.readFileSync(path.join(__dirname, '../src/components/ChatFullscreen.tsx'), 'utf8');
  const m = chat.match(/export const slashCommandOf = [\s\S]*?\n};\n/);
  assert.ok(m, 'slashCommandOf');
  const js = ts.transpileModule(m[0].replace('export ', ''), { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  const ctx = {};
  vm.runInNewContext(js + '\nthis.slashCommandOf = slashCommandOf;', ctx);
  assert.equal(ctx.slashCommandOf('/completed'), '/completed');
  assert.equal(ctx.slashCommandOf('  /completed event: gotw'), '/completed');
  assert.equal(ctx.slashCommandOf('/shrug'), '/shrug');
  assert.equal(ctx.slashCommandOf('/a/b path'), null);
  assert.equal(ctx.slashCommandOf('// comment'), null);
  assert.equal(ctx.slashCommandOf('hello /completed'), null);
  assert.match(chat, /slashWarnedRef\.current !== text/, 'the first Send only warns');
});

test('no club code sends a message or runs a command', () => {
  for (const f of ['src/clubCompletion.ts', 'src/clubBridge.ts', 'src/components/ClubCompletion.tsx']) {
    const src = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    assert.doesNotMatch(src, /send_message|post_screenshot|"\$send|interactions|RestAPI/, f);
  }
  assert.doesNotMatch(slice('// BEGIN CLUB SNAPSHOT', '// END CLUB SNAPSHOT'), /RestAPI|fetch\(|\.post\(/);
});
