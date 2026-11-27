// Run on the owner's private machine with the complete canonical list.
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';

try {
  const source = realpathSync(process.argv[2]);
  const fromRepo = relative(realpathSync(resolve('.')), source);
  if (!isAbsolute(fromRepo) && fromRepo !== '..' && !/^\.\.[\\/]/.test(fromRepo)) throw new Error();
  const key = process.env.PRIVACY_GUARD_KEY?.trim();
  if (!/^[a-fA-F0-9]{64}$/.test(key ?? '')) throw new Error();
  const old = JSON.parse(readFileSync('privacy-fingerprints.json', 'utf8'));
  const sourceValues = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(sourceValues) || !sourceValues.every(text => typeof text === 'string' && text.trim())) throw new Error();
  const strings = [...new Set(sourceValues)];
  const lengths = [...new Set(strings.map(text => text.length))].sort((a, b) => a - b);
  if (strings.length < old.hmacs.length || !old.lengths.every(length => lengths.includes(length))) throw new Error();
  const hmacs = strings.map(text => createHash('sha256').update(key + '\0' + text, 'utf8').digest('hex')).sort();
  console.log(JSON.stringify({ alg: old.alg, note: old.note, lengths, hmacs }, null, 1));
} catch {
  console.error('Rotation refused. Use a 64-digit hexadecimal key and the complete private JSON list outside this repository, preserving every existing fingerprint length and at least the existing number of distinct strings.');
  process.exitCode = 1;
}
