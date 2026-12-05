import { describe, expect, it, vi } from 'vitest';

import type { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { JournalEntriesService } from './journal-entries.service.js';

const org = '11111111-1111-4111-8111-111111111111';
const periodId = '22222222-2222-4222-8222-222222222222';
const user = '33333333-3333-4333-8333-333333333333';
const cash = '44444444-4444-4444-8444-444444444444';
const capital = '55555555-5555-4555-8555-555555555555';
const journalId = '66666666-6666-4666-8666-666666666666';

function draft() {
  return {
    fiscalPeriodId: periodId,
    entryDate: '2026-12-03',
    description: 'Setoran modal awal',
    lines: [
      { accountId: cash, debit: '10000000', credit: '0' },
      { accountId: capital, debit: '0', credit: '10000000' },
    ],
  };
}

function setup() {
  const accounts = [
    { id: cash, isActive: true, isGroup: false },
    { id: capital, isActive: true, isGroup: false },
  ];

  const period = {
    id: periodId,
    organizationId: org,
    status: 'OPEN',
    startDate: new Date('2026-12-01T00:00:00Z'),
    endDate: new Date('2026-12-31T00:00:00Z'),
  };

  const current = {
    id: journalId,
    organizationId: org,
    fiscalPeriodId: periodId,
    entryDate: new Date('2026-12-03T00:00:00Z'),
    status: 'DRAFT',
    updatedAt: new Date('2026-12-03T00:00:00Z'),
  };

  const tx = {
    $queryRaw: vi.fn()
      .mockResolvedValueOnce([{ id: org }])
      .mockResolvedValueOnce([{ id: periodId }])
      .mockResolvedValueOnce(accounts),

    fiscalPeriod: {
      findUnique: vi.fn().mockResolvedValue(period),
    },

    journalEntry: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(current),
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(current),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue(current),
    },

    journalLine: {
      createMany: vi.fn().mockResolvedValue({ count: 2 }),
      deleteMany: vi.fn().mockResolvedValue({ count: 2 }),
    },
  };

  const prisma = {
    ...tx,
    $transaction: vi.fn(
      async (work: (client: typeof tx) => Promise<unknown>) =>
        work(tx),
    ),
  };

  const service = new JournalEntriesService(
    prisma as unknown as PrismaService,
  );

  return { service, prisma, tx, period, current, accounts };
}

describe('Journal Entries Service', () => {
  it('creates a balanced draft and journal lines', async () => {
    const { service, tx } = setup();

    await service.create(org, user, draft());

    expect(tx.journalEntry.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizationId: org,
          status: 'DRAFT',
          number: 'JE-202612-000001',
          createdBy: user,
        }),
      }),
    );

    expect(tx.journalLine.createMany).toHaveBeenCalledWith({
      data: [
        {
          organizationId: org,
          journalEntryId: journalId,
          accountId: cash,
          lineNo: 1,
          debit: '10000000',
          credit: '0',
        },
        {
          organizationId: org,
          journalEntryId: journalId,
          accountId: capital,
          lineNo: 2,
          debit: '0',
          credit: '10000000',
        },
      ],
    });
  });

  it('rejects an unbalanced journal before writing', async () => {
    const { service, prisma } = setup();
    const input = draft();

    input.lines[1].credit = '9000000';

    await expect(
      service.create(org, user, input),
    ).rejects.toThrow();

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a closed fiscal period', async () => {
    const { service, tx, period } = setup();

    tx.fiscalPeriod.findUnique.mockResolvedValue({
      ...period,
      status: 'CLOSED',
    });

    await expect(
      service.create(org, user, draft()),
    ).rejects.toThrow('periode terbuka');

    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects accounts outside the organization', async () => {
    const { service, tx, accounts } = setup();

    accounts.pop();

    await expect(
      service.create(org, user, draft()),
    ).rejects.toThrow('bukan milik organisasi');

    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects a group account', async () => {
    const { service, tx, accounts } = setup();

    accounts[0].isGroup = true;

    await expect(
      service.create(org, user, draft()),
    ).rejects.toThrow('akun detail yang aktif');

    expect(tx.journalEntry.create).not.toHaveBeenCalled();
  });

  it('rejects editing a posted journal', async () => {
    const { service, tx, current } = setup();

    tx.journalEntry.findUnique.mockResolvedValue({
      ...current,
      status: 'POSTED',
    });

    await expect(
      service.update(org, journalId, draft()),
    ).rejects.toThrow('tidak dapat diedit');

    expect(tx.journalLine.deleteMany).not.toHaveBeenCalled();
  });

  it('updates draft lines within a transaction', async () => {
    const { service, tx, prisma } = setup();

    await service.update(org, journalId, draft());

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expect(tx.journalEntry.updateMany).toHaveBeenCalledTimes(1);

    expect(tx.journalLine.deleteMany).toHaveBeenCalledWith({
      where: {
        journalEntryId: journalId,
        organizationId: org,
      },
    });

    expect(tx.journalLine.createMany).toHaveBeenCalledTimes(1);
  });

  it('scopes journal lists to the organization', async () => {
    const { service, tx } = setup();

    await service.list(org);

    expect(tx.journalEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: org },
      }),
    );
  });

  it('rejects journals outside the organization', async () => {
    const { service, tx } = setup();

    tx.journalEntry.findUnique.mockResolvedValue(null);

    await expect(
      service.get(org, journalId),
    ).rejects.toThrow('Jurnal tidak ditemukan.');

    expect(tx.journalEntry.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id_organizationId: {
            id: journalId,
            organizationId: org,
          },
        },
      }),
    );
  });
});
