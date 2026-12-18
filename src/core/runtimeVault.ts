import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  atomicPrivateWriteFile, ensurePrivateDirectory, MAX_STATE_BYTES, parseSnapshot, readPrivateBytes, readPrivateFile,
} from './privateRuntimeStore.ts';
import { MAX_CHAT_FILE_BYTES } from './chatFiles.ts';

const magic = Buffer.from('AOS-GCM1');
const overhead = magic.length + 12 + 16;
const sealed = (b: Buffer) => b.subarray(0, magic.length).equals(magic);
const exists = (p: string) => Boolean(fs.lstatSync(p, { throwIfNoEntry: false }));

export function seal(key: Buffer, context: string, value: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(context));
  const body = cipher.update(value);
  cipher.final();
  return Buffer.concat([magic, nonce, cipher.getAuthTag(), body]);
}

export function unseal(key: Buffer, context: string, value: Buffer) {
  if (!sealed(value) || value.length < overhead) throw Error('Expected authenticated data');
  const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(magic.length, overhead - 16));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(value.subarray(overhead - 16, overhead));
  const plain = decipher.update(value.subarray(overhead));
  decipher.final(); // Do not return or stream any bytes before verifying the tag.
  return plain;
}

// Only the key identifier travels with the snapshot. A lost key is never regenerated.
// A pending identifier allows interrupted atomic migrations to resume with the same key.
export function runtimeVault(directory: string, options: { readOnly?: boolean; keyDirectory?: string } = {}) {
  const root = path.resolve(directory);
  const idFile = path.join(root, '.vault-id');
  const keyDir = path.resolve(options.keyDirectory || process.env.SHADOW_KEY_DIRECTORY?.trim() ||
    path.join(os.homedir(), '.local', 'state', 'anastazja-keys'));
  const stateFile = path.join(root, 'data', 'mitek-bridge-state.json');
  if (!options.readOnly) ensurePrivateDirectory(root);
  let marker = exists(idFile) ? readPrivateFile(idFile, 48) : '';
  if (!marker && !options.readOnly) {
    if (exists(idFile) || (exists(stateFile) && sealed(readPrivateBytes(stateFile, MAX_STATE_BYTES + overhead)))) {
      throw Error('Missing storage key identifier');
    }
    ensurePrivateDirectory(keyDir);
    const id = randomBytes(16).toString('hex');
    fs.writeFileSync(path.join(keyDir, id + '.key'), randomBytes(32), { flag: 'wx', mode: 0o600, flush: true });
    marker = 'pending-' + id;
    fs.writeFileSync(idFile, marker, { flag: 'wx', mode: 0o600, flush: true });
  }
  if ((marker || exists(idFile)) && !/^(?:pending-)?[a-f0-9]{32}$/.test(marker)) throw Error('Invalid storage key identifier');
  const id = marker.replace(/^pending-/, '');
  const key = id ? readPrivateBytes(path.join(keyDir, id + '.key'), 32) : null;
  if (key && key.length !== 32) throw Error('Invalid runtime key');
  const context = (filename: string) => {
    const rel = path.relative(root, filename);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw Error('Invalid storage path');
    return 'runtime/v1/' + rel.split(path.sep).join('/');
  };
  function read(file: string, max: number, destination = file) {
    context(file);
    const aad = context(destination);
    const data = readPrivateBytes(file, max + overhead);
    if (key && sealed(data)) return unseal(key, aad, data);
    if ((marker && !marker.startsWith('pending-')) || sealed(data) || data.length > max) throw Error('Unauthenticated data');
    return data;
  }
  function write(file: string, data: Buffer | string, destination = file) {
    if (!key || options.readOnly) throw Error('Read-only vault');
    context(file);
    atomicPrivateWriteFile(file, seal(key, context(destination), typeof data === 'string' ? Buffer.from(data) : data));
  }
  function load() {
    return exists(stateFile) ? parseSnapshot(read(stateFile, MAX_STATE_BYTES).toString()) : null;
  }
  function save(value: unknown) {
    const raw = JSON.stringify(value);
    parseSnapshot(raw);
    write(stateFile, raw);
  }
  if (!options.readOnly && marker.startsWith('pending-')) {
    const previous = load();
    const files = path.join(root, 'chat-files');
    if (exists(files)) {
      ensurePrivateDirectory(files);
      for (const name of fs.readdirSync(files)) {
        if (!/^[a-f0-9-]{36}$/.test(name)) continue;
        const file = path.join(files, name);
        write(file, read(file, MAX_CHAT_FILE_BYTES));
      }
    }
    if (previous) save(previous);
    atomicPrivateWriteFile(idFile, id);
    marker = id;
  }
  return { read, write, load, save };
}
