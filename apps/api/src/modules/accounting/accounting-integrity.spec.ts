import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../infrastructure/prisma/prisma.service.js';

import { FiscalPeriodsService } from './fiscal-periods/fiscal-periods.service.js';
import { ChartOfAccountsService } from './chart-of-accounts/chart-of-accounts.service.js';

const org = '11111111-1111-4111-8111-111111111111';
const id = '22222222-2222-4222-8222-222222222222';
const user = '33333333-3333-4333-8333-333333333333';

function setup() {
  const period = {
    id,
    organizationId: org,
    name: 'Desember 2026',
    status: 'OPEN',
    startDate: new Date('2026-12-01T00:00:00Z'),
    endDate: new Date('2026-12-31T00:00:00Z'),
    updatedAt: new Date(),
  };

  const account = {
    id,
    organizationId: org,
    code: '1101',
    name: 'Kas',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    parentId: null,
    isGroup: false,
    isActive: true,
  };

  const tx = {
    $queryRaw: vi.fn().mockResolvedValue([{ id: org }]),

    fiscalPeriod: {
      findUnique: vi.fn().mockResolvedValue(period),
      findFirst: vi.fn().mockResolvedValue(null),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },

    chartOfAccount: {
      findFirst: vi.fn().mockResolvedValueOnce(account)
        .mockResolvedValue(null),
      update: vi.fn().mockResolvedValue(account),
    },

    journalEntry: {
      findFirst: vi.fn().mockResolvedValue(null),
    },

    journalLine: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  };

  const prisma = {
    ...tx,
    $transaction: vi.fn(
      async (work: (client: typeof tx) => Promise<unknown>) =>
        work(tx),
    ),
  };

  const client = prisma as unknown as PrismaService;

  return {
    tx,
    prisma,
    fiscal: new FiscalPeriodsService(client),
    coa: new ChartOfAccountsService(client),
  };
}

describe('Accounting Integrity Protection', () => {
  it('rejects closing a period containing draft journals', async () => {
    const { fiscal, tx } = setup();

    tx.journalEntry.findFirst.mockResolvedValue({ id });

    await expect(
      fiscal.close(org, id, user),
    ).rejects.toThrow('masih memiliki jurnal draft');

    expect(tx.fiscalPeriod.updateMany).not.toHaveBeenCalled();
  });

  it('allows closing a period without draft journals', async () => {
    const { fiscal, tx } = setup();

    await fiscal.close(org, id, user);

    expect(tx.fiscalPeriod.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects date changes on a period containing journals', async () => {
    const { fiscal, tx } = setup();

    tx.journalEntry.findFirst.mockResolvedValue({ id });

    await expect(
      fiscal.update(org, id, {
        endDate: '2026-12-25',
      }),
    ).rejects.toThrow('sudah memiliki jurnal');

    expect(tx.fiscalPeriod.updateMany).not.toHaveBeenCalled();
  });

  it('allows renaming a fiscal period', async () => {
    const { fiscal, tx } = setup();

    await fiscal.update(org, id, {
      name: 'Periode Desember 2026',
    });

    expect(tx.fiscalPeriod.updateMany).toHaveBeenCalledTimes(1);
  });

  it('rejects changing an account code already used by journals', async () => {
    const { coa, tx } = setup();

    tx.journalLine.findFirst.mockResolvedValue({ id });

    await expect(
      coa.update(org, id, {
        code: '1102',
      }),
    ).rejects.toThrow('sudah digunakan dalam jurnal');

    expect(tx.chartOfAccount.update).not.toHaveBeenCalled();
  });

  it('rejects deactivating accounts used in draft journals', async () => {
    const { coa, tx } = setup();

    tx.journalLine.findFirst.mockResolvedValue({ id });

    await expect(
      coa.deactivate(org, id),
    ).rejects.toThrow('jurnal draft');

    expect(tx.chartOfAccount.update).not.toHaveBeenCalled();
  });

  it('allows renaming accounts without changing their structure', async () => {
    const { coa, tx } = setup();

    await coa.update(org, id, {
      name: 'Kas Operasional',
    });

    expect(tx.chartOfAccount.update).toHaveBeenCalledTimes(1);
  });
});
