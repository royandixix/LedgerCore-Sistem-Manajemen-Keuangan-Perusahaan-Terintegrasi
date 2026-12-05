import type { Prisma } from '../../../generated/prisma/client.js';
import { withAccountingLock } from '../accounting-lock.js';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service.js';
import { validateFiscalPeriod } from './fiscal-periods.domain.js';

type PeriodInput = {
  name: string;
  startDate: string;
  endDate: string;
};

function dateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function toDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function parseBody(body: unknown): Partial<PeriodInput> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('Data periode tidak valid.');
  }

  const value = body as Record<string, unknown>;
  const allowed = ['name', 'startDate', 'endDate'];

  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new BadRequestException(`Field ${key} tidak diizinkan.`);
    }

    if (typeof value[key] !== 'string') {
      throw new BadRequestException(`Field ${key} harus berupa teks.`);
    }
  }

  return value as Partial<PeriodInput>;
}

function validate(input: PeriodInput): PeriodInput {
  const errors = validateFiscalPeriod(input);

  if (errors.length) {
    throw new BadRequestException(errors);
  }

  return {
    ...input,
    name: input.name.trim(),
  };
}

function databaseError(error: unknown): never {
  if (error && typeof error === 'object') {
    const e = error as Record<string, unknown>;

    if (e.code === 'P2002') {
      throw new ConflictException('Nama periode sudah digunakan.');
    }

    if (
      e.code === '23P01' ||
      String(e.message).includes('fiscal_periods_no_overlap')
    ) {
      throw new ConflictException('Rentang periode bertumpang tindih.');
    }
  }

  throw error;
}

@Injectable()
export class FiscalPeriodsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    return this.prisma.fiscalPeriod.findMany({
      where: { organizationId },
      orderBy: [
        { startDate: 'desc' },
        { name: 'asc' },
      ],
    });
  }

  async get(organizationId: string, id: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const period = await db.fiscalPeriod.findUnique({
      where: {
        id_organizationId: { id, organizationId },
      },
    });

    if (!period) {
      throw new NotFoundException('Periode fiskal tidak ditemukan.');
    }

    return period;
  }

  async create(organizationId: string, body: unknown) {
    const value = parseBody(body);

    const input = validate({
      name: value.name ?? '',
      startDate: value.startDate ?? '',
      endDate: value.endDate ?? '',
    });

    const organization = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true },
    });

    if (!organization) {
      throw new NotFoundException('Organisasi tidak ditemukan.');
    }

    await this.checkOverlap(organizationId, input);

    return this.prisma.fiscalPeriod.create({
      data: {
        organizationId,
        name: input.name,
        startDate: toDate(input.startDate),
        endDate: toDate(input.endDate),
        status: 'OPEN',
      },
    }).catch(databaseError);
  }

  async update(
    organizationId: string,
    id: string,
    body: unknown,
  ) {
    return withAccountingLock(this.prisma, organizationId, async (tx) => {
      const current = await this.get(organizationId, id, tx);

      if (current.status !== 'OPEN') {
        throw new ConflictException('Periode tertutup tidak dapat diubah.');
      }

      const value = parseBody(body);

      const input = validate({
        name: value.name ?? current.name,
        startDate: value.startDate ?? dateOnly(current.startDate),
        endDate: value.endDate ?? dateOnly(current.endDate),
      });

      if (
        input.startDate !== dateOnly(current.startDate) ||
        input.endDate !== dateOnly(current.endDate)
      ) {
        const existingJournal = await tx.journalEntry.findFirst({
          where: {
            organizationId,
            fiscalPeriodId: id,
          },
          select: { id: true },
        });

        if (existingJournal) {
          throw new ConflictException(
            'Rentang periode tidak dapat diubah karena sudah memiliki jurnal.',
          );
        }
      }

      await this.checkOverlap(organizationId, input, id, tx);

      const result = await tx.fiscalPeriod.updateMany({
        where: {
          id,
          organizationId,
          status: 'OPEN',
          updatedAt: current.updatedAt,
        },
        data: {
          name: input.name,
          startDate: toDate(input.startDate),
          endDate: toDate(input.endDate),
        },
      }).catch(databaseError);

      if (result.count !== 1) {
        throw new ConflictException(
          'Periode telah berubah. Muat ulang halaman.',
        );
      }

      return this.get(organizationId, id, tx);
    });
  }

  async close(
    organizationId: string,
    id: string,
    authUserId: string,
  ) {
    return withAccountingLock(this.prisma, organizationId, async (tx) => {
      if (
        !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(authUserId)
      ) {
        throw new BadRequestException('Identitas pengguna tidak valid.');
      }

      const current = await this.get(organizationId, id, tx);

      if (current.status !== 'OPEN') {
        throw new ConflictException('Periode sudah ditutup.');
      }

      const pending = await tx.journalEntry.findFirst({
        where: {
          organizationId,
          fiscalPeriodId: id,
          status: 'DRAFT',
        },
        select: { id: true },
      });

      if (pending) {
        throw new ConflictException(
          'Periode masih memiliki jurnal draft.',
        );
      }

      const result = await tx.fiscalPeriod.updateMany({
        where: {
          id,
          organizationId,
          status: 'OPEN',
          updatedAt: current.updatedAt,
        },
        data: {
          status: 'CLOSED',
          closedAt: new Date(),
          closedBy: authUserId,
        },
      });

      if (result.count !== 1) {
        throw new ConflictException(
          'Periode telah berubah. Muat ulang halaman.',
        );
      }

      return this.get(organizationId, id, tx);
    });
  }

  private async checkOverlap(
    organizationId: string,
    input: PeriodInput,
    excludeId?: string,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const conflict = await db.fiscalPeriod.findFirst({
      where: {
        organizationId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        startDate: { lte: toDate(input.endDate) },
        endDate: { gte: toDate(input.startDate) },
      },
      select: { id: true, name: true },
    });

    if (conflict) {
      throw new ConflictException(
        `Rentang tanggal bertumpang tindih dengan ${conflict.name}.`,
      );
    }
  }
}
