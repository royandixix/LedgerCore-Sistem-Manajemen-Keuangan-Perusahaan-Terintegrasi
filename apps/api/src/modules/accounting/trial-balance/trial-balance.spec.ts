import { describe, expect, it, vi } from 'vitest';

import { buildTrialBalance } from './trial-balance.domain.js';

import { TrialBalanceService } from './trial-balance.service.js';

type Account = Parameters<typeof buildTrialBalance>[0][number];

function account(
  overrides: Partial<Account> = {},
): Account {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: '1200',
    name: 'Assets',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    isActive: true,
    openingBalance: '0.00',
    totalDebit: '10000000.00',
    totalCredit: '0.00',
    endingBalance: '10000000.00',
    ...overrides,
  };
}

function capital(
  overrides: Partial<Account> = {},
): Account {
  return account({
    id: '22222222-2222-4222-8222-222222222222',
    code: '3101',
    name: 'Modal',
    type: 'EQUITY',
    normalBalance: 'CREDIT',
    totalDebit: '0.00',
    totalCredit: '10000000.00',
    ...overrides,
  });
}

describe('Trial Balance Domain', () => {
  it('balances posted asset and capital accounts', () => {
    const result = buildTrialBalance([
      account(),
      capital(),
    ]);

    expect(result.isBalanced).toBe(true);
    expect(result.closingDifference).toBe('0.00');

    expect(result.totals.closingDebit)
      .toBe('10000000.00');

    expect(result.totals.closingCredit)
      .toBe('10000000.00');
  });

  it('places abnormal debit account balances on credit side', () => {
    const result = buildTrialBalance([
      account({
        totalDebit: '0.00',
        totalCredit: '200000.00',
        endingBalance: '-200000.00',
      }),
    ]);

    expect(result.accounts[0].closingDebit)
      .toBe('0.00');

    expect(result.accounts[0].closingCredit)
      .toBe('200000.00');
  });

  it('places abnormal credit account balances on debit side', () => {
    const result = buildTrialBalance([
      capital({
        totalDebit: '300000.00',
        totalCredit: '0.00',
        endingBalance: '-300000.00',
      }),
    ]);

    expect(result.accounts[0].closingDebit)
      .toBe('300000.00');

    expect(result.accounts[0].closingCredit)
      .toBe('0.00');
  });

  it('includes opening balances in closing balances', () => {
    const result = buildTrialBalance([
      account({
        openingBalance: '5000000.00',
        endingBalance: '15000000.00',
      }),

      capital({
        openingBalance: '5000000.00',
        endingBalance: '15000000.00',
      }),
    ]);

    expect(result.totals.openingDebit)
      .toBe('5000000.00');

    expect(result.totals.openingCredit)
      .toBe('5000000.00');

    expect(result.totals.closingDebit)
      .toBe('15000000.00');

    expect(result.isBalanced).toBe(true);
  });

  it('detects unbalanced account totals', () => {
    const result = buildTrialBalance([account()]);

    expect(result.isBalanced).toBe(false);
    expect(result.closingDifference)
      .toBe('10000000.00');
  });

  it('preserves monetary precision for large values', () => {
    const value = '9007199254740993.01';

    const result = buildTrialBalance([
      account({
        totalDebit: value,
        endingBalance: value,
      }),

      capital({
        totalCredit: value,
        endingBalance: value,
      }),
    ]);

    expect(result.totals.closingDebit).toBe(value);
    expect(result.totals.closingCredit).toBe(value);
    expect(result.isBalanced).toBe(true);
  });

  it('rejects inconsistent ledger closing balances', () => {
    expect(() => buildTrialBalance([
      account({
        endingBalance: '1.00',
      }),
    ])).toThrow(
      'Ledger balance consistency check failed.',
    );
  });
});

describe('Trial Balance Service', () => {
  it('uses organization-scoped general ledger data', async () => {
    const organizationId =
      '33333333-3333-4333-8333-333333333333';

    const fiscalPeriodId =
      '44444444-4444-4444-8444-444444444444';

    const ledger = {
      list: vi.fn().mockResolvedValue({
        organizationId,
        period: {
          id: fiscalPeriodId,
          name: 'Desember 2026',
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          status: 'OPEN',
        },
        accounts: [account(), capital()],
        detail: null,
      }),
    };

    const service = new TrialBalanceService(
      ledger as unknown as
        ConstructorParameters<typeof TrialBalanceService>[0],
    );

    const result = await service.list(
      organizationId,
      fiscalPeriodId,
    );

    expect(ledger.list).toHaveBeenCalledWith(
      organizationId,
      fiscalPeriodId,
    );

    expect(result.organizationId)
      .toBe(organizationId);

    expect(result.accounts).toHaveLength(2);
    expect(result.isBalanced).toBe(true);
  });
});
