import { describe, expect, it } from 'vitest';
import {
  isValidFiscalDate,
  validateFiscalPeriod,
  periodsOverlap,
  isDateWithinPeriod,
  canPostInFiscalPeriod,
  canEditFiscalPeriod,
} from './fiscal-periods.domain.js';

const period = {
  startDate: '2026-12-01',
  endDate: '2026-12-31',
};

describe('Fiscal Period Domain', () => {
  it('accepts a valid date', () => {
    expect(isValidFiscalDate('2026-12-01')).toBe(true);
  });

  it('rejects an impossible date', () => {
    expect(isValidFiscalDate('2026-02-30')).toBe(false);
  });

  it('rejects an invalid date format', () => {
    expect(isValidFiscalDate('01/12/2026')).toBe(false);
  });

  it('accepts a valid fiscal period', () => {
    expect(validateFiscalPeriod({
      name: 'December 2026',
      ...period,
    })).toEqual([]);
  });

  it('rejects an empty name', () => {
    expect(validateFiscalPeriod({
      name: '',
      ...period,
    })).not.toHaveLength(0);
  });

  it('rejects a reversed date range', () => {
    expect(validateFiscalPeriod({
      name: 'Invalid period',
      startDate: '2026-12-31',
      endDate: '2026-12-01',
    })).not.toHaveLength(0);
  });

  it('detects overlapping periods', () => {
    expect(periodsOverlap(period, {
      startDate: '2026-12-15',
      endDate: '2027-01-15',
    })).toBe(true);
  });

  it('rejects overlapping boundary dates', () => {
    expect(periodsOverlap(period, {
      startDate: '2026-12-31',
      endDate: '2027-01-31',
    })).toBe(true);
  });

  it('allows consecutive periods', () => {
    expect(periodsOverlap(period, {
      startDate: '2027-01-01',
      endDate: '2027-01-31',
    })).toBe(false);
  });

  it('includes the first day', () => {
    expect(isDateWithinPeriod(
      '2026-12-01', period,
    )).toBe(true);
  });

  it('includes the last day', () => {
    expect(isDateWithinPeriod(
      '2026-12-31', period,
    )).toBe(true);
  });

  it('rejects a date outside the period', () => {
    expect(isDateWithinPeriod(
      '2027-01-01', period,
    )).toBe(false);
  });

  it('allows posting in an open period', () => {
    expect(canPostInFiscalPeriod(
      'OPEN', '2026-12-15', period,
    )).toBe(true);
  });

  it('rejects posting in a closed period', () => {
    expect(canPostInFiscalPeriod(
      'CLOSED', '2026-12-15', period,
    )).toBe(false);
  });

  it('rejects posting outside an open period', () => {
    expect(canPostInFiscalPeriod(
      'OPEN', '2027-01-01', period,
    )).toBe(false);
  });

  it('allows editing an open period', () => {
    expect(canEditFiscalPeriod('OPEN')).toBe(true);
  });

  it('rejects editing a closed period', () => {
    expect(canEditFiscalPeriod('CLOSED')).toBe(false);
  });
});
