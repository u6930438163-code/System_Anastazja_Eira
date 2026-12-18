import { inventory } from './dependency-inventory.mjs';
const queries = inventory().map(({ name, version }) => ({ package: { ecosystem: 'npm', name }, version }));
const bulk = Object.create(null);
for (const q of queries) (bulk[q.package.name] ??= []).push(q.version);
async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000), redirect: 'error' });
  if (!res.ok) throw new Error('Advisory lookup failed: HTTP ' + res.status);
  return res.json();
}
const [osv, npm] = await Promise.all([
  post('https://api.osv.dev/v1/querybatch', { queries }),
  post('https://registry.npmjs.org/-/npm/v1/security/advisories/bulk', bulk),
]);
if (!Array.isArray(osv.results) || osv.results.length !== queries.length || !npm || Array.isArray(npm) || typeof npm !== 'object') throw new Error('Invalid audit response');
const findings = [];
for (let i=0;i<queries.length;i++) {
  for (const v of osv.results[i].vulns ?? []) findings.push({ source: 'OSV', package: queries[i].package.name, version: queries[i].version, id: v.id });
  if (osv.results[i].next_page_token) throw new Error('Audit response incomplete');
}
for (const [name, advisories] of Object.entries(npm)) {
  if (!Array.isArray(advisories)) throw new Error('Invalid npm response');
  for (const a of advisories) findings.push({ source: 'npm', package: name, id: a.id, severity: a.severity });
}
console.log(JSON.stringify({ checked: queries.length, findings }, null, 2));
if (findings.length) process.exitCode = 1;
