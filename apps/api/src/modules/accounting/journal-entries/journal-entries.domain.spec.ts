import { describe, expect, it } from 'vitest';

import {
  parseMoney,
  formatMoney,
  validateJournalDraft,
  isPostingAccount,
  canEditJournal,
  canPostJournal,
  type JournalDraft,
} from './journal-entries.domain.js';

const cash = '11111111-1111-4111-8111-111111111111';
const capital = '22222222-2222-4222-8222-222222222222';

const period = {
  startDate: '2026-12-01',
  endDate: '2026-12-31',
};

function draft(): JournalDraft {
  return {
    entryDate: '2026-12-03',
    description: 'Setoran modal awal perusahaan',
    lines: [
      { accountId: cash, debit: '10000000.00', credit: '0' },
      { accountId: capital, debit: '0', credit: '10000000.00' },
    ],
  };
}

describe('Journal Entries Domain', () => {
  it('parses integer amounts', () => {
    expect(parseMoney('1000')).toBe(100000n);
  });

  it('parses decimal amounts exactly', () => {
    expect(parseMoney('0.10') + parseMoney('0.20')).toBe(30n);
  });

  it('formats amounts with two decimal places', () => {
    expect(formatMoney(12345n)).toBe('123.45');
  });

  it.each([
    '-100',
    '1.234',
    'abc',
    '1e5',
    '1,000',
    '',
    '1000000000000000000',
  ])('rejects invalid amount %s', (value) => {
    expect(() => parseMoney(value)).toThrow();
  });

  it('accepts a balanced journal', () => {
    const result = validateJournalDraft(draft());

    expect(result.errors).toEqual([]);
    expect(result.isValid).toBe(true);
    expect(result.isBalanced).toBe(true);
    expect(result.totalDebit).toBe('10000000.00');
    expect(result.totalCredit).toBe('10000000.00');
  });

  it('rejects an unbalanced journal', () => {
    const input = draft();
    input.lines[1].credit = '9000000';

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects a journal with only one line', () => {
    const input = draft();
    input.lines.pop();

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects a zero-value line', () => {
    const input = draft();

    input.lines.push({
      accountId: cash,
      debit: '0',
      credit: '0',
    });

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects debit and credit in the same line', () => {
    const input = draft();
    input.lines[0].credit = '100';

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects invalid account identifiers', () => {
    const input = draft();
    input.lines[0].accountId = 'invalid';

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects invalid transaction dates', () => {
    const input = draft();
    input.entryDate = '2026-02-30';

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects empty descriptions', () => {
    const input = draft();
    input.description = '';

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('rejects total amounts exceeding decimal precision', () => {
    const input = draft();

    input.lines = [
      { accountId: cash, debit: '999999999999999999.99', credit: '0' },
      { accountId: cash, debit: '0.01', credit: '0' },
      { accountId: capital, debit: '0', credit: '999999999999999999.99' },
      { accountId: capital, debit: '0', credit: '0.01' },
    ];

    expect(validateJournalDraft(input).isValid).toBe(false);
  });

  it('accepts a multiline balanced journal', () => {
    const input = draft();
    input.lines[0].debit = '6000000';

    input.lines.push({
      accountId: cash,
      debit: '4000000',
      credit: '0',
    });

    expect(validateJournalDraft(input).isValid).toBe(true);
  });

  it('accepts an active detail account', () => {
    expect(isPostingAccount({
      isActive: true,
      isGroup: false,
    })).toBe(true);
  });

  it('rejects a group account', () => {
    expect(isPostingAccount({
      isActive: true,
      isGroup: true,
    })).toBe(false);
  });

  it('rejects an inactive account', () => {
    expect(isPostingAccount({
      isActive: false,
      isGroup: false,
    })).toBe(false);
  });

  it('allows editing a draft journal', () => {
    expect(canEditJournal('DRAFT')).toBe(true);
  });

  it('rejects editing a posted journal', () => {
    expect(canEditJournal('POSTED')).toBe(false);
  });

  it('allows posting a valid draft in an open period', () => {
    expect(canPostJournal(
      'DRAFT', draft(), 'OPEN', period,
    )).toBe(true);
  });

  it('rejects posting in a closed period', () => {
    expect(canPostJournal(
      'DRAFT', draft(), 'CLOSED', period,
    )).toBe(false);
  });

  it('rejects posting outside the fiscal period', () => {
    const input = draft();
    input.entryDate = '2027-01-01';

    expect(canPostJournal(
      'DRAFT', input, 'OPEN', period,
    )).toBe(false);
  });

  it('rejects duplicate posting', () => {
    expect(canPostJournal(
      'POSTED', draft(), 'OPEN', period,
    )).toBe(false);
  });

  it('rejects posting an unbalanced draft', () => {
    const input = draft();
    input.lines[1].credit = '100';

    expect(canPostJournal(
      'DRAFT', input, 'OPEN', period,
    )).toBe(false);
  });
});
