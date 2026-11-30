// Run only in a private environment with the original fingerprint source.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readPrivateSource } from './private-fingerprint-source.mjs';

const source = process.argv[2];
const key = process.env.PRIVACY_GUARD_KEY?.trim();
if (!source || !key) {
  console.error('Provide the private JSON array of original fingerprint strings and load the original key through the environment.');
  process.exit(1);
}

try {
  const manifest = readFileSync('privacy-fingerprints.json', 'utf8').replace(/\r\n/g, '\n');
  const { hmacs, lengths } = JSON.parse(manifest);
  const sourceInfo = readPrivateSource(source);
  if (!Array.isArray(hmacs) || !hmacs.length || !Array.isArray(lengths) ||
      !lengths.every(length => Number.isSafeInteger(length) && length > 0)) throw new Error();
  const missing = new Set(hmacs);
  const hash = text => createHash('sha256').update(key + '\0' + text, 'utf8').digest('hex');
  for (const text of sourceInfo.values) missing.delete(hash(text));
  if (sourceInfo.kind === 'journey') {
    let remainingChecks = 5_000_000;
    for (const text of sourceInfo.values) {
      if (!missing.size) break;
      for (const length of lengths) {
        for (let offset = 0; offset + length <= text.length && missing.size; offset++) {
          if (--remainingChecks < 0) throw new Error();
          missing.delete(hash(text.slice(offset, offset + length)));
        }
      }
    }
  }
  if (missing.size) throw new Error();
  console.log(createHash('sha256').update('chang-privacy-guard-key-verifier-v1\0' + key + '\0' + manifest, 'utf8').digest('hex'));
} catch {
  console.error('Could not reproduce the published fingerprints from the provided key and source.');
  process.exit(1);
}
