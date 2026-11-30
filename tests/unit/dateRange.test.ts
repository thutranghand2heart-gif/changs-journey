import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmtRange } from '../../src/lib/dateRange';

test('trip date range is localized per language (synthetic dates)', () => {
  assert.equal(fmtRange('2031-03-04', '2031-03-09', 'vi'), '4/3 – 9/3/2031');
  assert.equal(fmtRange('2031-03-04', '2031-03-09', 'en'), 'Mar 4 – 9, 2031');
  assert.equal(fmtRange('2031-03-04', '2031-03-09', 'zh'), '2031年3月4日–9日');
  assert.equal(fmtRange('2031-03-04', '2031-03-09', 'ko'), '2031년 3월 4일–9일');
  assert.equal(fmtRange('2031-03-29', '2031-04-02', 'en'), 'Mar 29 – Apr 2, 2031');
  assert.equal(fmtRange('2031-12-30', '2032-01-02', 'vi'), '30/12/2031 – 2/1/2032');
  assert.equal(fmtRange('2031-12-30', '2032-01-02', 'en'), 'Dec 30, 2031 – Jan 2, 2032');
});
