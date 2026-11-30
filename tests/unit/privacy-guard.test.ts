import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

test('release guard requires a verified key and rejects matching private text', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'changs-guard-test-'));
  const check = resolve('scripts/check-repo.mjs');
  const prepareSource = resolve('scripts/prepare-fingerprint-source.mjs');
  const rotate = resolve('scripts/rotate-privacy-fingerprints.mjs');
  const verify = resolve('scripts/verify-privacy-key.mjs');
  const key = 'synthetic guard test key';
  const marker = 'fixture content held outside the repository';
  const source = join(cwd, '..', `${cwd.split(/[\\/]/).at(-1)}-source.json`);
  const candidate = source + ".candidate.json";
  const run = (script: string, args: string[], suppliedKey = '', verifier = '') =>
    spawnSync(process.execPath, [script, ...args], {
      cwd, encoding: 'utf8',
      env: { ...process.env, PRIVACY_GUARD_KEY: suppliedKey, PRIVACY_GUARD_KEY_FILE: '', PRIVACY_GUARD_KEY_VERIFIER: verifier },
    });

  try {
    assert.equal(spawnSync('git', ['init', '-q'], { cwd }).status, 0);
    const digest = createHash('sha256').update(key + '\0' + marker).digest('hex');
    writeFileSync(join(cwd, 'privacy-fingerprints.json'), JSON.stringify({ hmacs: [digest], lengths: [marker.length] }));
    writeFileSync(source, JSON.stringify([marker]));
    const strict = ['--require-fingerprints'];
    assert.match(run(check, []).stdout, /PARTIAL/);
    assert.equal(run(check, strict).status, 1);
    assert.equal(run(verify, [source], 'wrong key').status, 1);
    const verified = run(verify, [source], key);
    assert.equal(verified.status, 0, verified.stderr);
    const verifier = verified.stdout.trim();
    assert.equal(run(check, strict, 'wrong key', verifier).status, 1);
    assert.match(run(check, strict, key, verifier).stdout, /FULL/);
    writeFileSync(join(cwd, 'unsafe.txt'), marker);
    assert.match(run(check, strict, key, verifier).stderr, /contains private itinerary text/);
    writeFileSync(source, JSON.stringify({
      format: 'chang-journey-import', version: 1, journey: { notes: `Start ${marker} end` },
      days: [], activities: [], places: [],
    }));
    assert.equal(run(verify, [source], key).stdout.trim(), verifier);
    assert.equal(run(verify, [source], 'wrong key').status, 1);
    assert.equal(run(prepareSource, [source, join(cwd, 'must-not-write.json')]).status, 1);
    const prepared = run(prepareSource, [source, candidate]);
    assert.equal(prepared.status, 0, prepared.stderr);
    assert.ok(!prepared.stdout.includes(marker));
    assert.equal(run(prepareSource, [source, candidate]).status, 1);
    const newKey = 'a'.repeat(64);
    writeFileSync(source, JSON.stringify(['wrong length']));
    assert.equal(run(rotate, [source], newKey).status, 1);
    writeFileSync(source, '\uFEFF' + JSON.stringify([marker, marker]));
    const rotated = run(rotate, [source], newKey);
    assert.equal(rotated.status, 0, rotated.stderr);
    assert.ok(!rotated.stdout.includes(marker));
    writeFileSync(join(cwd, 'privacy-fingerprints.json'), rotated.stdout);
    assert.equal(run(check, strict, newKey, verifier).status, 1);
    const newVerifier = run(verify, [source], newKey);
    assert.equal(newVerifier.status, 0, newVerifier.stderr);
    assert.match(run(check, strict, newKey, newVerifier.stdout.trim()).stderr, /contains private itinerary text/);
    rmSync(join(cwd, 'unsafe.txt'));
    assert.match(run(check, strict, newKey, newVerifier.stdout.trim()).stdout, /FULL/);

  } finally {
    rmSync(cwd, { recursive: true, force: true });
    rmSync(source, { force: true });
    rmSync(candidate, { force: true });
  }
});
