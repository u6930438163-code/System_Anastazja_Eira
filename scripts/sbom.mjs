import { inventory } from './dependency-inventory.mjs';
import { randomUUID } from 'node:crypto';

const components = new Map();
for (const { name, version } of inventory()) {
  const purl = 'pkg:npm/' + name.replace(/^@/, '%40') + '@' + encodeURIComponent(version);
  components.set(purl, { type: 'library', name, version, purl });
}
if (!components.size) throw Error('Empty inventory');
console.log(JSON.stringify({
  bomFormat: 'CycloneDX', specVersion: '1.6', serialNumber: 'urn:uuid:' + randomUUID(),
  version: 1, components: [...components.values()],
}, null, 2));
