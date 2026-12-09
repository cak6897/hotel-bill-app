// All money in paise (integers). GST rates in basis points (500 = 5%).
// India: intra-state sale -> CGST + SGST, each = rate / 2.

export function computeBill(items) {
  let taxable = 0;
  const lines = items.map(i => {
    const line = i.unit_paise * i.qty;
    taxable += line;
    return { ...i, line_paise: line };
  });
  let tax = 0;
  const taxSplit = {};
  for (const l of lines) {
    const t = Math.round((l.line_paise * l.gst_rate_bp) / 10000);
    tax += t;
    const half = Math.round(t / 2);
    taxSplit.cgst_paise = (taxSplit.cgst_paise || 0) + half;
    taxSplit.sgst_paise = (taxSplit.sgst_paise || 0) + t - half;
  }
  const total = taxable + tax;
  return { lines, taxable_paise: taxable, tax_paise: tax, cgst_paise: taxSplit.cgst_paise || 0, sgst_paise: taxSplit.sgst_paise || 0, total_paise: total };
}

export function formatInvoiceNumber(hotelId, orderId, createdAt) {
  const fy = invoiceFY(createdAt);
  return `${fy}/H${hotelId}/${String(orderId).padStart(6, '0')}`;
}

function invoiceFY(date) {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}
