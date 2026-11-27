// Server-list retries (src/guildRetry.ts) and the texts they lead to.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function loadTs(file) {
  const ctx = { exports: {} };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, ctx);
  return ctx.exports;
}
const retry = loadTs('src/guildRetry.ts');

test('retries outlast the client minute, then stop', () => {
  let total = 0;
  for (let n = 1; retry.guildRetryDelay(n) !== null; n++) total += retry.guildRetryDelay(n);
  assert.ok(total > 70000, `retries stop after ${total} ms, before the client's 60 s verdict`);
  assert.ok(total < 120000);
  assert.equal(retry.guildRetryDelay(retry.GUILD_RETRY_LIMIT + 1), null);
  assert.equal(retry.guildRetryDelay(0), null);
  assert.equal(retry.guildRetryDelay(30), null);
});

test('only startup and reconnection are retried', () => {
  assert.equal(retry.isTransientGuildError('stores_not_ready'), true);
  assert.equal(retry.isTransientGuildError('discord_reconnecting'), true);
  assert.equal(retry.isTransientGuildError('discord_internals_changed'), false);
  assert.equal(retry.isTransientGuildError('guilds_failed'), false);
  assert.equal(retry.guildRetryStoppedKey('stores_not_ready'), 'discord_retry_stopped');
  assert.equal(retry.guildRetryStoppedKey('discord_reconnecting'), null);
});

test('every translated locale has the two new texts, and errText maps the new code', () => {
  const src = fs.readFileSync('src/i18n.ts', 'utf8');
  for (const key of ['discord_internals_changed', 'discord_retry_stopped'])
    assert.equal(src.split(`    ${key}: "`).length - 1, 9, key);
  assert.match(src, /includes\("discord_internals_changed"\)\) return t\("discord_internals_changed"\)/);
  assert.match(src, /discord_internals_changed: "Discord's internals changed – update needed\./);
  assert.doesNotMatch(src.match(/discord_retry_stopped: "[^"]*"/)[0], /retrying/i);
});

test('both server panels use the shared policy', () => {
  for (const file of ['src/components/ChannelBrowser.tsx', 'src/components/ServerHub.tsx']) {
    const src = fs.readFileSync(file, 'utf8');
    assert.match(src, /guildRetryDelay\(retries\.current \+ 1\)/, file);
    assert.match(src, /guildRetryStoppedKey\(s\)/, file);
    assert.doesNotMatch(src, /MAX_RETRIES/, file);
  }
});
