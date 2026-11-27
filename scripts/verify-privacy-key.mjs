// Run only in a private environment with the original fingerprint source.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const source = process.argv[2];
const key = process.env.PRIVACY_GUARD_KEY?.trim();
if (!source || !key) {
  console.error('Provide the private JSON array of original fingerprint strings and load the original key through the environment.');
  process.exit(1);
}

try {
  const manifest = readFileSync('privacy-fingerprints.json', 'utf8').replace(/\r\n/g, '\n');
  const { hmacs } = JSON.parse(manifest);
  const strings = JSON.parse(readFileSync(source, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(strings) || !strings.every(value => typeof value === 'string') ||
      !Array.isArray(hmacs) || !hmacs.length) throw new Error();
  const known = new Set(strings.map(value => createHash('sha256').update(key + '\0' + value, 'utf8').digest('hex')));
  if (!hmacs.every(digest => known.has(digest))) throw new Error();
  console.log(createHash('sha256').update('chang-privacy-guard-key-verifier-v1\0' + key + '\0' + manifest, 'utf8').digest('hex'));
} catch {
  console.error('Could not reproduce the published fingerprints from the provided key and source.');
  process.exit(1);
}
