export type InvoiceStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'VOID';

export type InvoiceItemInput = {
  description: string;
  quantity: string;
  unitPrice: string;
  discountBps: number;
  taxBps: number;
};

export type InvoiceInput = {
  customerName: string;
  invoiceDate: string;
  dueDate: string;
  currency: string;
  items: InvoiceItemInput[];
};

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const THOUSAND = BigInt(1000);
const BPS = BigInt(10000);

const MAX_AMOUNT = BigInt(
  '99999999999999999999',
);

function record(
  value: unknown,
): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value)
  ) {
    throw new Error('Data invoice tidak valid.');
  }

  return value as Record<string, unknown>;
}

function allowKeys(
  value: Record<string, unknown>,
  keys: string[],
) {
  if (Object.keys(value).some(
    (key) => !keys.includes(key),
  )) {
    throw new Error('Field invoice tidak dikenal.');
  }
}

function requiredText(
  value: unknown,
  label: string,
  min: number,
  max: number,
): string {
  if (
    typeof value !== 'string' ||
    value.trim().length < min ||
    value.trim().length > max
  ) {
    throw new Error(`${label} tidak valid.`);
  }

  return value.trim();
}

function validDate(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.slice(0, 4) < '1900'
  ) {
    return false;
  }

  const date = new Date(
    value + 'T00:00:00.000Z',
  );

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function quantity(value: unknown): bigint {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,11})(\.\d{1,3})?$/.test(value)
  ) {
    throw new Error('Kuantitas tidak valid.');
  }

  const [whole, fraction = ''] = value.split('.');

  const result =
    BigInt(whole) * THOUSAND +
    BigInt(fraction.padEnd(3, '0'));

  if (result <= ZERO) {
    throw new Error('Kuantitas harus lebih dari nol.');
  }

  return result;
}

function price(value: unknown): bigint {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/.test(value)
  ) {
    throw new Error('Harga satuan tidak valid.');
  }

  const [whole, fraction = ''] = value.split('.');

  return (
    BigInt(whole) * HUNDRED +
    BigInt(fraction.padEnd(2, '0'))
  );
}

function rate(
  value: unknown,
  label: string,
): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 10000
  ) {
    throw new Error(`${label} tidak valid.`);
  }

  return value;
}

function roundHalfUp(
  numerator: bigint,
  denominator: bigint,
): bigint {
  return (
    numerator + denominator / BigInt(2)
  ) / denominator;
}

function checkAmount(value: bigint) {
  if (value < ZERO || value > MAX_AMOUNT) {
    throw new Error(
      'Nominal invoice melebihi batas.',
    );
  }

  return value;
}

function decimal(value: bigint): string {
  return (
    (value / HUNDRED).toString() +
    '.' +
    (value % HUNDRED)
      .toString()
      .padStart(2, '0')
  );
}

export function calculateInvoice(body: unknown) {
  const input = record(body);

  allowKeys(input, [
    'customerName',
    'invoiceDate',
    'dueDate',
    'currency',
    'items',
  ]);

  const customerName = requiredText(
    input.customerName,
    'Nama pelanggan',
    2,
    160,
  );

  const invoiceDate = input.invoiceDate;
  const dueDate = input.dueDate;

  if (!validDate(invoiceDate) || !validDate(dueDate)) {
    throw new Error('Tanggal invoice tidak valid.');
  }

  if (dueDate < invoiceDate) {
    throw new Error(
      'Jatuh tempo tidak boleh sebelum tanggal invoice.',
    );
  }

  if (input.currency !== 'IDR') {
    throw new Error(
      'Mata uang invoice belum didukung.',
    );
  }

  if (
    !Array.isArray(input.items) ||
    input.items.length < 1 ||
    input.items.length > 200
  ) {
    throw new Error(
      'Invoice harus memiliki 1 sampai 200 item.',
    );
  }

  let subtotal = ZERO;
  let discountTotal = ZERO;
  let taxTotal = ZERO;
  let grandTotal = ZERO;

  const items = input.items.map(
    (value: unknown, index: number) => {
      const item = record(value);

      allowKeys(item, [
        'description',
        'quantity',
        'unitPrice',
        'discountBps',
        'taxBps',
      ]);

      const description = requiredText(
        item.description,
        'Deskripsi item',
        2,
        250,
      );

      const qty = quantity(item.quantity);
      const unitPrice = price(item.unitPrice);

      const discountBps = rate(
        item.discountBps,
        'Diskon',
      );

      const taxBps = rate(
        item.taxBps,
        'Pajak',
      );

      const gross = checkAmount(
        roundHalfUp(
          qty * unitPrice,
          THOUSAND,
        ),
      );

      const discount = roundHalfUp(
        gross * BigInt(discountBps),
        BPS,
      );

      const taxable = gross - discount;

      const tax = checkAmount(
        roundHalfUp(
          taxable * BigInt(taxBps),
          BPS,
        ),
      );

      const total = checkAmount(
        taxable + tax,
      );

      subtotal = checkAmount(
        subtotal + gross,
      );

      discountTotal = checkAmount(
        discountTotal + discount,
      );

      taxTotal = checkAmount(
        taxTotal + tax,
      );

      grandTotal = checkAmount(
        grandTotal + total,
      );

      return {
        lineNo: index + 1,
        description,

        quantity:
          (qty / THOUSAND).toString() +
          '.' +
          (qty % THOUSAND)
            .toString()
            .padStart(3, '0'),

        unitPrice: decimal(unitPrice),
        discountBps,
        taxBps,

        subtotal: decimal(gross),
        discountAmount: decimal(discount),
        taxableAmount: decimal(taxable),
        taxAmount: decimal(tax),
        total: decimal(total),
      };
    },
  );

  if (grandTotal <= ZERO) {
    throw new Error(
      'Total invoice harus lebih dari nol.',
    );
  }

  return {
    customerName,
    invoiceDate,
    dueDate,
    currency: 'IDR' as const,
    items,

    subtotal: decimal(subtotal),
    discountTotal: decimal(discountTotal),
    taxTotal: decimal(taxTotal),
    grandTotal: decimal(grandTotal),
  };
}

export function canEditInvoice(
  status: InvoiceStatus,
): boolean {
  return status === 'DRAFT';
}
