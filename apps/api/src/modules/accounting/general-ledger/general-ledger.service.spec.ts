import {
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import { GeneralLedgerService } from './general-ledger.service.js';

const organizationId =
  '11111111-1111-4111-8111-111111111111';

const periodId =
  '22222222-2222-4222-8222-222222222222';

const accountId =
  '33333333-3333-4333-8333-333333333333';

const otherAccount =
  '44444444-4444-4444-8444-444444444444';

function setup() {
  const account = {
    id: accountId,
    code: '1200',
    name: 'Assets',
    type: 'ASSET',
    normalBalance: 'DEBIT',
    isActive: true,
    openingBalance: '0.00',
    totalDebit: '10000000.00',
    totalCredit: '0.00',
    endingBalance: '10000000.00',
    lineCount: '1',
  };

  const period = {
    id: periodId,
    name: 'Desember 2026',
    status: 'OPEN',
    startDate: new Date('2026-12-01T00:00:00Z'),
    endDate: new Date('2026-12-31T00:00:00Z'),
  };

  const tx = {
    fiscalPeriod: {
      findUnique: vi.fn().mockResolvedValue(period),
    },

    $queryRaw: vi.fn()
      .mockResolvedValueOnce([account])
      .mockResolvedValueOnce([
        {
          journalNumber: 'JE-202612-000001',
          entryDate: '2026-12-05',
          debit: '10000000.00',
          credit: '0.00',
          runningBalance: '10000000.00',
        },
      ]),
  };

  const prisma = {
    $transaction: vi.fn(
      (work: (client: typeof tx) => Promise<unknown>) =>
        work(tx),
    ),
  };

  const service = new GeneralLedgerService(
    prisma as unknown as
      ConstructorParameters<typeof GeneralLedgerService>[0],
  );

  return {
    service,
    tx,
    prisma,
    account,
    period,
  };
}

describe('General Ledger Service', () => {
  it('loads organization-scoped account balances', async () => {
    const { service, tx, prisma } = setup();

    const result = await service.list(
      organizationId,
      periodId,
    );

    expect(tx.fiscalPeriod.findUnique)
      .toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id_organizationId: {
              id: periodId,
              organizationId,
            },
          },
        }),
      );

    expect(prisma.$transaction)
      .toHaveBeenCalledWith(
        expect.any(Function),
        expect.objectContaining({
          isolationLevel: 'RepeatableRead',
        }),
      );

    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0].endingBalance)
      .toBe('10000000.00');

    expect(result.detail).toBeNull();
  });

  it('loads account details and running balances', async () => {
    const { service } = setup();

    const result = await service.list(
      organizationId,
      periodId,
      accountId,
      '1',
    );

    expect(result.detail?.lines).toHaveLength(1);

    expect(result.detail?.lines[0].runningBalance)
      .toBe('10000000.00');

    expect(result.detail?.pageSize).toBe(100);
    expect(result.detail?.hasNext).toBe(false);
  });

  it('rejects periods outside the organization', async () => {
    const { service, tx } = setup();

    tx.fiscalPeriod.findUnique.mockResolvedValue(null);

    await expect(
      service.list(organizationId, periodId),
    ).rejects.toThrow(NotFoundException);

    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('rejects accounts outside the organization', async () => {
    const { service, tx } = setup();

    await expect(
      service.list(
        organizationId,
        periodId,
        otherAccount,
      ),
    ).rejects.toThrow(NotFoundException);

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid period identifiers', async () => {
    const { service, prisma } = setup();

    await expect(
      service.list(organizationId, 'invalid'),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects invalid pagination', async () => {
    const { service, prisma } = setup();

    await expect(
      service.list(
        organizationId,
        periodId,
        accountId,
        '0',
      ),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('allows reports for closed fiscal periods', async () => {
    const { service, tx, period } = setup();

    tx.fiscalPeriod.findUnique.mockResolvedValue({
      ...period,
      status: 'CLOSED',
    });

    const result = await service.list(
      organizationId,
      periodId,
    );

    expect(result.period.status).toBe('CLOSED');
    expect(result.accounts).toHaveLength(1);
  });
});
