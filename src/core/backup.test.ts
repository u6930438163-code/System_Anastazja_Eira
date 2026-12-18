import { runtimeVault } from './runtimeVault.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';

test('encrypted recovery authenticates before writing and refuses overwrite', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'recovery-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = (name: string) => path.join(root, name);
  const key = file('key');
  const archive = file('archive');
  const out = file('recovered');
  const env = { ...process.env, SHADOW_KEY_DIRECTORY: file('keys') };
  const run = (...args: string[]) => execFileSync(process.execPath, ['scripts/state-backup.mjs', ...args, key], { stdio: 'ignore', env });
  fs.mkdirSync(file('data'));
  fs.writeFileSync(key, randomBytes(32).toString('hex'), { mode: 0o600 });
  const state = 'data/mitek-bridge-state.json';
  const auth = 'data/shadow-admin-auth.json';
  const id = 'a'.repeat(36);
  fs.mkdirSync(file('chat-files'));
  fs.writeFileSync(file('chat-files/' + id), 'secret-doc');
  const attachments = [{ id, name: 'local.txt', size: 10 }];
  fs.writeFileSync(file(state), JSON.stringify({ bridge: {}, doubleVpn: {}, chatMessages: [{ attachments }] }));
  fs.writeFileSync(file(auth), JSON.stringify({ version: 1, salt: 'a'.repeat(32), hash: 'b'.repeat(128) }));
  const valid = fs.readFileSync(file(state));
  fs.writeFileSync(file(state), '{');
  assert.throws(() => run('backup', root, archive));
  assert.equal(fs.existsSync(archive), false);
  fs.writeFileSync(file(state), valid);
  run('backup', root, archive);
  // Inject a disk error during the second file write.
  const hook = file('fail.cjs');
  fs.writeFileSync(hook, `
    const fs = require('node:fs');
    const write = fs.writeFileSync;
    fs.writeFileSync = (name, ...args) => {
      if (String(name).endsWith('shadow-admin-auth.json')) throw Error('disk full');
      return write(name, ...args);
    };
    require('node:module').syncBuiltinESMExports();
  `);
  assert.throws(() => execFileSync(process.execPath, ['--require', hook, 'scripts/state-backup.mjs', 'restore', archive, out, key],
    { stdio: 'pipe', env }), /disk full/);
  assert.equal(fs.existsSync(out), false);
  assert.equal(fs.readdirSync(root).some(n => n.startsWith('.shadow-restore-')), false);
  const blob = fs.readFileSync(archive);
  assert.ok(!blob.includes('secret-doc'));
  blob[blob.length - 1] ^= 1;
  fs.writeFileSync(file('bad'), blob);
  assert.throws(() => run('restore', file('bad'), out));
  assert.equal(fs.existsSync(out), false);
  run('restore', archive, out);
  const recovered = runtimeVault(out, { readOnly: true, keyDirectory: file('keys') });
  assert.deepEqual(recovered.load(), JSON.parse(valid.toString()));
  assert.deepEqual(fs.readFileSync(file(auth)), fs.readFileSync(path.join(out, auth)));
  assert.equal(recovered.read(path.join(out, 'chat-files', id), 10).toString(), 'secret-doc');
  assert.ok(!fs.readFileSync(path.join(out, 'chat-files', id)).includes('secret-doc'));
  run('backup', out, file('encrypted-backup'));
  run('restore', file('encrypted-backup'), file('second'));
  assert.deepEqual(runtimeVault(file('second'), { readOnly: true, keyDirectory: file('keys') }).load(), recovered.load());
  assert.throws(() => run('restore', archive, out));
});

import { loadSnapshot, saveSnapshot, MAX_STATE_BYTES, parseAdminRecord } from './privateRuntimeStore.ts';

test('only missing state permits initialization and oversized writes preserve prior data', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snapshot-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'snapshot');
  assert.equal(loadSnapshot(file), null);
  for (const bad of ['{', '{}', '{"bridge":[],"doubleVpn":{}}']) {
    fs.writeFileSync(file, bad);
    assert.throws(() => loadSnapshot(file));
    assert.equal(fs.readFileSync(file, 'utf8'), bad);
  }
  assert.throws(() => parseAdminRecord('{"version":1}'));
  const original = { bridge: {}, doubleVpn: {} };
  saveSnapshot(file, original);
  assert.throws(() => saveSnapshot(file, { ...original, data: 'ą'.repeat(MAX_STATE_BYTES / 2) }));
  assert.deepEqual(loadSnapshot(file), original);
});

test('runtime migration rejects substituted files, tampered tags, plaintext downgrade and missing key', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vault-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const root = path.join(dir, 'runtime');
  const keyDirectory = path.join(dir, 'keys');
  const file = path.join(root, 'data/mitek-bridge-state.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const original = JSON.stringify({ bridge: {}, doubleVpn: {}, text: 'private-test' });
  fs.writeFileSync(file, original);
  const vault = runtimeVault(root, { keyDirectory });
  assert.equal(vault.load().text, 'private-test');
  const bytes = fs.readFileSync(file);
  assert.ok(!bytes.includes('private-test'));
  fs.writeFileSync(file + '.copy', bytes);
  assert.throws(() => vault.read(file + '.copy', 4096));
  bytes[bytes.length - 1] ^= 1;
  fs.writeFileSync(file, bytes);
  assert.throws(() => vault.load());
  fs.writeFileSync(file, original);
  assert.throws(() => vault.load());
  fs.rmSync(keyDirectory, { recursive: true });
  assert.throws(() => runtimeVault(root, { keyDirectory }));
  assert.ok(!fs.existsSync(keyDirectory));
});
