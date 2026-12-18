import fs from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Include optional platforms in bun.lock and packages bundled inside installed archives.
export function inventory() {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const lock = JSON.parse(fs.readFileSync(join(root, 'bun.lock'), 'utf8').replace(/,\s*([}\]])/g, '$1'));
  const all = new Map();
  function add(name, version) {
    if (typeof name !== 'string' || !/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)
      || typeof version !== 'string' || !/^\d+\.\d+\.\d+[-+.a-z0-9]*$/i.test(version)) throw Error('Invalid dependency');
    all.set(name + '@' + version, { name, version });
  }
  for (const [resolved] of Object.values(lock.packages)) {
    const split = resolved.lastIndexOf('@');
    if (split <= 0) throw Error('Invalid lockfile entry');
    add(resolved.slice(0, split), resolved.slice(split + 1));
  }
  const modules = join(root, 'node_modules');
  if (!fs.lstatSync(modules).isDirectory()) throw Error('Install dependencies first');
  let installed = 0;
  function scan(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const location = join(dir, entry.name);
      if (entry.name.startsWith('@')) { scan(location); continue; }
      const manifest = join(location, 'package.json');
      if (!fs.lstatSync(manifest).isFile()) throw Error('Invalid installed manifest');
      const { name, version } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
      add(name, version);
      installed++;
      const nested = join(location, 'node_modules');
      if (fs.lstatSync(nested, { throwIfNoEntry: false })?.isDirectory()) scan(nested);
    }
  }
  scan(modules);
  if (!installed || !Object.keys(lock.packages).length) throw Error('Missing dependency inventory');
  return [...all.values()];
}
