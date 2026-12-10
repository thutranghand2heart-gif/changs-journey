import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewportGap } from '../../src/lib/viewport';

const base = { standalone: true, screenW: 440, screenH: 956, innerW: 440, innerH: 956, fixedBottom: 956, typing: false };

test('no gap when fixed layers reach the screen edge', () => {
  assert.equal(viewportGap(base), 0);
});
test('iOS standalone short fixed containing block is measured even when innerHeight is full (10/12 case)', () => {
  assert.equal(viewportGap({ ...base, fixedBottom: 893 }), 63);
});
test('short innerHeight and short fixed block (V1.4.6 case) still measured from the fixed block', () => {
  assert.equal(viewportGap({ ...base, innerH: 893, fixedBottom: 893 }), 63);
});
test('never applied in Safari tabs, landscape, while typing, or for implausible readings', () => {
  assert.equal(viewportGap({ ...base, standalone: false, fixedBottom: 893 }), 0);
  assert.equal(viewportGap({ ...base, innerW: 956, innerH: 440, fixedBottom: 380 }), 0);
  assert.equal(viewportGap({ ...base, typing: true, fixedBottom: 600 }), 0);
  assert.equal(viewportGap({ ...base, fixedBottom: 600 }), 0);
  assert.equal(viewportGap({ ...base, fixedBottom: 952 }), 0);
});
