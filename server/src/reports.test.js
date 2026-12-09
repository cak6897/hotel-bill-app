import test from 'node:test';
import assert from 'node:assert/strict';
import { csvEscape, toCsv } from './reports.js';

test('csvEscape quotes commas and protects spreadsheet formulas', () => {
  assert.equal(csvEscape('hotel,central'), '"hotel,central"');
  assert.equal(csvEscape('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(csvEscape('plain'), 'plain');
});

test('toCsv emits headers and escaped rows', () => {
  const csv = toCsv(['bucket', 'total_inr'], [
    { bucket: '2026-12-10', total_inr: '1250.50' }
  ]);
  assert.equal(csv, 'bucket,total_inr\r\n2026-12-10,1250.50\r\n');
});
