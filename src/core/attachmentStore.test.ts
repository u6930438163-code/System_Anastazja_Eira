import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { docx } from './attachmentStore.ts';
import {
  MAX_CHAT_FILES,
  MAX_CHAT_FILE_BYTES,
  validateSelection,
} from './chatFiles.ts';

test('local DOCX extraction and strict upload security boundaries', async t => {
  const data = 'UEsDBBQAAAAIAMkEkl3txqDUTwAAAGMAAAARAAAAd29yZC9kb2N1bWVudC54bWyzKbdKyU8uzU3NK1GoyM3JK7Yqt1UqLcqzKs8vSlGysym3KgARRSCixC4q8WjTkdbkqrzMbAW1xNwCa4WS1OISG32QHIgsApMFYBJmrB0AUEsBAhQDFAAAAAgAyQSSXe3GoNRPAAAAYwAAABEAAAAAAAAAAAAAAIABAAAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAABAAEAPwAAAH4AAAAAAA==';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-docx-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'test.docx');
  fs.writeFileSync(file, data, 'base64');
  assert.equal((await docx(file)).trim(), 'Załącznik & test');

  // Valid bounded selection succeeds
  validateSelection(Array(5).fill({ name: 'raport.pdf', size: 1024 * 1024 }));

  // Oversized single file (> 25 MiB) is rejected
  assert.throws(() => validateSelection([{ name: 'huge.pdf', size: MAX_CHAT_FILE_BYTES + 1 }]));

  // Too many files (> 10) are rejected
  assert.throws(() => validateSelection(Array(MAX_CHAT_FILES + 1).fill({ name: 'a.pdf', size: 1024 })));

  // Oversized cumulative batch (> 50 MiB total) is rejected
  assert.throws(() => validateSelection(Array(3).fill({ name: 'big.pdf', size: 20 * 1024 * 1024 })));

  // Path traversal / control characters / unsupported extensions are rejected
  assert.throws(() => validateSelection([{ name: '../secret.txt', size: 128 }]));
  assert.throws(() => validateSelection([{ name: 'script.html', size: 128 }]));

  // Corrupted DOCX fails cleanly
  fs.writeFileSync(file, 'invalid');
  await assert.rejects(docx(file));
});
