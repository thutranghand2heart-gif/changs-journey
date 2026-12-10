import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayTrackName, isDefaultPlaylistName } from '../../src/lib/music';

test('display names tidy file-name separators without guessing an artist', () => {
  assert.equal(displayTrackName('song-of-snow--Some_Artist'), 'song of snow – Some Artist');
  assert.equal(displayTrackName('a---b'), 'a – b');
  assert.equal(displayTrackName('Already spaced - name'), 'Already spaced - name');
  assert.equal(displayTrackName('track.mp3'), 'track');
  assert.equal(displayTrackName('--'), '--');
});

test('only app-made playlist names are translated', () => {
  assert.equal(isDefaultPlaylistName('Nhạc của tôi'), true);
  assert.equal(isDefaultPlaylistName('Road trip'), false);
});
