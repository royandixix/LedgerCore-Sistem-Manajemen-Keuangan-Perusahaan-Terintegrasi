export type FiscalPeriodStatus = 'OPEN' | 'CLOSED';

export interface FiscalPeriodRange {
  startDate: string;
  endDate: string;
}

export interface FiscalPeriodDraft extends FiscalPeriodRange {
  name: string;
}

export function isValidFiscalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

export function validateFiscalPeriod(
  draft: FiscalPeriodDraft,
): string[] {
  const errors: string[] = [];
  const name = draft.name.trim();

  if (name.length < 2 || name.length > 120) {
    errors.push('Nama periode harus terdiri dari 2-120 karakter.');
  }

  const validStart = isValidFiscalDate(draft.startDate);
  const validEnd = isValidFiscalDate(draft.endDate);

  if (!validStart) {
    errors.push('Tanggal mulai tidak valid.');
  }

  if (!validEnd) {
    errors.push('Tanggal berakhir tidak valid.');
  }

  if (
    validStart &&
    validEnd &&
    draft.startDate > draft.endDate
  ) {
    errors.push('Tanggal mulai tidak boleh melebihi tanggal berakhir.');
  }

  return errors;
}

export function periodsOverlap(
  first: FiscalPeriodRange,
  second: FiscalPeriodRange,
): boolean {
  return (
    first.startDate <= second.endDate &&
    second.startDate <= first.endDate
  );
}

export function isDateWithinPeriod(
  date: string,
  period: FiscalPeriodRange,
): boolean {
  return (
    isValidFiscalDate(date) &&
    date >= period.startDate &&
    date <= period.endDate
  );
}

export function canPostInFiscalPeriod(
  status: FiscalPeriodStatus,
  date: string,
  period: FiscalPeriodRange,
): boolean {
  return (
    status === 'OPEN' &&
    isDateWithinPeriod(date, period)
  );
}

export function canEditFiscalPeriod(
  status: FiscalPeriodStatus,
): boolean {
  return status === 'OPEN';
}
