import {
  isValidFiscalDate,
  canPostInFiscalPeriod,
  type FiscalPeriodRange,
  type FiscalPeriodStatus,
} from '../fiscal-periods/fiscal-periods.domain.js';

export type JournalEntryStatus = 'DRAFT' | 'POSTED';

export interface JournalLineDraft {
  accountId: string;
  debit: string;
  credit: string;
}

export interface JournalDraft {
  entryDate: string;
  description: string;
  lines: JournalLineDraft[];
}

const UUID =
  /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const MAX_AMOUNT = 99999999999999999999n;

export function parseMoney(value: string): bigint {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,17})(\.\d{1,2})?$/.test(value)
  ) {
    throw new Error('Nominal tidak valid.');
  }

  const [whole, fraction = ''] = value.split('.');

  return BigInt(whole) * 100n +
    BigInt(fraction.padEnd(2, '0'));
}

export function formatMoney(value: bigint): string {
  const whole = value / 100n;
  const fraction = (value % 100n).toString().padStart(2, '0');

  return `${whole}.${fraction}`;
}

export function validateJournalDraft(draft: JournalDraft) {
  const errors: string[] = [];

  let totalDebit = 0n;
  let totalCredit = 0n;

  if (!isValidFiscalDate(draft.entryDate)) {
    errors.push('Tanggal transaksi tidak valid.');
  }

  const description = draft.description.trim();

  if (description.length < 2 || description.length > 500) {
    errors.push('Deskripsi harus terdiri dari 2-500 karakter.');
  }

  if (draft.lines.length < 2 || draft.lines.length > 200) {
    errors.push('Jurnal harus memiliki 2-200 baris transaksi.');
  }

  for (const [index, line] of draft.lines.entries()) {
    const row = index + 1;

    if (!UUID.test(line.accountId)) {
      errors.push(`Baris ${row}: akun tidak valid.`);
    }

    let debit: bigint;
    let credit: bigint;

    try {
      debit = parseMoney(line.debit);
      credit = parseMoney(line.credit);
    } catch {
      errors.push(`Baris ${row}: nominal tidak valid.`);
      continue;
    }

    if (debit > 0n && credit > 0n) {
      errors.push(`Baris ${row}: pilih debit atau kredit.`);
    }

    if (debit === 0n && credit === 0n) {
      errors.push(`Baris ${row}: nominal harus lebih dari nol.`);
    }

    totalDebit += debit;
    totalCredit += credit;
  }

  if (
    totalDebit > MAX_AMOUNT ||
    totalCredit > MAX_AMOUNT
  ) {
    errors.push('Total jurnal melebihi batas nominal.');
  }

  if (totalDebit !== totalCredit) {
    errors.push('Total debit dan kredit harus seimbang.');
  }

  if (totalDebit === 0n || totalCredit === 0n) {
    errors.push('Total transaksi harus lebih dari nol.');
  }

  return {
    errors,
    totalDebit: formatMoney(totalDebit),
    totalCredit: formatMoney(totalCredit),
    isBalanced: totalDebit === totalCredit && totalDebit > 0n,
    isValid: errors.length === 0,
  };
}

export function isPostingAccount(account: {
  isActive: boolean;
  isGroup: boolean;
}): boolean {
  return account.isActive && !account.isGroup;
}

export function canEditJournal(
  status: JournalEntryStatus,
): boolean {
  return status === 'DRAFT';
}

export function canPostJournal(
  status: JournalEntryStatus,
  draft: JournalDraft,
  periodStatus: FiscalPeriodStatus,
  period: FiscalPeriodRange,
): boolean {
  return (
    status === 'DRAFT' &&
    validateJournalDraft(draft).isValid &&
    canPostInFiscalPeriod(
      periodStatus,
      draft.entryDate,
      period,
    )
  );
}
