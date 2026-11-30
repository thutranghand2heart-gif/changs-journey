// Writes a private candidate list for owner review. It does not change the guard or manifest.
import { writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { outsideRepository, readPrivateSource, reviewCandidates } from './private-fingerprint-source.mjs';

try {
  const [source, output] = process.argv.slice(2);
  if (output === '--kind') {
    console.log(readPrivateSource(source).kind);
    process.exit(0);
  }
  const target = join(outsideRepository(dirname(output)), basename(output));
  const candidates = reviewCandidates(source);
  if (!candidates.length) throw new Error();
  writeFileSync(target, JSON.stringify(candidates, null, 2) + '\n', { flag: 'wx' });
  console.log('Private candidate list saved. Review completeness locally before using it.');
} catch {
  console.error('Use a valid private journey export and a new output file outside the repository.');
  process.exitCode = 1;
}
