import { describe, expect, it, vi } from 'vitest';

import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { JournalEntriesService } from './journal-entries.service.js';

const org = '11111111-1111-4111-8111-111111111111';
const journalId = '22222222-2222-4222-8222-222222222222';
const user = '33333333-3333-4333-8333-333333333333';
const period = '44444444-4444-4444-8444-444444444444';
const account1 = '55555555-5555-4555-8555-555555555555';
const account2 = '66666666-6666-4666-8666-666666666666';

const version = new Date('2026-12-05T03:13:32.581Z');

const body = {
  expectedUpdatedAt: version.toISOString(),
};

function decimal(value: string) {
  return {
    toFixed: () => value,
  };
}

function draft() {
  return {
    id: journalId,
    organizationId: org,
    fiscalPeriodId: period,
    number: 'JE-202612-000001',
    entryDate: new Date('2026-12-05T00:00:00Z'),
    description: 'Setoran modal awal TEST',
    status: 'DRAFT',
    updatedAt: version,
    postedAt: null,
    postedBy: null,
    lines: [
      {
        lineNo: 1,
        accountId: account1,
        debit: decimal('10000000.00'),
        credit: decimal('0.00'),
      },
      {
        lineNo: 2,
        accountId: account2,
        debit: decimal('0.00'),
        credit: decimal('10000000.00'),
      },
    ],
  };
}

function setup() {
  const current = draft();

  const tx = {
    journalEntry: {
      findUnique: vi.fn().mockResolvedValue(current),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        ...current,
        status: 'POSTED',
        postedBy: user,
        postedAt: new Date(),
      }),
    },
  };

  const prisma = {
    $transaction: vi.fn(
      (work: (client: typeof tx) => Promise<unknown>) =>
        work(tx),
    ),
  };

  const service = new JournalEntriesService(
    prisma as unknown as
      ConstructorParameters<typeof JournalEntriesService>[0],
  );

  const internals = service as unknown as {
    lockOrganization: (
      client: unknown,
      organizationId: string,
    ) => Promise<void>;

    validateReferences: (
      client: unknown,
      organizationId: string,
      input: unknown,
    ) => Promise<void>;
  };

  const lock = vi
    .spyOn(internals, 'lockOrganization')
    .mockResolvedValue(undefined);

  const references = vi
    .spyOn(internals, 'validateReferences')
    .mockResolvedValue(undefined);

  return {
    service,
    current,
    tx,
    prisma,
    lock,
    references,
  };
}

describe('Journal Posting Engine', () => {
  it('posts a balanced draft atomically', async () => {
    const { service, tx, prisma, lock, references } = setup();

    const result = await service.post(
      org,
      journalId,
      user,
      body,
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);

    expect(lock).toHaveBeenCalledWith(tx, org);

    expect(references).toHaveBeenCalledTimes(1);

    expect(tx.journalEntry.updateMany).toHaveBeenCalledWith({
      where: {
        id: journalId,
        organizationId: org,
        status: 'DRAFT',
        updatedAt: version,
      },
      data: {
        status: 'POSTED',
        postedAt: expect.any(Date),
        postedBy: user,
      },
    });

    expect(result.status).toBe('POSTED');
  });

  it('rejects journals outside the organization', async () => {
    const { service, tx } = setup();

    tx.journalEntry.findUnique.mockResolvedValue(null);

    await expect(
      service.post(org, journalId, user, body),
    ).rejects.toThrow(NotFoundException);

    expect(tx.journalEntry.updateMany).not.toHaveBeenCalled();
  });

  it('rejects duplicate posting', async () => {
    const { service, tx, current } = setup();

    tx.journalEntry.findUnique.mockResolvedValue({
      ...current,
      status: 'POSTED',
    });

    await expect(
      service.post(org, journalId, user, body),
    ).rejects.toThrow(ConflictException);

    expect(tx.journalEntry.updateMany).not.toHaveBeenCalled();
  });

  it('rejects stale journal versions', async () => {
    const { service, tx } = setup();

    await expect(
      service.post(org, journalId, user, {
        expectedUpdatedAt: '2026-12-04T00:00:00.000Z',
      }),
    ).rejects.toThrow(ConflictException);

    expect(tx.journalEntry.updateMany).not.toHaveBeenCalled();
  });

  it('rejects unbalanced persisted lines', async () => {
    const { service, tx, current } = setup();

    current.lines[1].credit = decimal('9000000.00');

    await expect(
      service.post(org, journalId, user, body),
    ).rejects.toThrow(BadRequestException);

    expect(tx.journalEntry.updateMany).not.toHaveBeenCalled();
  });

  it('rejects posting when reference validation fails', async () => {
    const { service, tx, references } = setup();

    references.mockRejectedValue(
      new BadRequestException(
        'Periode fiskal tertutup atau akun tidak valid.',
      ),
    );

    await expect(
      service.post(org, journalId, user, body),
    ).rejects.toThrow(BadRequestException);

    expect(tx.journalEntry.updateMany).not.toHaveBeenCalled();
  });

  it('rejects conflicting state changes', async () => {
    const { service, tx } = setup();

    tx.journalEntry.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      service.post(org, journalId, user, body),
    ).rejects.toThrow(ConflictException);

    expect(
      tx.journalEntry.findUniqueOrThrow,
    ).not.toHaveBeenCalled();
  });

  it('rejects posting without a journal version', async () => {
    const { service, prisma } = setup();

    await expect(
      service.post(org, journalId, user, {}),
    ).rejects.toThrow(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
