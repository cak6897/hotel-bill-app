import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBill, formatInvoiceNumber } from './tax.js';

test('computeBill calculates paise without float rounding', () => {
  const bill = computeBill([
    { unit_paise: 3000, qty: 2, gst_rate_bp: 500 },
    { unit_paise: 4500, qty: 1, gst_rate_bp: 500 }
  ]);

  assert.equal(bill.taxable_paise, 10500);
  assert.equal(bill.tax_paise, 525);
  assert.equal(bill.cgst_paise, 263);
  assert.equal(bill.sgst_paise, 262);
  assert.equal(bill.total_paise, 11025);
});

test('formatInvoiceNumber uses Indian financial year', () => {
  assert.equal(formatInvoiceNumber(7, 42, '2026-03-31T12:00:00Z'),
    '2025-26/H7/000042');
  assert.equal(formatInvoiceNumber(7, 42, '2026-04-01T12:00:00Z'),
    '2026-27/H7/000042');
});
