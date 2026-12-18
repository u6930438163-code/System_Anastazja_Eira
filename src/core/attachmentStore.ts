import { Readable, Transform } from 'node:stream';
import { runtimeVault } from './runtimeVault.ts';
import busboy from 'busboy';
import { pipeline } from 'node:stream/promises';
import type { Request } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { openPromise, fromBufferPromise } from 'yauzl';
import { SaxesParser } from 'saxes';
import { ensurePrivateDirectory } from './privateRuntimeStore.ts';
import {
  MAX_CHAT_FILES,
  MAX_CHAT_FILE_BYTES,
  MAX_CHAT_TOTAL_BYTES,
  validateSelection,
  type Attachment,
} from './chatFiles.ts';
import { stripUnsafeObjectKeys } from './securityHardening.ts';

export async function docx(file: string | Buffer) {
  const zip = await (typeof file === 'string' ? openPromise(file) : fromBufferPromise(file));
  try {
    let count = 0;
    for await (const entry of zip.eachEntry()) {
      if (++count > 2048) return '';
      if (entry.fileName !== 'word/document.xml') continue;
      if (entry.uncompressedSize > 4 * 1024 * 1024 || entry.isEncrypted()) return "";
      const stream = await zip.openReadStreamPromise(entry);
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > entry.uncompressedSize) throw Error();
        chunks.push(chunk);
      }
      const parser = new SaxesParser({ xmlns: true });
      let inText = false;
      const text: string[] = [];
      parser.on('doctype', () => { throw Error(); });
      parser.on('opentag', tag => { inText = tag.local === 't'; });
      parser.on('text', value => { if (inText) text.push(value); });
      parser.on('closetag', tag => {
        inText = false;
        if (tag.local === 'p') text.push('\n');
      });
      parser.write(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))).close();
      return text.join('').slice(0, 100000);
    }
    throw Error();
  } finally { zip.close(); }
}

async function extract(file: Buffer, ext: string) {
  if (ext === 'docx') return docx(file);
  const bytes = file.subarray(0, 100000);
  const signatures: Record<string, string> = {
    pdf: '255044462d', jpg: 'ffd8ff', jpeg: 'ffd8ff', png: '89504e470d0a1a0a', webp: '52494646',
  };
  if (!Object.hasOwn(signatures, ext)) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: bytes.length < file.length });
    if (text.includes('\0')) throw Error();
    return text.slice(0, 100000);
  }
  if (!bytes.subarray(0, 8).toString('hex').startsWith(signatures[ext]) ||
      (ext === 'webp' && bytes.toString('ascii', 8, 12) !== 'WEBP')) throw Error();
  const args = ext === 'pdf'
    ? ['/usr/bin/pdftotext', '-l', '30', '-', '-']
    : ['/usr/bin/tesseract', 'stdin', 'stdout', '-l', fs.existsSync('/usr/share/tesseract-ocr/5/tessdata/pol.traineddata') ? 'pol+eng' : 'eng'];
  try {
    const run = promisify(execFile)('/usr/bin/prlimit', ['--as=536870912', '--cpu=5', '--', ...args],
      { timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024, env: { OMP_THREAD_LIMIT: '1' } });
    if (run.child.stdin) void pipeline(Readable.from([file]), run.child.stdin).catch(() => {});
    return (await run).stdout.slice(0, 100000);
  } catch { return ''; }
}

const validId = /^[a-f0-9-]{36}$/;
type Pending = { meta: Attachment; text: string; temp: string };
export const MAX_MULTIPART_BYTES = MAX_CHAT_TOTAL_BYTES + 128 * 1024;
export function attachmentStore(root: string, vault = runtimeVault(root)) {
  const dir = path.join(root, 'chat-files');
  ensurePrivateDirectory(dir);
  // One application process owns this directory. Remove interrupted uploads on restart.
  for (const entry of fs.readdirSync(dir)) {
    if (entry.endsWith('.part') && validId.test(entry.slice(0, -5))) fs.unlinkSync(path.join(dir, entry));
  }
  function location(id: string) {
    if (!validId.test(id)) throw Error();
    return path.join(dir, id);
  }
  async function receive(req: Request) {
    const parser = busboy({
      headers: req.headers,
      defParamCharset: 'utf8',
      preservePath: true,
      limits: {
        fields: 1,
        fieldSize: 65536,
        files: MAX_CHAT_FILES,
        fileSize: MAX_CHAT_FILE_BYTES + 1,
      },
    });
    const files: Pending[] = [];
    let received = 0;
    const transportLimit = new Transform({
      transform(chunk, _encoding, done) {
        received += chunk.length;
        if (received > MAX_MULTIPART_BYTES) return done(Error('Multipart too large'));
        done(null, chunk);
      },
    });
    let metadata = '';
    let totalBytes = 0;
    let failed = false;
    const discard = () => {
      for (const f of files) fs.rmSync(f.temp, { force: true });
    };
    parser.on('fieldsLimit', () => { failed = true; });
    parser.on('filesLimit', () => { failed = true; });
    parser.on('field', (key, value, info) => {
      if (key !== 'message' || info.valueTruncated) failed = true;
      metadata = value;
    });
    parser.on('file', (field, stream, info) => {
      try {
        if (failed || field !== 'files' || files.length >= MAX_CHAT_FILES) throw Error();
        validateSelection([{ name: info.filename ?? '', size: 1 }]);
      } catch {
        failed = true;
        stream.on('error', () => {}).resume();
        return;
      }
      const meta = { id: randomUUID(), name: info.filename ?? '', size: 0 };
      const temp = location(meta.id) + '.part';
      files.push({ meta, temp, text: '' });
      const chunks: Buffer[] = [];
      stream.on('error', () => { failed = true; });
      stream.on('limit', () => { failed = true; });
      stream.on('data', (chunk: Buffer) => {
        if (failed) return;
        meta.size += chunk.length;
        totalBytes += chunk.length;
        if (meta.size > MAX_CHAT_FILE_BYTES || totalBytes > MAX_CHAT_TOTAL_BYTES) {
          failed = true;
          chunks.length = 0;
          return;
        }
        chunks.push(chunk);
      });
      stream.on('end', () => {
        if (failed || !meta.size) { failed = true; return; }
        try {
          vault.write(temp, Buffer.concat(chunks, meta.size), location(meta.id));
        } catch { failed = true; }
        finally { chunks.length = 0; }
      });
    });
    try {
      await pipeline(req, transportLimit, parser);
      if (failed || !files.length) throw Error();
      const body = stripUnsafeObjectKeys(JSON.parse(metadata));
      for (const f of files) {
        f.text = await extract(vault.read(f.temp, MAX_CHAT_FILE_BYTES, location(f.meta.id)), f.meta.name.split('.').pop()!.toLowerCase());
      }
      return { files, body, discard };
    } catch (error) {
      failed = true;
      discard();
      throw error;
    }
  }
  return {
    receive,
    save(files: Pending[]) {
      for (const file of files) fs.renameSync(file.temp, location(file.meta.id));
    },
    read(id: string) {
      return Readable.from([vault.read(location(id), MAX_CHAT_FILE_BYTES)]);
    },
    prune(keep: Set<string>) {
      for (const id of fs.readdirSync(dir)) {
        if (validId.test(id) && !keep.has(id)) fs.unlinkSync(location(id));
      }
    },
  };
}
