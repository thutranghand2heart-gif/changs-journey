import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeEffects, seasonalTheme } from '../../src/lib/themes';

test('season follows the local month and changes by hemisphere', () => {
  assert.deepEqual([2, 5, 8, 11].map(month => seasonalTheme(month, 'north')), [
    'sakura-dreams', 'summer-blossom', 'autumn-letters', 'christmas-emerald',
  ]);
  assert.deepEqual([2, 5, 8, 11].map(month => seasonalTheme(month, 'south')), [
    'autumn-letters', 'christmas-emerald', 'sakura-dreams', 'summer-blossom',
  ]);
});

test('explicit effects override seasonal defaults independently', () => {
  const overrides = { stars: true, sakura: false };
  assert.equal(activeEffects('sakura-dreams', overrides).stars, true);
  assert.equal(activeEffects('sakura-dreams', overrides).sakura, false);
  assert.equal(activeEffects('summer-blossom', overrides).flamboyant, true);
  assert.equal(activeEffects('celestial-night', overrides).snow, false);
});
