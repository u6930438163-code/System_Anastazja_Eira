import { createDecipheriv, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { readPrivateFile, MAX_STATE_BYTES, parseSnapshot, parseAdminRecord } from '../src/core/privateRuntimeStore.ts';
import { runtimeVault, seal, unseal } from '../src/core/runtimeVault.ts';
import { MAX_CHAT_FILE_BYTES, validateSelection } from '../src/core/chatFiles.ts';

const [mode, source, destination, keyPath] = process.argv.slice(2);
if (!['backup', 'restore'].includes(mode) || !keyPath) {
  throw Error('Usage: state-backup.mjs backup|restore SOURCE DESTINATION KEY_FILE');
}
const keyText = readPrivateFile(keyPath, 66).trim();
if (!/^[a-f0-9]{64}$/i.test(keyText)) throw Error('Expected 32 random bytes encoded in hex');
const key = Buffer.from(keyText, 'hex');
const state = 'mitek-bridge-state.json';
const auth = 'shadow-admin-auth.json';
const target = resolve(destination);
const exists = file => !!fs.lstatSync(file, { throwIfNoEntry: false });
if (fs.realpathSync(dirname(target)) !== dirname(target) || exists(target)) throw Error('Unsafe or existing destination');
const header = Buffer.from('AOSBAK2\n');
const prefix = 'Anastazja_Os/backup/v2/';
const maxManifest = 8 * MAX_STATE_BYTES;
function validate(files) {
  const snapshot = parseSnapshot(files[state]);
  if (Object.hasOwn(files, auth)) parseAdminRecord(files[auth]);
  const attachments = new Map();
  for (const msg of snapshot.chatMessages ?? []) {
    validateSelection(msg.attachments ?? []);
    for (const file of msg.attachments ?? []) {
      if (typeof file.id !== 'string' || !/^[a-f0-9-]{36}$/.test(file.id) || !Number.isSafeInteger(file.size)) {
        throw Error('Invalid attachment');
      }
      attachments.set(file.id, file.size);
    }
  }
  return attachments;
}

// A fresh archive ID binds every attachment to its authenticated manifest. No full-archive buffer.
function backup() {
  const root = resolve(source);
  const vault = runtimeVault(root, { readOnly: true });
  const files = { [state]: vault.read(join(root, 'data', state), MAX_STATE_BYTES).toString() };
  const authPath = join(root, 'data', auth);
  if (exists(authPath)) files[auth] = readPrivateFile(authPath, 4096);
  const attachments = validate(files);
  const id = randomBytes(16).toString('hex');
  const stage = fs.mkdtempSync(join(dirname(target), '.shadow-backup-'));
  const temp = join(stage, 'archive');
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    const record = (context, bytes) => {
      const encrypted = seal(key, prefix + context, bytes);
      const size = Buffer.alloc(4);
      size.writeUInt32BE(encrypted.length);
      fs.writeFileSync(fd, size);
      fs.writeFileSync(fd, encrypted);
    };
    try {
      fs.writeFileSync(fd, header);
      record('manifest', Buffer.from(JSON.stringify({ id, files })));
      for (const [file, size] of attachments) {
        const bytes = vault.read(join(root, 'chat-files', file), MAX_CHAT_FILE_BYTES);
        if (bytes.length !== size) throw Error('Attachment size mismatch');
        record(id + '/' + file, bytes);
      }
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.linkSync(temp, target);
  } finally { fs.rmSync(stage, { recursive: true, force: true }); }
}

function legacy() {
  const raw = readPrivateFile(source, 20 * 1024 * 1024);
  const blob = Buffer.from(raw, 'base64');
  if (blob.length <= 28 || blob.toString('base64') !== raw) throw Error('Invalid archive');
  const cipher = createDecipheriv('aes-256-gcm', key, blob.subarray(0, 12));
  cipher.setAAD(Buffer.from('Anastazja_Os/state/v1'));
  cipher.setAuthTag(blob.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(blob.subarray(28)), cipher.final()]).toString());
}

function restore() {
  const archive = resolve(source);
  if (fs.realpathSync(archive) !== archive) throw Error('Unsafe archive path');
  const fd = fs.openSync(archive, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.nlink !== 1 || (process.getuid && stat.uid !== process.getuid())) throw Error('Unsafe archive');
    let offset = 0;
    function read(count) {
      if (count > stat.size - offset) throw Error('Truncated archive');
      const buf = Buffer.alloc(count);
      let pos = 0;
      while (pos < count) {
        const n = fs.readSync(fd, buf, pos, count - pos, offset);
        if (!n) throw Error('Truncated archive');
        pos += n;
        offset += n;
      }
      return buf;
    }
    const record = (context, max) => {
      const length = read(4).readUInt32BE();
      if (length > max + 36) throw Error('Invalid record size');
      return unseal(key, prefix + context, read(length));
    };
    const v2 = read(header.length).equals(header);
    const { id, files } = v2 ? JSON.parse(record('manifest', maxManifest).toString()) : { files: legacy() };
    const attachments = validate(files);
    if (!v2 && attachments.size) throw Error('Legacy backup lacks attachments. Recover original chat-files first.');
    const stage = fs.mkdtempSync(join(dirname(target), '.shadow-restore-'));
    try {
      const vault = runtimeVault(stage);
      vault.save(parseSnapshot(files[state]));
      if (Object.hasOwn(files, auth)) {
        fs.writeFileSync(join(stage, 'data', auth), files[auth], { mode: 0o600, flag: 'wx', flush: true });
      }
      for (const [file, size] of attachments) {
        const bytes = record(id + '/' + file, size);
        if (bytes.length !== size) throw Error('Invalid file size');
        vault.write(join(stage, 'chat-files', file), bytes);
      }
      if (v2 && (offset !== stat.size || fs.fstatSync(fd).size !== stat.size)) throw Error('Unexpected archive data');
      if (exists(target)) throw Error('Destination exists');
      fs.renameSync(stage, target);
    } finally { fs.rmSync(stage, { recursive: true, force: true }); }
  } finally { fs.closeSync(fd); }
}

if (mode === 'backup') backup();
else restore();
