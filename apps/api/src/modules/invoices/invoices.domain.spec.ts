import {
  describe,
  expect,
  it,
} from 'vitest';

import {
  calculateInvoice,
  canEditInvoice,
  type InvoiceInput,
  type InvoiceItemInput,
} from './invoices.domain.js';

function item(
  overrides: Partial<InvoiceItemInput> = {},
): InvoiceItemInput {
  return {
    description: 'Jasa Pengembangan Sistem',
    quantity: '2',
    unitPrice: '2500000.00',
    discountBps: 0,
    taxBps: 0,
    ...overrides,
  };
}

function invoice(
  overrides: Partial<InvoiceInput> = {},
): InvoiceInput {
  return {
    customerName: 'PT Customer Test',
    invoiceDate: '2026-12-06',
    dueDate: '2026-12-31',
    currency: 'IDR',
    items: [item()],
    ...overrides,
  };
}

describe('Invoice Calculation Engine', () => {
  it('calculates basic invoice totals', () => {
    const result = calculateInvoice(invoice());

    expect(result.subtotal).toBe('5000000.00');
    expect(result.grandTotal).toBe('5000000.00');
  });

  it('calculates discount before tax', () => {
    const result = calculateInvoice(
      invoice({
        items: [
          item({
            discountBps: 1000,
            taxBps: 1000,
          }),
        ],
      }),
    );

    expect(result.subtotal).toBe('5000000.00');
    expect(result.discountTotal).toBe('500000.00');
    expect(result.taxTotal).toBe('450000.00');
    expect(result.grandTotal).toBe('4950000.00');
  });

  it('supports fractional quantity and exact rounding', () => {
    const result = calculateInvoice(
      invoice({
        items: [
          item({
            quantity: '1.005',
            unitPrice: '1.00',
          }),
        ],
      }),
    );

    expect(result.grandTotal).toBe('1.01');
  });

  it('calculates invoices with multiple items', () => {
    const result = calculateInvoice(
      invoice({
        items: [
          item(),
          item({
            quantity: '1',
            unitPrice: '1000000.00',
          }),
        ],
      }),
    );

    expect(result.items).toHaveLength(2);
    expect(result.grandTotal).toBe('6000000.00');
  });

  it('rejects zero quantity', () => {
    expect(() => calculateInvoice(
      invoice({
        items: [item({ quantity: '0' })],
      }),
    )).toThrow('Kuantitas');
  });

  it('rejects negative unit prices', () => {
    expect(() => calculateInvoice(
      invoice({
        items: [item({ unitPrice: '-50000' })],
      }),
    )).toThrow('Harga satuan');
  });

  it('rejects discounts above 100 percent', () => {
    expect(() => calculateInvoice(
      invoice({
        items: [item({ discountBps: 10001 })],
      }),
    )).toThrow('Diskon');
  });

  it('rejects zero invoice totals', () => {
    expect(() => calculateInvoice(
      invoice({
        items: [item({ discountBps: 10000 })],
      }),
    )).toThrow('Total invoice');
  });

  it('rejects impossible calendar dates', () => {
    expect(() => calculateInvoice(
      invoice({
        invoiceDate: '2026-02-30',
      }),
    )).toThrow('Tanggal invoice');
  });

  it('rejects due dates before invoice dates', () => {
    expect(() => calculateInvoice(
      invoice({
        dueDate: '2026-12-01',
      }),
    )).toThrow('Jatuh tempo');
  });

  it('rejects monetary overflow', () => {
    expect(() => calculateInvoice(
      invoice({
        items: [
          item({
            quantity: '999999999999',
            unitPrice: '999999999999999999.99',
          }),
        ],
      }),
    )).toThrow('Nominal invoice');
  });

  it('only allows editing draft invoices', () => {
    expect(canEditInvoice('DRAFT')).toBe(true);
    expect(canEditInvoice('ISSUED')).toBe(false);
    expect(canEditInvoice('PARTIALLY_PAID')).toBe(false);
    expect(canEditInvoice('PAID')).toBe(false);
    expect(canEditInvoice('VOID')).toBe(false);
  });
});
